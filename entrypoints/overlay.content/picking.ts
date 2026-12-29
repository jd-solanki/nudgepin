import type { Point } from '@/utils/types'
import { elementAt, selectedRange } from './target'

/** Page reactions that must not run while the user picks: menus closing, links opening, drags starting. */
const BLOCKED_EVENTS = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'touchstart',
  'touchend',
  'dragstart',
] as const

/** On these, a mouse press opens or focuses something and never selects text. */
const PRESS_SENSITIVE = 'select, input, textarea, button, summary, video, audio, [contenteditable]'

interface PickingOptions {
  host: HTMLElement
  onHover: (element: Element | undefined) => void
  onPick: (element: Element, point: Point, range?: Range) => void
}

/** Turns page clicks and text selections into picks. Returns a function that gives the page back. */
export function startPicking({ host, onHover, onPick }: PickingOptions): () => void {
  const listeners = new AbortController()
  const options = { capture: true, signal: listeners.signal, passive: false }
  const isOurs = (event: Event) => event.composedPath().includes(host)

  const cursor = document.createElement('style')
  cursor.textContent = '* { cursor: crosshair !important; }'
  document.documentElement.append(cursor)

  window.addEventListener('pointermove', event => onHover(isOurs(event) ? undefined : elementAt(event)), options)
  document.documentElement.addEventListener('pointerleave', () => onHover(undefined), { signal: listeners.signal })

  for (const type of BLOCKED_EVENTS) {
    window.addEventListener(type, (event) => {
      if (isOurs(event))
        return
      event.stopImmediatePropagation()
      const element = elementAt(event)
      if (type !== 'pointerdown' && (type !== 'mousedown' || element?.closest(PRESS_SENSITIVE)))
        event.preventDefault()
      if (type === 'pointerdown')
        window.getSelection()?.removeAllRanges()
      if (type === 'pointerup' && element && event.isTrusted && (event as PointerEvent).button === 0) {
        const { clientX: x, clientY: y } = event as PointerEvent
        onPick(element, { x, y }, selectedRange())
      }
    }, options)
  }

  return () => {
    listeners.abort()
    cursor.remove()
    onHover(undefined)
  }
}
