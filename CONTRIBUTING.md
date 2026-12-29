# Contributing

## Run it locally

1. Run `pnpm install && pnpm build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome-mv3`.

After a new build, click the reload button on the Nudgepin card in `chrome://extensions`. `pnpm dev` builds on each change, in a separate Chrome.

## Check your change

Run `pnpm typecheck`, `pnpm test` and `pnpm test:e2e`. The last one drives the real extension in a hidden Chrome, and needs `pnpm exec playwright install chromium` once.

GitHub runs these on Linux and Windows for every branch, and before each release. There it also installs the helper for real, with its background job. To do that on your Mac after a change to the helper, uninstall Nudgepin first, then run `NUDGEPIN_TEST_REAL_JOB=1 pnpm test`.

## Release

Every push to `main` publishes a new version, through `.github/workflows/release.yml`:

```mermaid
flowchart LR
  A[Push to main] --> B[Pick the version]
  B --> C[Run all tests and zip]
  C --> D[GitHub release with changelog and zip]
  D --> E[Helper replaces the files on each computer]
  E --> F[Extension restarts into them]
```

- The commits since the last release pick the version: `feat:` raises the middle number, `feat!:` the first one, and all others the last one.
- The changelog lists the `feat:` and `fix:` commits.
- Git tags hold the version, so `package.json` stays at `0.0.0` and a local build shows that number.
- A push that changes only documents or tests publishes nothing.

A release reaches every computer without a review, so protect `main` and your GitHub account.

`public/helper.sh` (Mac and Linux) and `public/helper.ps1` (Windows) install and update the files, and ship inside the extension. `entrypoints/background/update.ts` sees that the files changed and restarts the extension. Chrome reloads an unpacked extension only while Developer mode is on.
