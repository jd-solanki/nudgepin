import { buildPrompt } from '@/utils/prompt'
import { readImages } from '@/utils/storage'
import type { PageComment } from '@/utils/types'
import { drawSheet } from './sheet'

export async function copyComments(comments: PageComment[]): Promise<void> {
  const cards = await Promise.all(comments.map(async ({ note, shotId, attachmentIds }) => ({
    note,
    images: [...(await readImages(shotId ? [shotId, ...attachmentIds] : attachmentIds)).values()],
  })))
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': new Blob([buildPrompt(comments)], { type: 'text/plain' }),
      'image/png': await drawSheet(cards),
    }),
  ])
}
