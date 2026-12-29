import { isOrphan } from './orphan'
import type { Box, CommentEdit, NewComment } from './types'

export type BackgroundRequest =
  | { type: 'capture', box: Box, viewportWidth: number }
  | { type: 'add', comment: NewComment }
  | { type: 'edit', edit: CommentEdit }
  | { type: 'delete', id: string }
  | { type: 'undo' }
  | { type: 'start-commenting', tabId: number }
  /** Saves what the user typed on the page but did not save yet. */
  | { type: 'save-draft', tabId: number }
  /** Copies every comment, then clears the list. Answers with how many it copied. */
  | { type: 'copy' }

export type OverlayRequest =
  | { type: 'ping' }
  | { type: 'start-commenting' }
  | { type: 'stop-commenting' }
  | { type: 'is-commenting' }
  | { type: 'toggle-comment-mode' }
  | { type: 'comment-at-context-menu' }
  | { type: 'save-draft' }

type Reply<T> = { ok: true, value: T } | { ok: false, error: string }

export async function askBackground<T = void>(request: BackgroundRequest): Promise<T> {
  const reply: Reply<T> = await browser.runtime.sendMessage(request)
  if (!reply.ok)
    throw new Error(reply.error)
  return reply.value
}

export async function askOverlay<T = void>(tabId: number, request: OverlayRequest): Promise<T> {
  const reply: Reply<T> = await browser.tabs.sendMessage(tabId, request, { frameId: 0 })
  if (!reply.ok)
    throw new Error(reply.error)
  return reply.value
}

type Sender = Parameters<Parameters<typeof browser.runtime.onMessage.addListener>[0]>[1]

/** Answers every request of one direction; returns a function that stops answering. */
export function answer<R>(handle: (request: R, sender: Sender) => unknown): () => void {
  const listener = (request: R, sender: Sender, sendResponse: (reply: Reply<unknown>) => void) => {
    Promise.resolve()
      .then(() => handle(request, sender))
      .then(
        value => sendResponse({ ok: true, value }),
        error => sendResponse({ ok: false, error: String(error) }),
      )
    return true
  }
  browser.runtime.onMessage.addListener(listener)
  return () => {
    if (!isOrphan())
      browser.runtime.onMessage.removeListener(listener)
  }
}
