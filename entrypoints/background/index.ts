import { answer, askOverlay } from '@/utils/messages'
import type { BackgroundRequest, OverlayRequest } from '@/utils/messages'
import { onCommentsChanged, readComments } from '@/utils/storage'
import { addComment, editComment, removeComments, undoRemove } from './comments'
import { copyComments } from './copy'
import { takeShot } from './screenshot'
import { watchForUpdates } from './update'

const OVERLAY_SCRIPT = '/content-scripts/overlay.js'
const FLASH_MS = 2000

type Tab = Parameters<Parameters<typeof browser.commands.onCommand.addListener>[0]>[1]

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

async function hasOverlay(tabId: number): Promise<boolean> {
  return askOverlay(tabId, { type: 'ping' }).then(() => true, () => false)
}

/** Tabs that were open before the install have no overlay yet. False when Chrome forbids it on this page. */
async function ensureOverlay(tabId: number): Promise<boolean> {
  if (await hasOverlay(tabId))
    return true
  try {
    await browser.scripting.executeScript({ target: { tabId }, files: [OVERLAY_SCRIPT] })
  }
  catch {
    return false
  }
  return hasOverlay(tabId)
}

/** Replaces overlays that a former version left behind: they cannot reach the background, so nothing else can stop them. */
async function refreshOverlays() {
  for (const { id } of await browser.tabs.query({ discarded: false }))
    ensureOverlay(id!)
}

async function startCommenting(tabId: number) {
  if (!await ensureOverlay(tabId))
    throw new Error('Chrome does not allow comments on this page')
  await askOverlay(tabId, { type: 'start-commenting' })
}

/** For the shortcut and the menu, which have no place of their own to show an error. */
async function tellOverlay(tab: Tab | undefined, request: OverlayRequest) {
  if (tab?.id === undefined || !await ensureOverlay(tab.id))
    return flashBadge('✕')
  await askOverlay(tab.id, request)
}

async function saveDraft(tabId: number) {
  if (await hasOverlay(tabId))
    await askOverlay(tabId, { type: 'save-draft' })
}

/** Not awaited, because a tab that hangs must not hold back the copy. Tabs without an overlay refuse the message. */
async function stopCommentingInAllTabs() {
  for (const { id } of await browser.tabs.query({}))
    askOverlay(id!, { type: 'stop-commenting' }).catch(() => {})
}

async function copyAndClear(): Promise<number> {
  const comments = await readComments()
  if (comments.length) {
    await copyComments(comments)
    await removeComments(comments.map(comment => comment.id))
    await stopCommentingInAllTabs()
  }
  return comments.length
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    refreshOverlays()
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

  watchForUpdates()

  answer<BackgroundRequest>((request, sender) => {
    switch (request.type) {
      case 'capture': return takeShot(sender.tab!.windowId, request.box, request.viewportWidth)
      case 'add': return addComment(request.comment)
      case 'edit': return editComment(request.edit)
      case 'delete': return removeComments([request.id])
      case 'undo': return undoRemove()
      case 'start-commenting': return startCommenting(request.tabId)
      case 'save-draft': return saveDraft(request.tabId)
      case 'copy': return copyAndClear()
    }
  })

  browser.action.setBadgeBackgroundColor({ color: '#c2410c' })
  browser.action.setBadgeTextColor({ color: '#ffffff' })
  onCommentsChanged(comments => showCount(comments.length))
  readComments().then(comments => showCount(comments.length))
})
