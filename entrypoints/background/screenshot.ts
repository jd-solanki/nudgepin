import { cropAround } from '@/utils/crop'
import type { Box } from '@/utils/types'
import { createCanvas, loadImage, toDataUrl } from './image'

const ACCENT = '#c2410c'
/** Chrome allows two captures per second, and refuses all others until that second is over. */
const CAPTURE_COOLDOWN_MS = 1100

async function captureTab(windowId: number): Promise<string> {
  const capture = () => browser.tabs.captureVisibleTab(windowId, { format: 'png' })
  try {
    return await capture()
  }
  catch {
    await new Promise(resolve => setTimeout(resolve, CAPTURE_COOLDOWN_MS))
    return capture()
  }
}

/** A picture of the target and its surroundings, with the target outlined. */
export async function takeShot(windowId: number, box: Box, viewportWidth: number): Promise<string> {
  const image = await loadImage(await captureTab(windowId))
  const scale = image.width / viewportWidth
  const crop = cropAround(box, { width: viewportWidth, height: image.height / scale })

  const { canvas, context } = createCanvas(crop.width * scale, crop.height * scale)
  context.scale(scale, scale)
  context.translate(-crop.x, -crop.y)
  context.drawImage(image, 0, 0, image.width / scale, image.height / scale)
  context.strokeStyle = ACCENT
  context.lineWidth = 3
  context.strokeRect(box.x - 3, box.y - 3, box.width + 6, box.height + 6)
  return toDataUrl(await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 }))
}
