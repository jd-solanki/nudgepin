import { answer, askOverlay } from '@/utils/messages'
import type { BackgroundRequest, OverlayRequest } from '@/utils/messages'
import { onCommentsChanged, readComments } from '@/utils/storage'
import { addComment, editComment, removeComments, undoRemove } from './comments'
import { copyComments } from './copy'
import { takeShot } from './screenshot'

const OVERLAY_SCRIPT = '/content-scripts/overlay.js'
const FLASH_MS = 2000

type Tab = Parameters<Parameters<typeof browser.action.onClicked.addListener>[0]>[0]

let isFlashing = false

async function showCount(count: number) {
  if (isFlashing)
    return
  await browser.action.setBadgeText({ text: count ? String(count) : '' })
}

async function flashBadge(text: string) {
  isFlashing = true
  await browser.action.setBadgeText({ text })
  setTimeout(async () => {
    isFlashing = false
    await showCount((await readComments()).length)
  }, FLASH_MS)
}

/** Tabs that were open before the install have no overlay yet. False when Chrome forbids it on this page. */
async function ensureOverlay(tabId: number): Promise<boolean> {
  try {
    await askOverlay(tabId, { type: 'ping' })
    return true
  }
  catch {}
  try {
    await browser.scripting.executeScript({ target: { tabId }, files: [OVERLAY_SCRIPT] })
    await askOverlay(tabId, { type: 'ping' })
    return true
  }
  catch {
    return false
  }
}

async function tellOverlay(tab: Tab | undefined, request: OverlayRequest) {
  if (tab?.id === undefined || !await ensureOverlay(tab.id))
    return flashBadge('✕')
  await askOverlay(tab.id, request)
}

async function copyOrStart(tab: Tab) {
  const hasOverlay = tab.id !== undefined && await ensureOverlay(tab.id)
  if (hasOverlay)
    await askOverlay(tab.id!, { type: 'save-draft' })

  const comments = await readComments()
  if (!comments.length)
    return tellOverlay(tab, { type: 'toggle-comment-mode' })

  try {
    await browser.action.setBadgeText({ text: '…' })
    await copyComments(comments)
  }
  catch (error) {
    console.error('Copy failed', error)
    await showCount(comments.length)
    return hasOverlay
      ? tellOverlay(tab, { type: 'toast', toast: { text: 'Could not copy. Your comments are safe. Press the toolbar icon again.', isError: true } })
      : flashBadge('✕')
  }
  await removeComments(comments.map(comment => comment.id))
  await flashBadge('✓')
  if (hasOverlay) {
    const what = comments.length === 1 ? '1 comment' : `${comments.length} comments`
    await tellOverlay(tab, { type: 'toast', toast: { text: `Copied ${what}. Paste into your AI app.`, canUndo: true } })
  }
}

let isCopying = false

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll(() => {
      browser.contextMenus.create({ id: 'add', title: 'Add comment', contexts: ['page', 'selection', 'link', 'image', 'video', 'audio', 'editable'] })
      browser.contextMenus.create({ id: 'undo', title: 'Undo last copy or delete', contexts: ['action'] })
    })
  })

  browser.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
    if (menuItemId === 'undo')
      undoRemove()
    else
      tellOverlay(tab, { type: 'comment-at-context-menu' })
  })

  browser.commands.onCommand.addListener((_command, tab) => tellOverlay(tab, { type: 'toggle-comment-mode' }))

  browser.action.onClicked.addListener(async (tab) => {
    // A second press during a copy would copy the same comments twice, then start comment mode.
    if (isCopying)
      return
    isCopying = true
    try {
      await copyOrStart(tab)
    }
    finally {
      isCopying = false
    }
  })

  answer<BackgroundRequest>((request, sender) => {
    switch (request.type) {
      case 'capture': return takeShot(sender.tab!.windowId, request.box, request.viewportWidth)
      case 'add': return addComment(request.comment)
      case 'edit': return editComment(request.edit)
      case 'delete': return removeComments([request.id])
      case 'undo': return undoRemove()
    }
  })

  browser.action.setBadgeBackgroundColor({ color: '#d9480f' })
  browser.action.setBadgeTextColor({ color: '#ffffff' })
  onCommentsChanged(comments => showCount(comments.length))
  readComments().then(comments => showCount(comments.length))
})
