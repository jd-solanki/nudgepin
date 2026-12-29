<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { ContentScriptContext } from 'wxt/utils/content-script-context'
import { answer, askBackground } from '@/utils/messages'
import type { OverlayRequest } from '@/utils/messages'
import { pageKey } from '@/utils/page-key'
import { onCommentsChanged, readComments, readImages } from '@/utils/storage'
import type { Attachment, Box, PageComment, Point, Target } from '@/utils/types'
import Composer from './Composer.vue'
import { startPicking } from './picking'
import { describeTarget, elementAt, findElement, locatePin, selectedRange, toBox } from './target'
import type { PinPosition } from './target'

const { ctx, host } = defineProps<{ ctx: ContentScriptContext, host: HTMLElement }>()

interface Toast {
  text: string
  canUndo?: boolean
  isError?: boolean
}

interface Draft {
  /** Set when the draft edits a stored comment. */
  id?: string
  at: Point
  note: string
  attachments: Attachment[]
  /** What `note` and `attachments` started as, to tell if the user changed them. */
  original: { note: string, attachments: Attachment[] }
  /** Set when the draft is a new comment. */
  picked?: { target: Target, shot?: string }
}

const TOAST_MS = 10_000
const RELOCATE_MS = 500

const url = ref(location.href)
const comments = shallowRef<PageComment[]>([])
const isPicking = ref(false)
const isCapturing = ref(false)
const isSaving = ref(false)
const saveError = ref('')
const draft = ref<Draft>()
const toast = ref<Toast>()
const hovered = shallowRef<Element>()
const hoverBox = shallowRef<Box>()
const pinPositions = shallowRef(new Map<string, PinPosition>())

const pins = computed(() => comments.value
  .map((comment, index) => ({ comment, number: index + 1 }))
  .filter(({ comment }) => pageKey(comment.url) === pageKey(url.value)))
const isTracking = computed(() => isPicking.value || pins.value.length > 0)

readComments().then(stored => comments.value = stored)
onScopeDispose(onCommentsChanged(changed => comments.value = changed))
ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => url.value = newUrl.href)

// --- Following the page ---

const elements = new Map<string, Element>()
let nextRelocateAt = 0

function elementOf({ id, target }: PageComment, mayRelocate: boolean): Element | undefined {
  const known = elements.get(id)
  if (known?.isConnected || !mayRelocate)
    return known?.isConnected ? known : undefined
  const found = findElement(target.selector)
  if (found)
    elements.set(id, found)
  else
    elements.delete(id)
  return found
}

function track(now: number) {
  // A page can replace its whole document body, or remove the dialog that holds the overlay.
  if (!host.isConnected)
    bringToFront()
  const mayRelocate = now >= nextRelocateAt
  if (mayRelocate)
    nextRelocateAt = now + RELOCATE_MS

  const positions = new Map(pins.value.map(({ comment }) =>
    [comment.id, locatePin(comment.target, elementOf(comment, mayRelocate))]))
  if (JSON.stringify([...positions]) !== JSON.stringify([...pinPositions.value]))
    pinPositions.value = positions

  const box = hovered.value?.isConnected ? toBox(hovered.value.getBoundingClientRect()) : undefined
  if (JSON.stringify(box) !== JSON.stringify(hoverBox.value))
    hoverBox.value = box
}

let frame = 0
function trackEachFrame(now: number) {
  track(now)
  frame = requestAnimationFrame(trackEachFrame)
}
watch([isTracking, pins], () => {
  cancelAnimationFrame(frame)
  nextRelocateAt = 0
  if (isTracking.value)
    frame = requestAnimationFrame(trackEachFrame)
})
onScopeDispose(() => cancelAnimationFrame(frame))

/** Puts the overlay above everything, page dialogs included: a modal dialog blocks all that is outside it. */
function bringToFront() {
  const parent = [...document.querySelectorAll('dialog:modal')].at(-1) ?? document.documentElement
  if (host.parentElement !== parent)
    parent.append(host)
  host.popover = 'manual'
  host.hidePopover()
  host.showPopover()
}

// --- Comment mode ---

let stopPicking: (() => void) | undefined

function onHover(element: Element | undefined) {
  hovered.value = element
  // Tracking can stop together with comment mode, and then no later frame removes the box.
  if (!element)
    hoverBox.value = undefined
}

function setPicking(on: boolean) {
  if (on === isPicking.value)
    return
  isPicking.value = on
  if (on) {
    bringToFront()
    toast.value = undefined
    stopPicking = startPicking({
      host,
      onHover,
      onPick: (element, point, range) => {
        if (draft.value)
          closeUnchangedDraft()
        else
          startDraft(element, point, range)
      },
    })
  }
  else {
    stopPicking?.()
  }
}
onScopeDispose(() => stopPicking?.())

let contextMenu: { element: Element, point: Point, range?: Range } | undefined
ctx.addEventListener(window, 'contextmenu', (event) => {
  const element = elementAt(event)
  contextMenu = element && { element, point: { x: event.clientX, y: event.clientY }, range: selectedRange() }
}, { capture: true })

// --- Draft ---

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

let focusedBefore: Element | null = null

function openDraft(opened: Omit<Draft, 'original'>) {
  focusedBefore = document.activeElement
  saveError.value = ''
  draft.value = { ...opened, original: { note: opened.note, attachments: opened.attachments } }
}

function closeDraft() {
  draft.value = undefined
  if (focusedBefore instanceof HTMLElement && focusedBefore !== document.body)
    focusedBefore.focus({ preventScroll: true })
}

function closeUnchangedDraft() {
  if (!draft.value)
    return
  const { note, attachments, original } = draft.value
  if (note === original.note && attachments.length === original.attachments.length)
    closeDraft()
}

async function startDraft(element: Element, point: Point, range?: Range) {
  if (isCapturing.value)
    return
  const { target, box } = describeTarget(element, point, range)
  isCapturing.value = true
  let shot: string | undefined
  try {
    // The overlay must be off the screen before Chrome takes the picture.
    await nextTick()
    await nextFrame()
    await nextFrame()
    shot = await askBackground<string>({ type: 'capture', box, viewportWidth: window.innerWidth })
  }
  catch (error) {
    console.warn('Nudgepin could not take a screenshot', error)
    toast.value = { text: 'Could not take a screenshot. Your comment still works without it.', isError: true }
  }
  finally {
    isCapturing.value = false
  }
  bringToFront()
  openDraft({ at: point, note: '', attachments: [], picked: { target, shot } })
}

async function editPin({ id, note, attachmentIds }: PageComment) {
  if (draft.value)
    closeUnchangedDraft()
  if (draft.value)
    return
  const images = await readImages(attachmentIds)
  openDraft({
    id,
    at: pinPositions.value.get(id)!,
    note,
    attachments: [...images].map(([id, dataUrl]) => ({ id, dataUrl })),
  })
}

async function saveDraft() {
  if (!draft.value || isSaving.value)
    return
  const { id, note, attachments, picked } = draft.value
  if (!note.trim() && !attachments.length) {
    saveError.value = 'Write what should change, or paste a picture.'
    return
  }
  isSaving.value = true
  saveError.value = ''
  try {
    // Vue proxies cannot cross to the background.
    const plainAttachments = attachments.map(({ id, dataUrl }) => ({ id, dataUrl }))
    if (id) {
      await askBackground({ type: 'edit', edit: { id, note, attachments: plainAttachments } })
    }
    else {
      await askBackground({
        type: 'add',
        comment: {
          ...JSON.parse(JSON.stringify(picked)),
          note,
          attachments: plainAttachments,
          url: location.href,
          title: document.title,
          viewport: { width: window.innerWidth, height: window.innerHeight },
        },
      })
    }
    closeDraft()
  }
  catch (error) {
    saveError.value = ctx.isValid
      ? 'Could not save this comment. Try again.'
      : 'Nudgepin was updated. Copy your text, then reload this page.'
    throw error
  }
  finally {
    isSaving.value = false
  }
}

async function deleteDraftComment() {
  await askBackground({ type: 'delete', id: draft.value!.id! })
  closeDraft()
  toast.value = { text: 'Deleted comment.', canUndo: true }
}

ctx.addEventListener(window, 'keydown', (event) => {
  if (event.key !== 'Escape' || event.isComposing || !(draft.value || isPicking.value))
    return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (draft.value)
    closeDraft()
  else
    setPicking(false)
}, { capture: true })

// Page dialogs pull focus back when it leaves them, which would take it from the comment box.
for (const type of ['focusin', 'focusout'] as const) {
  ctx.addEventListener(window, type, (event) => {
    if (draft.value && (event.target === host || event.relatedTarget === host))
      event.stopImmediatePropagation()
  }, { capture: true })
}

// --- Toast ---

let toastTimer: ReturnType<typeof setTimeout> | undefined
function holdToast() {
  clearTimeout(toastTimer)
}
function releaseToast() {
  holdToast()
  toastTimer = setTimeout(() => toast.value = undefined, TOAST_MS)
}
watch(toast, releaseToast)

async function undo() {
  await askBackground({ type: 'undo' })
  toast.value = undefined
}

// --- Requests from the popup, the shortcut and the menu ---

onScopeDispose(answer<OverlayRequest>((request) => {
  switch (request.type) {
    case 'ping': return
    case 'start-commenting': return setPicking(true)
    case 'stop-commenting': return setPicking(false)
    case 'is-commenting': return isPicking.value || !!draft.value
    case 'toggle-comment-mode': return setPicking(!isPicking.value)
    case 'comment-at-context-menu': {
      if (!contextMenu?.element.isConnected || draft.value)
        return setPicking(true)
      const { element, point, range } = contextMenu
      startDraft(element, point, range)
      return
    }
    case 'save-draft': {
      closeUnchangedDraft()
      return saveDraft()
    }
  }
}))
</script>

<template>
  <div class="layer theme" :data-hidden="isCapturing || undefined">
    <div
      v-if="hoverBox && !draft"
      class="highlight"
      :style="{ left: `${hoverBox.x}px`, top: `${hoverBox.y}px`, width: `${hoverBox.width}px`, height: `${hoverBox.height}px` }"
    />

    <template v-for="{ comment, number } in pins" :key="comment.id">
      <button
        v-if="pinPositions.get(comment.id)"
        type="button"
        class="pin"
        :data-lost="pinPositions.get(comment.id)!.isLost || undefined"
        :aria-label="`Edit comment ${number}: ${comment.note}`"
        :title="pinPositions.get(comment.id)!.isLost ? `${comment.note}\n(This item is not on the page now)` : comment.note"
        :style="{ transform: `translate(${pinPositions.get(comment.id)!.x}px, ${pinPositions.get(comment.id)!.y}px) translateY(-100%)` }"
        @click="editPin(comment)"
      >
        {{ number }}
      </button>
    </template>
    <span v-if="draft?.picked" class="pin" :style="{ transform: `translate(${draft.at.x}px, ${draft.at.y}px) translateY(-100%)` }">
      {{ comments.length + 1 }}
    </span>

    <Composer
      v-if="draft"
      :key="draft.id"
      v-model:note="draft.note"
      v-model:attachments="draft.attachments"
      :at="draft.at"
      :is-new="!draft.id"
      :is-saving="isSaving"
      :error="saveError"
      @save="saveDraft().catch(() => {})"
      @cancel="closeDraft"
      @delete="deleteDraftComment"
    />

    <div class="bottom">
      <div role="status">
        <div v-if="toast" class="bar" :data-error="toast.isError || undefined" @pointerenter="holdToast" @pointerleave="releaseToast">
          <span>{{ toast.text }}</span>
          <button v-if="toast.canUndo" type="button" @click="undo">
            Undo
          </button>
          <button type="button" aria-label="Close message" @click="toast = undefined">
            ×
          </button>
        </div>
      </div>
      <div v-if="isPicking" class="bar">
        <span>Click an item or select text to comment.</span>
        <span v-if="comments.length" class="hint">Toolbar icon shows {{ comments.length === 1 ? 'your comment' : `your ${comments.length} comments` }}.</span>
        <button type="button" @click="setPicking(false)">
          Stop <kbd>Esc</kbd>
        </button>
      </div>
    </div>
  </div>
</template>
