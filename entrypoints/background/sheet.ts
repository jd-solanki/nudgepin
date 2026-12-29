import { layoutSheet } from '@/utils/sheet-layout'
import { createCanvas, loadImage } from './image'

export interface SheetCard {
  note: string
  /** Screenshot first, then the attached pictures. */
  images: string[]
}

const GAP = 24
const PADDING = 20
const BADGE = 44
const LINE_HEIGHT = 34
const MAX_LINES = 14
const MAX_IMAGE_HEIGHT = 900
/** Above this, AI apps shrink or refuse the picture. */
const MAX_EDGE = 6000
const FONT = '26px system-ui, sans-serif'

type Context = OffscreenCanvasRenderingContext2D

function wrap(context: Context, text: string, width: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    // Words with their trailing space, so that only a word wider than the card breaks inside.
    for (const word of paragraph.match(/\S+\s*|\s+/g) ?? ['']) {
      if (context.measureText((line + word).trimEnd()).width <= width) {
        line += word
        continue
      }
      if (line)
        lines.push(line)
      line = ''
      for (const character of word) {
        if (context.measureText(line + character).width > width) {
          lines.push(line)
          line = ''
        }
        line += character
      }
    }
    lines.push(line)
  }
  return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), '… (full text is in the prompt)'] : lines
}

function fit(image: ImageBitmap, maxWidth: number) {
  const scale = Math.min(1, maxWidth / image.width, MAX_IMAGE_HEIGHT / image.height)
  return { width: image.width * scale, height: image.height * scale }
}

/** One picture that holds every comment, because Chrome can copy only one picture at a time. */
export async function drawSheet(cards: SheetCard[]): Promise<Blob> {
  const cardWidth = cards.length === 1 ? 1200 : 720
  const innerWidth = cardWidth - PADDING * 2
  const measuring = createCanvas(1, 1).context
  measuring.font = FONT

  const measured = await Promise.all(cards.map(async (card) => {
    const lines = wrap(measuring, card.note.trim(), innerWidth - BADGE - 14)
    const images = (await Promise.all(card.images.map(loadImage))).map(image => ({ image, ...fit(image, innerWidth) }))
    const headerHeight = Math.max(BADGE, lines.length * LINE_HEIGHT)
    const height = images.reduce((sum, image) => sum + PADDING + image.height, PADDING * 2 + headerHeight)
    return { lines, images, headerHeight, height }
  }))

  const layout = layoutSheet(measured.map(card => card.height), cardWidth, GAP)
  const scale = Math.min(1, MAX_EDGE / Math.max(layout.width, layout.height))
  const { canvas, context } = createCanvas(layout.width * scale, layout.height * scale)
  context.scale(scale, scale)
  context.fillStyle = '#e9ecef'
  context.fillRect(0, 0, layout.width, layout.height)

  measured.forEach((card, index) => {
    const { x, y } = layout.cards[index]!
    context.fillStyle = '#fff'
    context.beginPath()
    context.roundRect(x, y, cardWidth, card.height, 12)
    context.fill()

    context.fillStyle = '#c2410c'
    context.beginPath()
    context.arc(x + PADDING + BADGE / 2, y + PADDING + BADGE / 2, BADGE / 2, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#fff'
    context.font = `bold ${FONT}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(String(index + 1), x + PADDING + BADGE / 2, y + PADDING + BADGE / 2)

    context.fillStyle = '#212529'
    context.font = FONT
    context.textAlign = 'left'
    card.lines.forEach((line, i) =>
      context.fillText(line, x + PADDING + BADGE + 14, y + PADDING + BADGE / 2 + i * LINE_HEIGHT))

    let imageY = y + PADDING + card.headerHeight
    for (const { image, width, height } of card.images) {
      imageY += PADDING
      context.drawImage(image, x + PADDING, imageY, width, height)
      context.strokeStyle = '#ced4da'
      context.strokeRect(x + PADDING, imageY, width, height)
      imageY += height
    }
  })
  return canvas.convertToBlob({ type: 'image/png' })
}
