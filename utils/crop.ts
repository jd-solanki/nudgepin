import type { Box } from './types'

const MARGIN = 48
const MIN_WIDTH = 480
const MIN_HEIGHT = 280

function fitAxis(start: number, size: number, minimum: number, limit: number): [number, number] {
  const from = Math.max(0, start)
  const to = Math.min(limit, start + size)
  const wanted = Math.min(limit, Math.max(minimum, to - from + MARGIN * 2))
  const centred = (from + to) / 2 - wanted / 2
  return [Math.min(Math.max(0, centred), limit - wanted), wanted]
}

/** The part of the viewport to keep around a target, with enough around it to recognise the place. */
export function cropAround(box: Box, viewport: { width: number, height: number }): Box {
  const [x, width] = fitAxis(box.x, box.width, MIN_WIDTH, viewport.width)
  const [y, height] = fitAxis(box.y, box.height, MIN_HEIGHT, viewport.height)
  return { x, y, width, height }
}
