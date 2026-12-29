import { askOverlay } from '@/utils/messages'

const ALARM = 'check-for-update'
const CHECK_MINUTES = 5
const ANSWER_MS = 1000

/** The helper replaces the extension's files, but Chrome keeps running the old ones until a reload. */
async function hasNewFiles(): Promise<boolean> {
  const response = await fetch(browser.runtime.getURL('/manifest.json' as '/popup.html'), { cache: 'no-store' })
  const { version } = await response.json()
  return version !== browser.runtime.getManifest().version
}

async function isUserCommenting(): Promise<boolean> {
  const tabs = await browser.tabs.query({ discarded: false })
  const answers = await Promise.all(tabs.map(({ id }) => Promise.race([
    askOverlay<boolean>(id!, { type: 'is-commenting' }).catch(() => false),
    // A tab that hangs has nobody commenting in it.
    new Promise<boolean>(resolve => setTimeout(resolve, ANSWER_MS, false)),
  ])))
  return answers.includes(true)
}

async function restartIntoUpdate() {
  if (await hasNewFiles() && !await isUserCommenting())
    browser.runtime.reload()
}

export async function watchForUpdates() {
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM)
      restartIntoUpdate().catch(error => console.warn('Nudgepin could not check for an update', error))
  })
  // Creating it on every start of the worker would push the next check back each time.
  if (!await browser.alarms.get(ALARM))
    await browser.alarms.create(ALARM, { periodInMinutes: CHECK_MINUTES })
}
