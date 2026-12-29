import { expect, it } from 'vitest'
import { cropAround } from '../utils/crop'
import { pageKey } from '../utils/page-key'
import { layoutSheet } from '../utils/sheet-layout'

const viewport = { width: 1280, height: 720 }

it('shows the surroundings of a small target', () => {
  expect(cropAround({ x: 600, y: 300, width: 80, height: 40 }, viewport))
    .toEqual({ x: 400, y: 180, width: 480, height: 280 })
})

it.each([
  { x: 0, y: 0, width: 20, height: 20 },
  { x: 1270, y: 710, width: 40, height: 40 },
  { x: -500, y: -2000, width: 3000, height: 9000 },
])('stays inside the viewport for %o', (box) => {
  const crop = cropAround(box, viewport)
  expect(crop.x).toBeGreaterThanOrEqual(0)
  expect(crop.y).toBeGreaterThanOrEqual(0)
  expect(crop.x + crop.width).toBeLessThanOrEqual(viewport.width)
  expect(crop.y + crop.height).toBeLessThanOrEqual(viewport.height)
})

it('uses one column for one card, and more columns for more cards', () => {
  expect(layoutSheet([500], 720, 24)).toEqual({ width: 768, height: 548, cards: [{ x: 24, y: 24 }] })
  const many = layoutSheet(Array.from({ length: 12 }, () => 500), 720, 24)
  expect(new Set(many.cards.map(card => card.x)).size).toBeGreaterThan(1)
})

it('treats hash routes as pages, and other hashes as places on one page', () => {
  expect(pageKey('https://a.test/x#top')).toBe(pageKey('https://a.test/x'))
  expect(pageKey('https://a.test/#/one')).not.toBe(pageKey('https://a.test/#/two'))
})
