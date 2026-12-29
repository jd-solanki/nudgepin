import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { addComment, badge, expect, readyWorker, startCommenting, test, visibleChanges } from './fixtures'

const pin = (number: number) => ({ name: new RegExp(`^Edit comment ${number}:`) })

async function pastePicture(page: Page) {
  await page.getByRole('textbox', { name: 'Comment' }).evaluate(async (input) => {
    const canvas = new OffscreenCanvas(300, 200)
    canvas.getContext('2d')!.fillRect(0, 0, 300, 200)
    const data = new DataTransfer()
    data.items.add(new File([await canvas.convertToBlob()], 'x.png', { type: 'image/png' }))
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
}

test('comments on two pages, then copies all from the list', async ({ page, site, worker, openPopup, paste }, info) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await addComment(page, '#buy', 'Make this green')
  await expect(page.getByRole('button', pin(1))).toBeVisible()
  expect(await page.title(), 'the page must not react to the pick').toBe('Home')
  await addComment(page, '#link', 'Wrong link')
  expect(page.url()).toBe(`${site}/`)

  await page.goto(`${site}/about`)
  await expect(page.getByRole('button', pin(1))).toHaveCount(0)
  await worker.evaluate(async () => {
    const { chrome } = globalThis as any
    const [tab] = await chrome.tabs.query({ active: true })
    chrome.commands.onCommand.dispatch('toggle-comment-mode', tab)
  })
  await addComment(page, '#about', 'Shorter title')
  await expect.poll(() => badge(worker)).toBe('3')

  const popup = await openPopup(page)
  expect(await popup.text()).toMatch(/1\s+Make this green\s+Home\s+2\s+Wrong link\s+Home\s+3\s+Shorter title\s+About/)
  await expect.poll(() => popup.evaluate('[...document.images].filter(image => image.naturalWidth > 0).map(image => image.alt)'))
    .toEqual(['Screenshot for comment 1', 'Screenshot for comment 2', 'Screenshot for comment 3'])
  await popup.copyAndClear('3 comments')
  await expect(page.getByRole('button', pin(3))).toHaveCount(0)
  await expect.poll(() => badge(worker)).toBe('')

  const { text, files } = await paste()
  expect(text).toContain('### Comment 1\n\nMake this green')
  expect(text).toContain('- Selector: `#buy`')
  expect(text).toContain('### Comment 3\n\nShorter title')
  expect(files.map(file => file.type)).toEqual(['image/png'])
  writeFileSync(info.outputPath('prompt.md'), text)
  writeFileSync(info.outputPath('sheet.png'), Buffer.from(files[0]!.dataUrl.split(',')[1]!, 'base64'))

  await (await openPopup(page)).press('Add comment')
  await worker.evaluate(() => (globalThis as any).chrome.contextMenus.onClicked.dispatch({ menuItemId: 'undo' }))
  await expect(page.getByRole('button', pin(3))).toBeVisible()
  await expect.poll(() => badge(worker)).toBe('3')
})

test('keeps pins after a reload, and lets me edit, delete and undo', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await addComment(page, '#buy', 'Old text')
  await page.reload()
  await page.getByRole('button', pin(1)).click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('New text')
  await page.getByRole('button', { name: 'Save comment' }).click()
  await page.getByRole('button', { name: 'Edit comment 1: New text' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('button', pin(1))).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Edit comment 1: New text' })).toBeVisible()
})

test('comments on selected text', async ({ page, site, openPopup, paste }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  const box = (await page.locator('#heading').boundingBox())!
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 330, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.getByRole('textbox', { name: 'Comment' }).fill('Fix typo')
  const popup = await openPopup(page)
  await expect.poll(() => popup.text(), 'a comment that I did not save yet').toContain('Fix typo')
  await popup.copyAndClear('1 comment')
  expect((await paste()).text).toMatch(/Fix typo[\s\S]*Selected text: "Welcome to our stor"/)
})

test('works on disabled buttons, icons and fields, and keeps typing away from the page', async ({ page, site, openPopup, paste }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await addComment(page, '#disabled', 'Hide this')
  await addComment(page, '#icon svg', 'Bigger icon')
  await addComment(page, '#field', 'Wider')
  expect(await page.locator('body').getAttribute('data-keys')).toBeNull()
  await (await openPopup(page)).copyAndClear('3 comments')
  const { text } = await paste()
  expect(text).toContain('Current text: "Sold out"')
  expect(text).toContain('Element: `<svg>`')
  expect(text).toContain('Label: "Email"')
})

test('adds a pasted picture', async ({ page, site, openPopup, paste }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  const box = (await page.locator('#buy').boundingBox())!
  await page.mouse.click(box.x + 5, box.y + 5)
  await pastePicture(page)
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.getByRole('button', pin(1)).click()
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeVisible()
  await page.keyboard.press('Escape')
  await (await openPopup(page)).copyAndClear('1 comment')
  expect((await paste()).text).toContain('Pictures I attached: 1')
})

test('works on a page with a strict security policy', async ({ page, site, openPopup }) => {
  await page.goto(`${site}/strict`)
  await startCommenting(page, openPopup)
  await addComment(page, '#strict', 'Works here')
  await expect(page.getByRole('button', pin(1))).toHaveCSS('background-color', 'rgb(194, 65, 12)')
})

test('works inside a modal dialog and a web component', async ({ page, site, openPopup }) => {
  await page.goto(`${site}/dialog?open`)
  await startCommenting(page, openPopup)
  await addComment(page, '#confirm', 'Say what it confirms')
  await (await openPopup(page)).copyAndClear('1 comment')
  await page.goto(`${site}/dialog`)
  await startCommenting(page, openPopup)
  await addComment(page, '#inner', 'In a component')
  await page.reload()
  await expect(page.getByRole('button', pin(1))).toHaveCSS('border-style', 'solid')
})

test('follows dark mode', async ({ page, site, openPopup }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(site)
  await startCommenting(page, openPopup)
  await page.mouse.click(60, 60)
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', 'rgb(37, 38, 43)')
})

test('leaves nothing on the page after a copy', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await page.mouse.move(100, 200)
  const before = await page.screenshot()
  await startCommenting(page, openPopup)
  await addComment(page, '#buy', 'Make this green')
  await page.mouse.move(100, 200)
  await expect(page.locator('.highlight')).toBeVisible()
  expect(await visibleChanges(page, before, await page.screenshot())).toBeGreaterThan(0)

  await (await openPopup(page)).copyAndClear('1 comment')
  await expect(page.locator('.highlight')).toHaveCount(0)
  await page.locator('body').evaluate(() => (document.activeElement as HTMLElement).blur())
  await expect.poll(async () => visibleChanges(page, before, await page.screenshot())).toBe(0)
})

test('keeps a large picture when I press Enter right after the paste', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  const box = (await page.locator('#buy').boundingBox())!
  await page.mouse.click(box.x + 5, box.y + 5)
  await page.getByRole('textbox', { name: 'Comment' }).evaluate(async (input) => {
    const canvas = new OffscreenCanvas(2000, 2000)
    const context = canvas.getContext('2d')!
    const noise = context.createImageData(2000, 2000)
    for (let offset = 0; offset < noise.data.length; offset += 65536)
      crypto.getRandomValues(noise.data.subarray(offset, offset + 65536))
    context.putImageData(noise, 0, 0)
    const data = new DataTransfer()
    data.items.add(new File([await canvas.convertToBlob()], 'x.png', { type: 'image/png' }))
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('button', pin(1)).click()
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeVisible()
})

test('gives every tab back to the user after a copy', async ({ page, context, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await addComment(page, '#buy', 'Make this green')
  const otherTab = await context.newPage()
  await otherTab.goto(`${site}/?other`)
  await startCommenting(otherTab, openPopup)

  await (await openPopup(otherTab)).copyAndClear('1 comment')
  for (const tab of [otherTab, page]) {
    await tab.bringToFront()
    await expect(tab.getByText('Click an item or select text to comment.')).toBeHidden()
    await tab.locator('#buy').click()
    expect(await tab.title(), 'the page reacts to clicks again').toBe('CLICKED')
  }
})

test('lists attached pictures, and Undo in the popup brings the list back', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await addComment(page, '#buy', 'With a picture')
  await page.getByRole('button', pin(1)).click()
  await pastePicture(page)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  const popup = await openPopup(page)
  const pictures = 'document.querySelectorAll(".attachments img").length'
  await expect.poll(() => popup.evaluate(pictures)).toBe(1)
  await popup.copyAndClear('1 comment')
  await popup.press('Undo')
  await expect.poll(() => popup.text()).toContain('With a picture')
  await expect.poll(() => popup.evaluate(pictures)).toBe(1)
})

test('keeps the footer in view when the list is long', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  for (let number = 1; number <= 6; number++)
    await addComment(page, '#buy', `Note ${number} ${'long'.repeat(40)}`)
  const popup = await openPopup(page)
  const { height, bottom, overflow } = await popup.evaluate(`({
    height: innerHeight,
    bottom: document.querySelector('footer').getBoundingClientRect().bottom,
    overflow: document.documentElement.scrollWidth - innerWidth,
  })`)
  expect(bottom).toBeLessThanOrEqual(height)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('Escape closes the comment first, then comment mode', async ({ page, site, openPopup }) => {
  await page.goto(site)
  await startCommenting(page, openPopup)
  await page.mouse.click(60, 60)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Write what should change, or paste a picture.')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Click an item')).toBeHidden()
  await page.locator('#buy').click()
  expect(await page.title(), 'the page works again').toBe('CLICKED')
})


test('works when I press the icon while the page still loads', async ({ page, site, openPopup }) => {
  await page.goto(site, { waitUntil: 'commit' })
  await startCommenting(page, openPopup)
  await expect(page.locator('nudgepin-overlay')).toHaveCount(1)
  await addComment(page, '#buy', 'Early')
  await expect(page.getByRole('button', pin(1))).toHaveCount(1)
})

test('says why it cannot comment on Chrome pages', async ({ page, openPopup }) => {
  await page.goto('chrome://version')
  const popup = await openPopup(page)
  await popup.press('Add comment')
  await expect.poll(() => popup.text()).toContain('Chrome does not allow comments on this page.')
})

test.describe('installed later', () => {
  test.use({ isInstalled: false })

  test('works in a tab that was open before the install', async ({ page, site, install, openPopup }) => {
    await page.goto(site)
    await install()
    await startCommenting(page, openPopup)
    await addComment(page, '#buy', 'Old tab')
    await expect(page.getByRole('button', pin(1))).toBeVisible()
  })

  test('restarts into new files, but not while I write a comment', async ({ page, context, site, install, openPopup }, info) => {
    const folder = info.outputPath('extension')
    cpSync('dist/chrome-mv3', folder, { recursive: true })
    const setVersion = (version: string) => {
      const manifest = JSON.parse(readFileSync(`${folder}/manifest.json`, 'utf8'))
      writeFileSync(`${folder}/manifest.json`, JSON.stringify({ ...manifest, version }))
    }
    const runningVersion = async () => (await readyWorker(context)).evaluate(() => (globalThis as any).chrome.runtime.getManifest().version)
    const checkForUpdate = async () => (await readyWorker(context)).evaluate(() =>
      (globalThis as any).chrome.alarms.onAlarm.dispatch({ name: 'check-for-update' }))

    setVersion('1.0.0')
    await page.goto(site)
    await install(folder)
    await startCommenting(page, openPopup)
    await page.locator('#buy').click({ position: { x: 5, y: 5 } })
    await page.getByRole('textbox', { name: 'Comment' }).fill('Half a sen')

    setVersion('2.0.0')
    await checkForUpdate()
    await page.waitForTimeout(1500)
    expect(await runningVersion()).toBe('1.0.0')
    await page.getByRole('textbox', { name: 'Comment' }).pressSequentially('tence')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', pin(1))).toBeVisible()
    await page.keyboard.press('Escape')

    await checkForUpdate()
    await expect.poll(() => runningVersion().catch(() => 'restarting')).toBe('2.0.0')
    await expect(page.getByRole('button', { name: 'Edit comment 1: Half a sentence' })).toBeVisible()
  })

  test('an extension reload stops comment mode and keeps the pins, without a page refresh', async ({ page, site, install, openPopup }) => {
    await page.goto(site)
    await install()
    await startCommenting(page, openPopup)
    await addComment(page, '#buy', 'Keep me')
    await install()
    await expect(page.getByText('Click an item or select text to comment.')).toBeHidden()
    await expect(page.locator('nudgepin-overlay')).toHaveCount(1)
    await expect(page.getByRole('button', pin(1))).toBeVisible()
    await page.locator('#buy').click({ position: { x: 5, y: 15 } })
    expect(await page.title()).toBe('CLICKED')
  })
})
