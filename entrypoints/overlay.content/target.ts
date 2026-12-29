import { finder } from '@medv/finder'
import type { Box, Point, Target } from '@/utils/types'

/** Joins the selectors of nested shadow roots, which no single CSS selector can cross. */
const SHADOW_SEPARATOR = ' >>> '
const MAX_TEXT = 1000
const SELECTOR_TIMEOUT_MS = 200

function selectorOf(element: Element): string {
  const root = element.getRootNode()
  if (root instanceof ShadowRoot) {
    const inner = finder(element, { root: root as unknown as Element, timeoutMs: SELECTOR_TIMEOUT_MS })
    return selectorOf(root.host) + SHADOW_SEPARATOR + inner
  }
  return finder(element, { root: document.documentElement, timeoutMs: SELECTOR_TIMEOUT_MS })
}

export function findElement(selector: string): Element | undefined {
  let scope: ParentNode | null | undefined = document
  let element: Element | null | undefined
  for (const part of selector.split(SHADOW_SEPARATOR)) {
    element = scope?.querySelector(part)
    scope = element?.shadowRoot
  }
  return element ?? undefined
}

export function toBox({ x, y, width, height }: DOMRect): Box {
  return { x, y, width, height }
}

/** The element a user means: the whole icon, not one line inside it. */
function meaningfulElement(element: Element): Element {
  return element.closest('svg') ?? element
}

export function elementAt(event: Event): Element | undefined {
  const [origin] = event.composedPath()
  return origin instanceof Element ? meaningfulElement(origin) : undefined
}

export function selectedRange(): Range | undefined {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || !selection.toString().trim())
    return undefined
  return selection.getRangeAt(0)
}

function labelOf(element: Element): string {
  return ['aria-label', 'alt', 'placeholder', 'title']
    .map(name => element.getAttribute(name))
    .find(Boolean) ?? ''
}

/** `box` is in viewport coordinates, for the screenshot; the target itself holds document coordinates. */
export function describeTarget(picked: Element, point: Point, range?: Range): { target: Target, box: Box } {
  const container = range?.commonAncestorContainer
  const element = container ? (container instanceof Element ? container : container.parentElement ?? picked) : picked
  const elementBox = element.getBoundingClientRect()
  const box = toBox(range ? range.getBoundingClientRect() : elementBox)
  const text = range ? range.toString() : element instanceof HTMLElement ? element.innerText : ''
  return {
    box,
    target: {
      kind: range ? 'text' : 'element',
      tag: element.tagName.toLowerCase(),
      selector: selectorOf(element),
      text: text.trim().slice(0, MAX_TEXT),
      label: labelOf(element),
      box: { ...box, x: box.x + window.scrollX, y: box.y + window.scrollY },
      anchor: {
        x: (point.x - elementBox.x) / (elementBox.width || 1),
        y: (point.y - elementBox.y) / (elementBox.height || 1),
      },
    },
  }
}

export interface PinPosition extends Point {
  /** The element is gone or hidden, so the pin stands where it used to be. */
  isLost: boolean
}

export function locatePin({ box, anchor }: Target, element: Element | undefined): PinPosition {
  const rect = element?.getBoundingClientRect()
  if (rect && (rect.width || rect.height))
    return { x: rect.x + anchor.x * rect.width, y: rect.y + anchor.y * rect.height, isLost: false }
  return { x: box.x - window.scrollX, y: box.y - window.scrollY, isLost: true }
}
