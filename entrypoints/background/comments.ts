import { COMMENTS_KEY, imageKey, readComments, REMOVED_KEY } from '@/utils/storage'
import type { Attachment, CommentEdit, NewComment, PageComment } from '@/utils/types'

let queue: Promise<unknown> = Promise.resolve()

/** Runs one change at a time, because each reads the list and writes it back. */
function inOrder<T>(change: () => Promise<T>): Promise<T> {
  const result = queue.then(change)
  queue = result.catch(() => {})
  return result
}

const imageIds = (comment: PageComment) =>
  [comment.shotId, ...comment.attachmentIds].filter(id => id !== undefined)

const deleteImages = (ids: string[]) => browser.storage.local.remove(ids.map(imageKey))

/** Gives new pictures an id, and returns the storage entries that hold them. */
function storeAttachments(attachments: Attachment[]) {
  const entries: Record<string, string> = {}
  const ids = attachments.map(({ id, dataUrl }) => {
    if (id)
      return id
    const newId = crypto.randomUUID()
    entries[imageKey(newId)] = dataUrl
    return newId
  })
  return { ids, entries }
}

export function addComment({ shot, attachments, ...details }: NewComment) {
  return inOrder(async () => {
    const { ids, entries } = storeAttachments(attachments)
    const comment: PageComment = {
      ...details,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      attachmentIds: ids,
    }
    if (shot) {
      comment.shotId = crypto.randomUUID()
      entries[imageKey(comment.shotId)] = shot
    }
    await browser.storage.local.set({ ...entries, [COMMENTS_KEY]: [...await readComments(), comment] })
  })
}

export function editComment({ id, note, attachments }: CommentEdit) {
  return inOrder(async () => {
    const comments = await readComments()
    const comment = comments.find(comment => comment.id === id)
    if (!comment)
      throw new Error('This comment does not exist any more')
    const { ids, entries } = storeAttachments(attachments)
    const dropped = comment.attachmentIds.filter(id => !ids.includes(id))
    comment.note = note
    comment.attachmentIds = ids
    await browser.storage.local.set({ ...entries, [COMMENTS_KEY]: comments })
    await deleteImages(dropped)
  })
}

/** Takes comments off the list. Undo can bring back only the latest ones, so older ones go for good. */
export function removeComments(ids: string[]) {
  return inOrder(async () => {
    const comments = await readComments()
    const outdated = await readComments(REMOVED_KEY)
    await browser.storage.local.set({
      [COMMENTS_KEY]: comments.filter(comment => !ids.includes(comment.id)),
      [REMOVED_KEY]: comments.filter(comment => ids.includes(comment.id)),
    })
    await deleteImages(outdated.flatMap(imageIds))
  })
}

export function undoRemove() {
  return inOrder(async () => {
    const restored = [...await readComments(REMOVED_KEY), ...await readComments()]
    await browser.storage.local.set({
      [COMMENTS_KEY]: restored.sort((a, b) => a.createdAt - b.createdAt),
      [REMOVED_KEY]: [],
    })
  })
}
