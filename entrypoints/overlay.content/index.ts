import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

/** Typing in a comment must not trigger the page's shortcuts or its "click outside" handlers. */
const KEPT_FROM_PAGE = [
  'keydown',
  'keyup',
  'keypress',
  'input',
  'beforeinput',
  'paste',
  'copy',
  'cut',
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
]

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: 'pinpoint-overlay',
      position: 'inline',
      anchor: 'html',
      isolateEvents: KEPT_FROM_PAGE,
      onMount(container, _shadow, host) {
        const app = createApp(App, { ctx, host })
        app.mount(container)
        return app
      },
      onRemove: app => app?.unmount(),
    })
    // A newer copy of this script can start while the styles load; two overlays would both answer.
    if (ctx.isValid)
      ui.mount()
  },
})
