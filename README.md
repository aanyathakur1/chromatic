# Chromatic

Chromatic is a computational creative direction platform.

> The mathematics of taste.

## Preview locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js. The landing page links to the studio at `/studio/`. Add JPEG, PNG, or WebP files by browsing or dropping them onto the contact sheet upload area. Choose **Analyze collection** to see palettes, brightness, saturation, tonal contrast, and a cool–warm proxy. Photos and analysis stay in the browser session.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The webpack production build bundles the local analysis worker and writes static files to `out/`. Serve that folder with a static HTTP server.

See [PROJECT.md](PROJECT.md) for the architecture and roadmap and [DESIGN.md](DESIGN.md) for the visual system.
