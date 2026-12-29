<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import type { Attachment, Point } from '@/utils/types'
import { readAsDataUrl, toBlob } from './pictures'
import Thumbnail from './Thumbnail.vue'

const { at, isNew, isSaving, error } = defineProps<{
  at: Point
  isNew: boolean
  isSaving: boolean
  error: string
}>()
const emit = defineEmits<{ save: [], cancel: [], delete: [] }>()
const note = defineModel<string>('note', { required: true })
const attachments = defineModel<Attachment[]>('attachments', { required: true })

const EDGE = 12
const form = useTemplateRef('form')
const input = useTemplateRef('input')
const position = ref<Point>(at)
const pictureError = ref('')

function keepInView() {
  const { width, height } = form.value!.getBoundingClientRect()
  position.value = {
    x: Math.max(EDGE, Math.min(at.x + 20, window.innerWidth - width - EDGE)),
    y: Math.max(EDGE, Math.min(at.y - 8, window.innerHeight - height - EDGE)),
  }
}

const sizeWatcher = new ResizeObserver(keepInView)
// Leaving the page also counts as a size change.
onBeforeUnmount(() => sizeWatcher.disconnect())

onMounted(() => {
  keepInView()
  sizeWatcher.observe(form.value!)
  input.value!.focus({ preventScroll: true })
})

function onEnter(event: KeyboardEvent) {
  // Enter also confirms a word in Japanese, Chinese and Korean input.
  if (event.shiftKey || event.isComposing)
    return
  event.preventDefault()
  save()
}

let picturesRead = Promise.resolve()

/** Waits for pasted pictures, because Enter can come before Chrome has read them. */
async function save() {
  await picturesRead
  emit('save')
}

function onPaste(event: ClipboardEvent) {
  const files = [...event.clipboardData?.files ?? []].filter(file => file.type.startsWith('image/'))
  if (!files.length)
    return
  event.preventDefault()
  pictureError.value = ''
  picturesRead = picturesRead.then(() => attach(files))
}

async function attach(files: File[]) {
  for (const file of files) {
    try {
      const dataUrl = await readAsDataUrl(file)
      ;(await createImageBitmap(toBlob(dataUrl))).close()
      attachments.value = [...attachments.value, { dataUrl }]
    }
    catch {
      pictureError.value = 'Could not read this picture. Paste a PNG or JPEG.'
    }
  }
}
</script>

<template>
  <form
    ref="form"
    class="composer"
    role="dialog"
    :aria-label="isNew ? 'Add comment' : 'Edit comment'"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    @submit.prevent="save"
  >
    <textarea
      ref="input"
      v-model="note"
      rows="3"
      aria-label="Comment"
      placeholder="What should change? You can paste a picture."
      @keydown.enter="onEnter"
      @paste="onPaste"
    />
    <ul v-if="attachments.length" class="attachments">
      <li v-for="(attachment, index) in attachments" :key="attachment.dataUrl">
        <Thumbnail :data-url="attachment.dataUrl" />
        <button
          type="button"
          :aria-label="`Remove picture ${index + 1}`"
          @click="attachments = attachments.filter(other => other !== attachment)"
        >
          ×
        </button>
      </li>
    </ul>
    <p v-if="error || pictureError" class="error" role="alert">
      {{ error || pictureError }}
    </p>
    <footer>
      <button v-if="!isNew" type="button" class="quiet danger" @click="emit('delete')">
        Delete
      </button>
      <span class="spacer" />
      <button type="button" class="quiet" @click="emit('cancel')">
        Cancel
      </button>
      <button type="submit" class="primary" :disabled="isSaving">
        {{ isNew ? 'Add comment' : 'Save comment' }}
      </button>
    </footer>
  </form>
</template>
