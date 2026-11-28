# Chromatic

Chromatic is a computational creative direction platform.

> The mathematics of taste.

## Preview locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js. The landing page links to the studio at `/studio/`. Add JPEG, PNG, or WebP files by browsing or dropping them onto the contact sheet upload area. Choose **Analyze collection** to see palettes, brightness, saturation, tonal contrast, and a cool–warm proxy. Open **Match** to upload and rank separate candidates, inspect their compatibility with the analyzed reference collection, adjust the six metric weights, or move a candidate into the collection. Photos, analysis, and preferences are saved locally in this browser on this device. Use **Local data → Clear all workspace data** to remove both photo sets and reset Studio preferences. **Clear collection** only clears the references.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The webpack production build bundles the local analysis worker and writes static files to `out/`. Serve that folder with a static HTTP server.

To run the Chromium integration test against the export, install Playwright Core into a temporary directory and use a local Chromium binary. Run the server and the test in separate terminals.

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory out
```

```sh
npm install --prefix /tmp/chromatic-browser --cache /tmp/chromatic-npm playwright-core
PLAYWRIGHT_MODULE=/tmp/chromatic-browser/node_modules/playwright-core/index.mjs \
  CHROMIUM_PATH=/usr/bin/chromium node --test tests/studio.browser.mjs
```

Set `STUDIO_SCREENSHOT_DIR` when running the Chromium test to capture the populated workspaces at desktop and phone sizes.

See [PROJECT.md](PROJECT.md) for the architecture and roadmap and [DESIGN.md](DESIGN.md) for the visual system.
