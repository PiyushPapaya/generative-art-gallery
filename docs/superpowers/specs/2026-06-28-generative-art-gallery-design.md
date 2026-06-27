# Generative Art Gallery — Design Spec

**Date:** 2026-06-28
**Status:** Approved, ready for implementation planning
**Scope:** Layers 1 + 2 (Minimum Shippable + Star Multiplier). Layer 3 (additional algorithms) is explicitly **out of scope**.

## Summary

A single static web page that generates abstract art with code. A canvas in the
middle runs a **flow-field** generative algorithm; a panel of sliders changes how
it looks in real time; a strip of preset thumbnails sits below. No backend, no
database, no build step. Deploy to GitHub Pages or Vercel for free — the live
demo is the marketing.

The whole project hinges on **seeded determinism**: every piece of art is a pure
function of `(seed, params)`. The same seed and params always produce a
pixel-identical image. From that one property, three high-value features fall out
nearly for free: shareable URLs, a gallery that is just an array of seeds, and
reproducible README images.

## Goals

- One algorithm (flow field) done beautifully.
- A live explorer: ~5 sliders + seed, randomize, PNG export.
- Shareable seed/param URLs that round-trip exactly across machines.
- A curated gallery of ~12 hand-picked presets that load into the explorer.
- A README full of seeded, reproducible images.
- Deployed and live.

## Non-Goals (out of scope for this spec)

- Additional algorithms (particle systems, Voronoi, circle packing, etc.).
- Any plugin/abstraction layer for "infinitely many algorithms." Build one flow
  field well; generalize only once two concrete algorithms exist.
- Any backend, account system, image hosting, or database.
- A framework (React/Vue/etc.). Vanilla p5.js + plain HTML/CSS only.

## Architecture & Files

No build step. Static files served directly; open `index.html` locally or deploy as-is.

```
index.html      canvas + control panel + gallery strip + share/export buttons
style.css       layout & control styling
src/
  sketch.js     p5 instance: the flow-field renderer (the art)
  params.js     param schema, defaults, URL-hash encode/decode, clamping
  palettes.js   curated color palettes (the visual "taste" lives here)
  presets.js    the ~12 hand-picked gallery entries
  gallery.js    renders thumbnails, wires click -> load into explorer
  app.js        glue: read URL on load, wire sliders, randomize, share, export
README.md       seeded showcase images
```

Each module has one clear job and communicates through plain data (`params`
objects). `sketch.js` knows nothing about the DOM controls; `app.js` owns the
wiring between DOM and the renderer.

## The Core Contract (the moat)

One pure rendering path: `render(seed, params)` produces pixel-identical output
every time. At the start of each render the sketch calls:

```js
randomSeed(seed);
noiseSeed(seed);
```

**Everything visual must derive only from `seed` + `params`.** No `Date.now()`,
no unseeded `random()`, no wall-clock or non-deterministic input in the drawing
path. This rule is what makes shareable URLs, the gallery, and reproducible
README images all work. It is the single most important invariant in the project.

## Parameters

The explorer exposes five tunable params plus the seed.

| param          | control                       | range / values            | meaning                                |
|----------------|-------------------------------|---------------------------|----------------------------------------|
| `particleCount`| slider                        | 500–8000                  | number of particles tracing the field  |
| `noiseScale`   | slider                        | 0.001–0.02                | swirliness of the flow                 |
| `stepSize`     | slider                        | 1–8                       | how far each particle moves per step   |
| `trailOpacity` | slider                        | 1–40                      | low = long smoky trails; high = crisp  |
| `paletteId`    | dropdown                      | index into `palettes.js`  | color palette                          |
| `seed`         | number display + randomize    | integer                   | the determinism key                    |

All ranges are enforced by clamping on load (see Error Handling).

## Data Flow

```
URL hash  ->  params  ->  sliders + canvas
   ^                              |
   |______________________________|
   (any change rewrites the hash)
```

Any change — slider drag, randomize, or gallery click — updates the `params`
object, re-renders the canvas, and rewrites the URL hash. The URL is therefore
always a shareable snapshot of exactly what is on screen.

- **Hash format:** compact but human-readable, e.g.
  `#s=42&pc=2000&ns=0.006&ss=2&to=12&pal=3`.
  `params.js` owns `encode(params) -> hash` and `decode(hash) -> params`.
- **Randomize:** default behavior is **new random seed, keep current slider
  settings** (so the user keeps exploring their chosen look with fresh
  structure). A full re-roll variant may be offered; the default is new-seed-only.

## Gallery (12 presets)

`presets.js` is an array of `{ seed, params, title }` — no images stored anywhere.

- On page load, `gallery.js` renders each preset once into an **offscreen,
  low-resolution `p5.Graphics`** buffer and caches the resulting thumbnail. The
  gallery is **not** 12 live animations — that would be too heavy. Render once,
  display static thumbnails.
- Clicking a thumbnail loads that preset's `{ seed, params }` into the explorer
  and updates the URL hash. From there the user remixes via the sliders.

## Share + Export

- **Share:** a button copies the current URL to the clipboard and shows a brief
  "copied!" confirmation. The copied URL regenerates the exact art on any machine.
- **Export PNG:** a button calls `saveCanvas` to download the current frame at
  full canvas resolution.

## Error Handling / Robustness

- A malformed or garbage URL hash falls back to a known-good default preset
  rather than crashing.
- Every param value is clamped to its valid range when loaded from a hash or
  preset, so out-of-range or hostile input cannot break rendering.
- The canvas is sized responsively: full experience on a laptop; on narrow
  screens the controls stack below the canvas. The art remains deterministic
  regardless of canvas size (size is a render target, not a seed input).

## Definition of Done

- Deployed to GitHub Pages or Vercel with a working live demo.
- README contains at least 6 seeded showcase images, each labeled with its seed.
- Share-URL round-trips correctly: pasting a generated URL into a fresh browser
  produces pixel-identical art.
- All 12 gallery presets load into the explorer and render correctly.
- The five sliders, randomize, share, and PNG export all work.

## Suggested Build Order

1. Flow-field rendering on canvas, looking decent (deterministic from the start).
2. Sliders wired up; randomize + seed display working.
3. PNG export; color palettes; visual polish (this is where the "pretty" work is).
4. URL hash encode/decode + share button (round-trip verified).
5. The 12-preset gallery with cached thumbnails.
6. README with seeded images; deploy.
