# Nudgepin

A Chrome extension to pin comments on any web page, then copy them all with one click for an AI prompt.

```mermaid
flowchart LR
  A[Press the toolbar icon, then Add comment] --> B[Click an item or select text]
  B --> C[Write a comment]
  C --> B
  C --> D[Press the icon, then Copy and clear]
  D --> E[Paste into your AI app]
```

## Install

It needs the Chrome version in `minimum_chrome_version` in `wxt.config.ts`, or newer.

1. Run `pnpm install && pnpm build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome-mv3`.
4. Pin Nudgepin to the toolbar.

After a new build, click the reload button on the Nudgepin card in `chrome://extensions`.

## Use

- **Icon:** opens the list of your comments and their pictures. **Copy and clear** copies them all, empties the list and stops comment mode.
- **Add comment** in the list, **`Alt+Shift+C`**, or the right-click menu: starts comment mode. Change the shortcut in `chrome://extensions/shortcuts`.
- **Enter** saves a comment. **Shift+Enter** adds a line. **Esc** closes.
- **Paste a picture** into a comment to attach it.
- **Undo:** use the button after a copy, or right-click the icon and choose **Undo last copy or delete**.

The copy holds text and one picture. Some apps keep only one of them, so the picture also shows your comments.

Comments stay in your browser. Nudgepin sends nothing to a server.

## Limits

- Chrome does not let extensions run on its own pages, such as `chrome://settings` and the Chrome Web Store.
- An embedded page (an iframe) gets a comment as one item, not on the items inside it.

## Develop

- `pnpm dev`: build on each change, in a separate Chrome.
- `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`: checks. Run `pnpm exec playwright install chromium` once before the last one.

## Release

Every push to `main` publishes a new version, through `.github/workflows/release.yml`:

```mermaid
flowchart LR
  A[Push to main] --> B[Pick the version]
  B --> C[Run all tests and zip]
  C --> D[Submit to the Chrome Web Store]
  D --> E[GitHub release with changelog and zip]
```

- The commits since the last release pick the version: `feat:` raises the middle number, `feat!:` the first one, and all others the last one.
- The changelog lists the `feat:` and `fix:` commits.
- Git tags hold the version, so `package.json` stays at `0.0.0` and a local build shows that number.
- A push that changes only documents, tests or `store/` publishes nothing.
- A new push replaces a version that still waits for review, so its review starts again.

The store step is skipped until these exist in the GitHub repository settings, under **Secrets and variables > Actions**:

| Name | Kind | Where to find it |
| --- | --- | --- |
| `CHROME_EXTENSION_ID` | Variable | Developer Dashboard, on the item, after the first manual upload |
| `CHROME_PUBLISHER_ID` | Variable | Developer Dashboard, **Publisher > Settings** |
| `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | Variable | [Google Cloud service account](https://developer.chrome.com/docs/webstore/service-accounts), also added in the Developer Dashboard |
| `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` | Secret | `private_key` in the JSON key of that service account |

The text for the store page is in `store/listing.md`.
