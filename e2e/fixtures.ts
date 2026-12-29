import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { test as base, chromium } from '@playwright/test'
import type { BrowserContext, Page, Worker } from '@playwright/test'

const PAGES: Record<string, { html: string, headers?: Record<string, string> }> = {
  '/': {
    html: `<title>Home</title><body style="font:16px sans-serif;margin:40px;height:3000px">
      <h1 id="heading">Welcome to our stor</h1>
      <p>Buy <a id="link" href="/about">good things</a> here.</p>
      <button id="buy" onclick="document.title='CLICKED'">Buy now</button>
      <button id="disabled" disabled>Sold out</button>
      <button id="icon" aria-label="Open cart"><svg width="24" height="24"><path d="M2 2h20v20H2z"/></svg></button>
      <input id="field" placeholder="Email">
      <script>addEventListener('keydown', e => { document.body.dataset.keys = (document.body.dataset.keys ?? '') + e.key })</script>`,
  },
  '/about': { html: '<title>About</title><h1 id="about">About us</h1><textarea id="prompt"></textarea>' },
  '/strict': {
    headers: { 'content-security-policy': 'default-src \'none\'; require-trusted-types-for \'script\'' },
    html: '<title>Strict</title><h1 id="strict">Strict page</h1>',
  },
  '/dialog': {
    html: `<title>Dialog</title><dialog id="dialog"><button id="confirm">Confirm</button></dialog>
      <div id="widget"></div>
      <script>
        document.querySelector('#widget').attachShadow({ mode: 'open' }).innerHTML = '<p>One</p><p id="inner">Inside</p>'
        if (location.search) dialog.showModal()
      </script>`,
  },
}

const EXTENSION = path.resolve('dist/chrome-mv3')

interface Fixtures {
  /** Off: the test installs the extension itself, with `install`. */
  isInstalled: boolean
  install: (folder?: string) => Promise<void>
  context: BrowserContext
  worker: Worker
  /** An http:// address that is not localhost, where the page itself has no clipboard access. */
  site: string
  /** Presses the toolbar icon. */
  openPopup: (page: Page) => Promise<Popup>
  /** Pastes into a plain text box and returns what an app would receive. */
  paste: () => Promise<{ text: string, files: { type: string, dataUrl: string }[] }>
}

/** Playwright's protocol types do not list the Extensions commands. */
interface RawSession {
  send: (method: string, params?: object) => Promise<any>
  on: (event: string, listener: (event: any) => void) => void
}

/** Drives the real popup over the raw protocol, because Playwright does not list popups as pages. */
export class Popup {
  private constructor(private session: RawSession, private sessionId: string) {}

  static async attach(session: RawSession): Promise<Popup> {
    let targetId: string | undefined
    await expect.poll(async () => {
      const { targetInfos } = await session.send('Target.getTargets')
      targetId = targetInfos.find((target: any) => target.type === 'page' && target.url.endsWith('/popup.html'))?.targetId
      return targetId
    }).toBeTruthy()
    const { sessionId } = await session.send('Target.attachToTarget', { targetId })
    const popup = new Popup(session, sessionId)
    await expect.poll(() => popup.evaluate('!!document.querySelector("main")')).toBe(true)
    return popup
  }

  private lastId = 0

  send(method: string, params: object = {}): Promise<any> {
    const id = ++this.lastId
    return new Promise((resolve, reject) => {
      this.session.on('Target.receivedMessageFromTarget', ({ sessionId, message }) => {
        const reply = JSON.parse(message)
        if (sessionId === this.sessionId && reply.id === id)
          reply.error ? reject(new Error(reply.error.message)) : resolve(reply.result)
      })
      this.session.send('Target.sendMessageToTarget', { sessionId: this.sessionId, message: JSON.stringify({ id, method, params }) })
        .catch(reject)
    })
  }

  async evaluate(expression: string): Promise<any> {
    const { result } = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    return result.value
  }

  text(): Promise<string> {
    return this.evaluate('document.body.innerText')
  }

  async press(button: string) {
    const isFound = await this.evaluate(`(() => {
      const button = [...document.querySelectorAll('button')].find(button => button.innerText === ${JSON.stringify(button)})
      setTimeout(() => button?.click())
      return !!button
    })()`)
    expect(isFound, `button "${button}"`).toBe(true)
  }

  async copyAndClear(count: string) {
    await this.press('Copy and clear')
    await expect.poll(() => this.text()).toContain(`Copied ${count}\n`)
  }
}

/** Right after an install, the worker exists before its script has run. */
export async function readyWorker(context: BrowserContext): Promise<Worker> {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
  await expect.poll(() => worker.evaluate(() => (globalThis as any).chrome.runtime.onMessage.hasListeners())).toBe(true)
  return worker
}

export const test = base.extend<Fixtures>({
  isInstalled: [true, { option: true }],
  context: async ({ isInstalled }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1280, height: 720 },
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        ...(isInstalled ? [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`] : []),
        '--enable-unsafe-extension-debugging',
        '--host-resolver-rules=MAP app.test 127.0.0.1',
      ],
    })
    const errors: string[] = []
    context.on('weberror', error => errors.push(error.error().stack ?? String(error.error())))
    await use(context)
    expect(errors, 'errors that Chrome lists on the extension card').toEqual([])
    await context.close()
  },
  worker: async ({ context }, use) => {
    await use(await readyWorker(context))
  },
  install: async ({ context }, use) => {
    await use(async (folder = EXTENSION) => {
      const settings = await context.newPage()
      await settings.goto('chrome://extensions')
      // As for real users. Without it, Chrome turns an unpacked extension off when it reloads.
      await settings.evaluate(() => (globalThis as any).chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }))
      await settings.close()
      const session = await context.browser()!.newBrowserCDPSession()
      await (session as unknown as RawSession).send('Extensions.loadUnpacked', { path: folder })
    })
  },
  // eslint-disable-next-line no-empty-pattern
  site: async ({}, use) => {
    const server = http.createServer((request, response) => {
      const page = PAGES[new URL(request.url!, 'http://x').pathname]
      response.writeHead(page ? 200 : 404, { 'content-type': 'text/html', ...page?.headers })
      response.end(page?.html)
    })
    await new Promise<void>(resolve => server.listen(0, resolve))
    await use(`http://app.test:${(server.address() as AddressInfo).port}`)
    server.close()
  },
  openPopup: async ({ context }, use) => {
    await use(async (page) => {
      const worker = await readyWorker(context)
      const session = await context.browser()!.newBrowserCDPSession() as unknown as RawSession
      const { targetInfos } = await session.send('Target.getTargets', { filter: [{ type: 'tab' }] })
      const tab = targetInfos.find((target: any) => target.url === page.url())
      await session.send('Extensions.triggerAction', { id: new URL(worker.url()).host, targetId: tab.targetId })
      return Popup.attach(session)
    })
  },
  paste: async ({ context, site }, use) => {
    await use(async () => {
      const page = await context.newPage()
      await page.goto(`${site}/about`)
      await page.evaluate(() => {
        document.addEventListener('paste', async (event) => {
          // The Windows clipboard ends each line with \r\n.
          const text = event.clipboardData!.getData('text/plain').replaceAll('\r\n', '\n')
          const files = await Promise.all([...event.clipboardData!.files].map(file => new Promise((resolve) => {
            const reader = new FileReader()
            reader.onload = () => resolve({ type: file.type, dataUrl: reader.result })
            reader.readAsDataURL(file)
          })))
          Object.assign(window, { pasted: { text, files } })
        })
      })
      await page.locator('#prompt').focus()
      await page.keyboard.press('ControlOrMeta+V')
      const pasted = await page.waitForFunction(() => (window as any).pasted, undefined, { timeout: 5000 })
      const value = await pasted.jsonValue()
      await page.close()
      return value
    })
  },
})

export const expect = test.expect

export async function startCommenting(page: Page, openPopup: Fixtures['openPopup']) {
  await (await openPopup(page)).press('Add comment')
  await expect(page.getByText('Click an item or select text to comment.')).toBeVisible()
}

export const badge = (worker: Worker) => worker.evaluate(() => (globalThis as any).chrome.action.getBadgeText({}))

export async function addComment(page: Page, selector: string, note: string) {
  const box = (await page.locator(selector).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('textbox', { name: 'Comment' }).fill(note)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Add comment' })).toBeHidden()
}

/** Counts pixels that look different. Chrome redraws text edges with tiny differences that nobody can see. */
export async function visibleChanges(page: Page, before: Buffer, after: Buffer): Promise<number> {
  return page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (base64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]))
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, image.width, image.height).data
    }))
    const barelyVisible = 16
    return a!.filter((value, index) => Math.abs(value - b![index]!) > barelyVisible).length
  }, [before.toString('base64'), after.toString('base64')])
}
