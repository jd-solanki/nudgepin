import type { Point } from './types'

export interface SheetLayout {
  width: number
  height: number
  cards: Point[]
}

const MAX_COLUMNS = 4

function layoutInColumns(heights: number[], cardWidth: number, gap: number, columns: number): SheetLayout {
  const bottoms = Array.from({ length: columns }, () => gap)
  const cards = heights.map((height) => {
    const column = bottoms.indexOf(Math.min(...bottoms))
    const card = { x: gap + column * (cardWidth + gap), y: bottoms[column]! }
    bottoms[column]! += height + gap
    return card
  })
  return { width: gap + columns * (cardWidth + gap), height: Math.max(...bottoms), cards }
}

/** Picks the column count with the shortest long edge: AI apps shrink a picture by its long edge. */
export function layoutSheet(heights: number[], cardWidth: number, gap: number): SheetLayout {
  const longEdge = (layout: SheetLayout) => Math.max(layout.width, layout.height)
  return Array.from({ length: Math.min(MAX_COLUMNS, heights.length) }, (_, i) =>
    layoutInColumns(heights, cardWidth, gap, i + 1))
    .reduce((best, layout) => (longEdge(layout) < longEdge(best) ? layout : best))
}
