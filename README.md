# Generative Art Gallery

Make pretty math-art in your browser. A flow-field generator with a live param
explorer, shareable links, and a curated gallery. Pure client-side p5.js — no
backend, no build step.

**[▶ Live demo](https://YOUR-DEPLOY-URL)** <!-- replace after deploying -->

## Showcase

Every image below is reproducible — its seed is listed next to it. Open the demo,
type the seed (or paste the share link), and you get the exact same picture.

| | |
|---|---|
| ![First Light](docs/images/first-light.png)<br>`seed 42` · Ember | ![Tide](docs/images/tide.png)<br>`seed 1337` · Deep Sea |
| ![Solar Wind](docs/images/solar-wind.png)<br>`seed 99` · Solar | ![Neon Drift](docs/images/neon-drift.png)<br>`seed 256` · Vapor |
| ![Glacier](docs/images/glacier.png)<br>`seed 4096` · Deep Sea | ![Voltage](docs/images/voltage.png)<br>`seed 31415` · Vapor |

## How it works

Every image is a pure function of `(seed, params)`. The renderer calls
`randomSeed(seed)` and `noiseSeed(seed)` before drawing, so the same seed and
slider values always produce a pixel-identical result. That single property gives
you:

- **Shareable URLs** — the params live in the link hash (`#s=42&pc=2000&…`), so a
  link regenerates the art exactly, on any machine.
- **A gallery** that is just an array of seeds — each thumbnail is rendered from
  its preset on the fly.
- **The reproducible showcase images above**, generated straight from their seeds.

The five sliders control particle count, noise scale, step size, trail opacity,
and palette; "Randomize" rolls a new seed while keeping your slider settings.

## Run locally

ES modules require HTTP (not `file://`):

```bash
npm run dev
# open http://localhost:8000   (or http://127.0.0.1:8000)
```

## Test

The pure-logic modules (`params`, `palettes`, `presets`) are unit-tested with
Node's built-in runner:

```bash
npm test
```

## Deploy

It's a static site — `index.html` at the root, no build step. Pick one:

- **GitHub Pages:** push to GitHub, then Settings → Pages → deploy from the
  default branch root.
- **Vercel:** `npx vercel` and accept the defaults (no framework, no build command).

After deploying, replace `YOUR-DEPLOY-URL` above and confirm a shared link from
the live site round-trips.
