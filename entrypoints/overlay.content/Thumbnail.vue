<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { toBlob } from './pictures'

const { dataUrl } = defineProps<{ dataUrl: string }>()
const SIZE = 112

const canvas = useTemplateRef('canvas')

// A canvas, not an <img>: the page's Content Security Policy can block data: images.
onMounted(async () => {
  const image = await createImageBitmap(toBlob(dataUrl))
  const scale = Math.max(SIZE / image.width, SIZE / image.height)
  const [width, height] = [image.width * scale, image.height * scale]
  canvas.value?.getContext('2d')?.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height)
})
</script>

<template>
  <canvas ref="canvas" :width="SIZE" :height="SIZE" />
</template>
