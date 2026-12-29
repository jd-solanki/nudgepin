# Contributing

## Run it locally

1. Run `pnpm install && pnpm build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome-mv3`.

After a new build, click the reload button on the Nudgepin card in `chrome://extensions`. `pnpm dev` builds on each change, in a separate Chrome.

## Check your change

Run `pnpm typecheck`, `pnpm test` and `pnpm test:e2e`. The last one drives the real extension in a hidden Chrome, and needs `pnpm exec playwright install chromium` once.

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
