import { writeFileSync } from 'node:fs'
import { addComment, badge, expect, startCommenting, test } from './fixtures'

const pin = (number: number) => ({ name: new RegExp(`^Edit comment ${number}:`) })

test('comments on two pages, then copies all with one press', async ({ page, site, worker, pressIcon, paste }, info) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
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

  await pressIcon(page)
  await expect(page.getByText('Copied 3 comments.')).toBeVisible()
  await expect(page.getByRole('button', pin(3))).toHaveCount(0)

  const { text, files } = await paste()
  expect(text).toContain('### Comment 1\n\nMake this green')
  expect(text).toContain('- Selector: `#buy`')
  expect(text).toContain('### Comment 3\n\nShorter title')
  expect(files.map(file => file.type)).toEqual(['image/png'])
  writeFileSync(info.outputPath('prompt.md'), text)
  writeFileSync(info.outputPath('sheet.png'), Buffer.from(files[0]!.dataUrl.split(',')[1]!, 'base64'))

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', pin(3))).toBeVisible()
  await expect.poll(() => badge(worker)).toBe('3')
})

test('keeps pins after a reload, and lets me edit, delete and undo', async ({ page, site, pressIcon }) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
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

test('comments on selected text', async ({ page, site, pressIcon, paste }) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
  const box = (await page.locator('#heading').boundingBox())!
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 330, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.getByRole('textbox', { name: 'Comment' }).fill('Fix typo')
  await pressIcon(page)
  await expect(page.getByText('Copied 1 comment.')).toBeVisible()
  expect((await paste()).text).toMatch(/Fix typo[\s\S]*Selected text: "Welcome to our stor"/)
})

test('works on disabled buttons, icons and fields, and keeps typing away from the page', async ({ page, site, pressIcon, paste }) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
  await addComment(page, '#disabled', 'Hide this')
  await addComment(page, '#icon svg', 'Bigger icon')
  await addComment(page, '#field', 'Wider')
  expect(await page.locator('body').getAttribute('data-keys')).toBeNull()
  await pressIcon(page)
  await expect(page.getByText('Copied 3 comments.')).toBeVisible()
  const { text } = await paste()
  expect(text).toContain('Current text: "Sold out"')
  expect(text).toContain('Element: `<svg>`')
  expect(text).toContain('Label: "Email"')
})

test('adds a pasted picture', async ({ page, site, pressIcon, paste }) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
  const box = (await page.locator('#buy').boundingBox())!
  await page.mouse.click(box.x + 5, box.y + 5)
  await page.getByRole('textbox', { name: 'Comment' }).evaluate(async (input) => {
    const canvas = new OffscreenCanvas(300, 200)
    canvas.getContext('2d')!.fillRect(0, 0, 300, 200)
    const data = new DataTransfer()
    data.items.add(new File([await canvas.convertToBlob()], 'x.png', { type: 'image/png' }))
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.getByRole('button', pin(1)).click()
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeVisible()
  await page.keyboard.press('Escape')
  await pressIcon(page)
  await expect(page.getByText('Copied 1 comment.')).toBeVisible()
  expect((await paste()).text).toContain('Pictures I attached: 1')
})

test('works on a page with a strict security policy', async ({ page, site, pressIcon }) => {
  await page.goto(`${site}/strict`)
  await startCommenting(page, pressIcon)
  await addComment(page, '#strict', 'Works here')
  await expect(page.getByRole('button', pin(1))).toHaveCSS('background-color', 'rgb(217, 72, 15)')
})

test('works inside a modal dialog and a web component', async ({ page, site, pressIcon }) => {
  await page.goto(`${site}/dialog?open`)
  await startCommenting(page, pressIcon)
  await addComment(page, '#confirm', 'Say what it confirms')
  await pressIcon(page)
  await expect(page.getByText('Copied 1 comment.')).toBeVisible()
  await page.goto(`${site}/dialog`)
  await startCommenting(page, pressIcon)
  await addComment(page, '#inner', 'In a component')
  await page.reload()
  await expect(page.getByRole('button', pin(1))).toHaveCSS('border-style', 'solid')
})

test('follows dark mode', async ({ page, site, pressIcon }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(site)
  await startCommenting(page, pressIcon)
  await page.mouse.click(60, 60)
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', 'rgb(37, 38, 43)')
})

test('Escape closes the comment first, then comment mode', async ({ page, site, pressIcon }) => {
  await page.goto(site)
  await startCommenting(page, pressIcon)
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


test('works when I press the icon while the page still loads', async ({ page, site, pressIcon }) => {
  await page.goto(site, { waitUntil: 'commit' })
  await startCommenting(page, pressIcon)
  await expect(page.locator('pinpoint-overlay')).toHaveCount(1)
  await addComment(page, '#buy', 'Early')
  await expect(page.getByRole('button', pin(1))).toHaveCount(1)
})

test('shows a cross on the icon on Chrome pages, where extensions cannot run', async ({ page, worker, pressIcon }) => {
  await page.goto('chrome://version')
  await pressIcon(page)
  await expect.poll(() => badge(worker)).toBe('✕')
  await expect.poll(() => badge(worker)).toBe('')
})

test.describe('installed later', () => {
  test.use({ isInstalled: false })

  test('works in a tab that was open before the install', async ({ page, site, install, pressIcon }) => {
    await page.goto(site)
    await install()
    await startCommenting(page, pressIcon)
    await addComment(page, '#buy', 'Old tab')
    await expect(page.getByRole('button', pin(1))).toBeVisible()
  })
})
