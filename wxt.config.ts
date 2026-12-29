import { defineConfig } from 'wxt'

/** First Chrome whose service worker can write to the clipboard. */
const CHROME = '157'

export default defineConfig({
  modules: ['@wxt-dev/module-vue', '@wxt-dev/auto-icons'],
  // Chrome's "Load unpacked" file picker hides dot-folders such as WXT's default `.output`.
  outDir: 'dist',
  autoIcons: { baseIconPath: 'assets/icon.svg' },
  // For older targets the build rewrites `light-dark()` in a way that `!important` on `:host` breaks.
  vite: () => ({ build: { target: `chrome${CHROME}` } }),
  manifest: {
    name: 'Pinpoint',
    minimum_chrome_version: CHROME,
    permissions: ['storage', 'unlimitedStorage', 'clipboardWrite', 'contextMenus', 'scripting'],
    host_permissions: ['<all_urls>'],
    action: { default_title: 'Pinpoint: add a comment, or copy your comments' },
    commands: {
      'toggle-comment-mode': {
        suggested_key: { default: 'Alt+Shift+C' },
        description: 'Start or stop adding comments',
      },
    },
  },
})
