<script setup lang="ts">
import { onScopeDispose, ref, shallowRef } from 'vue'
import { askBackground } from '@/utils/messages'
import { onCommentsChanged, readComments, readImages } from '@/utils/storage'
import type { PageComment } from '@/utils/types'

const comments = shallowRef<PageComment[]>()
const images = shallowRef(new Map<string, string>())
const isCopying = ref(false)
const copiedCount = ref(0)
const error = ref('')

async function show(changed: PageComment[]) {
  // Pictures first, so that the list does not jump when they arrive.
  images.value = await readImages(changed.flatMap(({ shotId, attachmentIds }) =>
    shotId ? [shotId, ...attachmentIds] : attachmentIds))
  comments.value = changed
}
readComments().then(show)
// A copy empties the list a moment before it answers; showing that would flash the "no comments" text.
onScopeDispose(onCommentsChanged(changed => isCopying.value || show(changed)))

async function currentTabId(): Promise<number> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  return tab!.id!
}

// The list must show all that a copy will take. Not awaited: a page that hangs must not hold back the list.
currentTabId()
  .then(tabId => askBackground({ type: 'save-draft', tabId }))
  .catch(error => console.warn('Pinpoint could not save the open comment', error))

async function addComment() {
  error.value = ''
  try {
    await askBackground({ type: 'start-commenting', tabId: await currentTabId() })
    window.close()
  }
  catch {
    error.value = 'Chrome does not allow comments on this page. Open another website.'
  }
}

async function copyAndClear() {
  if (isCopying.value)
    return
  error.value = ''
  isCopying.value = true
  try {
    copiedCount.value = await askBackground<number>({ type: 'copy' })
  }
  catch {
    error.value = 'Could not copy. Your comments are safe. Try again.'
  }
  finally {
    await show(await readComments())
    isCopying.value = false
  }
}

async function undo() {
  await askBackground({ type: 'undo' })
  copiedCount.value = 0
}
</script>

<template>
  <main v-if="comments">
    <ol v-if="comments.length" class="comments">
      <li v-for="(comment, index) in comments" :key="comment.id">
        <span class="number">{{ index + 1 }}</span>
        <div class="details">
          <p v-if="comment.note.trim()" class="note">{{ comment.note.trim() }}</p>
          <p class="page" :title="comment.url">{{ comment.title || comment.url }}</p>
          <img
            v-if="comment.shotId && images.has(comment.shotId)"
            class="shot"
            :src="images.get(comment.shotId)"
            :alt="`Screenshot for comment ${index + 1}`"
          >
          <div v-if="comment.attachmentIds.length" class="attachments">
            <img
              v-for="(id, picture) in comment.attachmentIds"
              :key="id"
              :src="images.get(id)"
              :alt="`Picture ${picture + 1} attached to comment ${index + 1}`"
            >
          </div>
        </div>
      </li>
    </ol>
    <div v-else class="empty" role="status">
      <template v-if="copiedCount">
        <h1>Copied {{ copiedCount === 1 ? '1 comment' : `${copiedCount} comments` }}</h1>
        <p>Paste into your AI app.</p>
      </template>
      <template v-else>
        <h1>Comment on any page</h1>
        <p>Click an item or select text, then write what should change. Your comments show here.</p>
      </template>
    </div>

    <footer>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="comments.length">
        <button type="button" @click="addComment">Add comment</button>
        <span class="spacer" />
        <button type="button" class="primary" :aria-disabled="isCopying" @click="copyAndClear">
          {{ isCopying ? 'Copying…' : 'Copy and clear' }}
        </button>
      </template>
      <template v-else>
        <button v-if="copiedCount" type="button" @click="undo">Undo</button>
        <span class="spacer" />
        <button type="button" class="primary" @click="addComment">Add comment</button>
      </template>
    </footer>
  </main>
</template>
