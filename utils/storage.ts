import { isOrphan } from './orphan'
import type { PageComment } from './types'

/** Storage layout. The background is the only writer, so writes from two tabs cannot collide. */
export const COMMENTS_KEY = 'comments'
/** The comments that the last copy or delete took away; Undo puts them back. */
export const REMOVED_KEY = 'removed'

export const imageKey = (id: string) => `image:${id}`

export async function readComments(key = COMMENTS_KEY): Promise<PageComment[]> {
  const stored = await browser.storage.local.get<Record<string, PageComment[]>>(key)
  return stored[key] ?? []
}

export async function readImages(ids: string[]): Promise<Map<string, string>> {
  const stored = await browser.storage.local.get<Record<string, string>>(ids.map(imageKey))
  return new Map(ids.flatMap((id) => {
    const dataUrl = stored[imageKey(id)]
    return dataUrl ? [[id, dataUrl]] : []
  }))
}

export function onCommentsChanged(listener: (comments: PageComment[]) => void): () => void {
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes[COMMENTS_KEY])
      listener((changes[COMMENTS_KEY].newValue ?? []) as PageComment[])
  }
  browser.storage.onChanged.addListener(onChanged)
  return () => {
    if (!isOrphan())
      browser.storage.onChanged.removeListener(onChanged)
  }
}
