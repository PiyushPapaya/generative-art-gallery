# Generative Art Gallery — Motion, Export & Expansion

**Date:** 2026-06-28
**Status:** Approved design → ready for implementation plan
**Author:** brainstormed with Claude

---

## 1. Context & Goals

The Generative Art Gallery is a p5.js flow-field generator. A seed plus five
sliders (`particleCount`, `noiseScale`, `stepSize`, `trailOpacity`,
`paletteId`) produce a deterministic square image; the URL hash encodes the
parameters so any image regenerates exactly, anywhere. Today it exports a single
static square PNG.

This project adds three capabilities, in order:

- **Motion** — the artwork comes alive (4 selectable motion modes).
- **Export** — animated WebM, animated GIF, PNG-sequence ZIP, and multi-
  resolution / multi-aspect-ratio stills for wallpapers.
- **Expansion** — favorites, a randomizer, a palette editor, and a pluggable
  generator architecture with a second generator.

**Non-goals / invariants:**

- The deterministic `seed + params → image` contract is preserved. The existing
  still render and the shareable URL must produce byte-comparable output to
  today's `still` path.
- No build step is introduced. The project stays as ES modules served statically
  (`npm run dev` → `node scripts/dev.js`).
- p5.js remains the only runtime rendering dependency. New libraries (gif.js,
  a zip writer) are added only in the phase that needs them and loaded lazily.

### 1.1 Prerequisite (already done): load-speed fix

Recorded here for completeness; shipped ahead of this spec.

- `npm run dev` now runs `node scripts/dev.js`, a zero-dependency static server
  (was `npx --yes serve`, which re-downloaded over the network → multi-minute
  cold starts). Verified: sub-second start, 8–47 ms responses.
- `gallery.js` renders the 12 preset thumbnails lazily (`IntersectionObserver`)
  during idle time (`requestIdleCallback`) at capped fidelity (≤1200 particles,
  140 steps), instead of rendering all 12 to completion synchronously on the
  main thread during load. Verified: all tests pass.

---

## 2. Architecture

### 2.1 Current shape

```
params.js   — pure param schema, encode/decode, clamp (no p5, no DOM)
palettes.js — palette list + getPalette
sketch.js   — FlowField: reset/step/runToEnd, MAX_STEPS budget
presets.js  — 12 named presets
gallery.js  — renders preset thumbnails (now lazy)
app.js      — p5 setup/draw, builds controls, wires share/export, gallery
```

### 2.2 Target shape

Generalize the renderer into a **mode-driven engine** and introduce two new
seams: a **Generator** interface (so flow-field is one of several algorithms)
and a **capture** module (so any animation can be recorded).

```
params.js     — unchanged core; gains motion + size fields (see §3.1)
palettes.js   — unchanged (palette editor in Phase 3 writes custom palettes here-shape)
generators/
  index.js          — GENERATORS registry + getGenerator(id)
  flowField.js      — today's FlowField, refactored to the Generator interface
  voronoi.js        — Phase 3 second generator
engine.js     — Renderer: owns a Generator instance + a MotionMode; runs the
                animation loop; exposes seek(t)/frame controls for capture
motion.js     — the four MotionMode strategies (still/flow/replay/breathe/parallax)
capture/
  webm.js           — MediaRecorder-based WebM capture (Phase 1)
  gif.js            — gif.js-worker GIF capture (Phase 2, lazy-loaded)
  pngzip.js         — PNG-sequence ZIP (Phase 2, lazy-loaded)
  index.js          — capture orchestration + progress events
export.js     — resolution presets, custom size, off-screen render-to-size
favorites.js  — Phase 3 localStorage favorites
gallery.js    — unchanged (lazy thumbnails)
app.js        — wires the above into the DOM/controls
```

### 2.3 Generator interface

Every generator is a class/factory with this contract. `FlowField` is refactored
to implement it; nothing about its visual output changes.

```
interface Generator {
  id: string                 // stable key for params + URL
  label: string              // UI display name
  schema: ParamSchema        // its own sliders (merged into params.js shape)
  constructor(g, params)     // g = p5 instance or p5.Graphics
  reset()                    // seed RNG, clear canvas, init state
  step()                     // advance one tick, draw onto g
  get done(): boolean        // true when the still render is complete
  get period(): number       // steps in one seamless loop (for replay/breathe)
  runToEnd(maxSteps?)        // reset + step to completion (or cap)
}
```

A generator must be **deterministic** given `(seed, params, size)`: same inputs →
same pixels. This is enforced by seeding p5's `randomSeed`/`noiseSeed` in
`reset()` and using no wall-clock time inside `step()`.

### 2.4 Motion modes

Motion is layered *on top of* a generator; it controls how the engine drives
`step()` and how the canvas is composited between frames.

| Mode       | Behavior                                                                                 | Loop?      | Drives PNG |
|------------|------------------------------------------------------------------------------------------|------------|------------|
| `still`    | `runToEnd()`, then stop. Identical to today's output.                                     | n/a        | ✅ yes      |
| `flow`     | Step forever; each frame paint a faint background wash (`fadeAmount`) so trails dissolve and the field perpetually reshapes. | infinite   | no          |
| `replay`   | Step `0 → period`, capture-friendly: reset and replay. The piece paints itself, over and over. | seamless   | no          |
| `breathe`  | After full render, advance a 3rd noise dimension (`noise(x,y,z)`, z = time) and re-render the field each frame so existing lines sway. Loops when z completes a full noise period. | seamless   | no          |
| `parallax` | Render N depth layers (default 3) to separate buffers; offset each by a different factor of pointer position + slow time; composite. | continuous | no          |

**Determinism for capture:** `flow` and `parallax` are time/pointer-driven and
not seekable, so their capture records the live canvas in real time. `replay` and
`breathe` have a known integer `period`; capture renders exactly one period
frame-by-frame via `engine.seek(frameIndex)` for a perfectly seamless loop
regardless of machine speed.

### 2.5 Engine loop

`engine.js` replaces the inline `p.draw` logic in `app.js`:

- Holds `{ generator, mode, params, size }`.
- `p.draw()` delegates to `mode.tick(engine)`. For `still` it steps a fixed
  budget per frame then `noLoop()`s (today's 4-steps-per-frame behavior, kept).
- Exposes:
  - `setMode(modeId)` / `setParams(params)` / `setGenerator(id)` — each triggers
    an appropriate reset and `loop()`.
  - `seek(frameIndex)` — deterministic render of a specific frame (used by
    capture for seekable modes).
  - `renderToSize(w, h, mode, frameIndex?)` — render into an off-screen
    `p5.Graphics` of arbitrary size for export (still or one frame).
- Emits events (`render:done`, `capture:progress`) via a tiny event emitter or
  callback props.

---

## 3. Data model & URL

### 3.1 New params

Extend `params.js` (keeping the compact key scheme and clamping):

| Param        | Key  | Type / range                                  | Default | Notes |
|--------------|------|-----------------------------------------------|---------|-------|
| `generator`  | `g`  | enum id (`flow`, `voronoi`)                   | `flow`  | Phase 3 adds values |
| `motion`     | `m`  | enum (`still`,`flow`,`replay`,`breathe`,`parallax`) | `still` | |
| `fadeAmount` | `fa` | 1–40 int (flow-mode wash strength)            | 8       | only meaningful in `flow` |
| `breatheSpeed`| `bs`| 0.001–0.02 float (z-advance per frame)        | 0.004   | only meaningful in `breathe` |

Generator-specific sliders live in the generator's own `schema` and are merged
into the param space, namespaced by generator id to avoid key collisions when
more generators exist. The existing five flow-field params keep their current
keys for URL backward-compatibility.

**Backward compatibility:** an old URL with no `m`/`g` decodes to
`motion=still`, `generator=flow` → renders exactly as before.

Export sizing (`width`, `height`, chosen resolution preset) is **session/UI
state, not part of the artwork identity** — it is *not* encoded in the URL.
The URL always describes the composition; size is an output choice.

### 3.2 Resolution presets (`export.js`)

| Preset        | Size        | Aspect | Phase |
|---------------|-------------|--------|-------|
| Desktop 1080p | 1920×1080   | 16:9   | 1     |
| 4K            | 3840×2160   | 16:9   | 1     |
| Phone         | 1080×2340   | ~9:19.5| 1     |
| Square        | 2048×2048   | 1:1    | 1     |
| Ultrawide     | 3440×1440   | 21:9   | 2     |
| Tablet        | 2048×2732   | 3:4    | 2     |
| Custom        | user W×H    | any    | 1     |

Custom input: two number fields (W, H), clamped to `[256, 7680]`, with an
aspect-lock toggle. Validation rejects non-numeric / out-of-range with inline
messaging (consistent with existing clamp philosophy).

---

## 4. Export design

### 4.1 Still export (extends today's PNG)

"Export PNG" becomes "Export Image" with a size selector (presets + custom).
Implementation: `engine.renderToSize(w, h, 'still')` into an off-screen
`p5.Graphics`, then `toDataURL` / `saveCanvas`. A progress/“rendering…” state is
shown for large sizes (4K can take a few seconds). Filename:
`flowfield-<seed>-<w>x<h>.png`.

### 4.2 Animated export

A single "Export Animation" flow with: format (WebM / GIF / PNG-zip), size,
duration (for non-looping modes) or loop count (for looping modes), and fps
(default 30).

- **WebM (Phase 1):** `engine`'s canvas (or an off-screen sized render loop)
  → `canvas.captureStream(fps)` → `MediaRecorder` (`video/webm;codecs=vp9`,
  fallback `vp8`). For seekable modes, drive `seek()` per frame and capture via
  `track.requestFrame()`; for real-time modes, record wall-clock duration.
  No external library.
- **GIF (Phase 2):** lazy-load gif.js + its worker. Render frames via
  `seek()` (seekable modes) or sampled real-time frames, add each to the
  encoder, show progress, produce a Blob download. Warn on large size/long
  duration (GIF files balloon).
- **PNG-zip (Phase 2):** lazy-load a minimal zip writer (e.g. fflate). Render
  N frames to PNG via `seek()`, stream into a ZIP, download
  `flowfield-<seed>-frames.zip`. Power-user path for external tooling.

**Capacity guards:** animated capture at 4K is expensive. Default animated
capture resolution caps at 1080p; 4K animation is an explicit "slow" opt-in with
a warning. Still PNG export supports the full size range. A hard frame-count
limit (e.g. 900 frames) prevents runaway captures.

### 4.3 MP4 note

MP4 is intentionally excluded — browsers don't natively encode MP4 via
`MediaRecorder`, and a WASM transcoder (ffmpeg.wasm) is a large dependency out of
proportion to the value. WebM covers modern playback; GIF covers universal
embedding.

---

## 5. UI / UX

### 5.1 Controls panel additions

- **Generator** dropdown (Phase 1 shows only "Flow Field"; Phase 3 adds
  "Voronoi"). Switching swaps the generator-specific sliders.
- **Motion** dropdown (Still / Flow / Replay / Breathe / Parallax). Mode-specific
  sliders (`fadeAmount`, `breatheSpeed`) appear only when relevant.
- The five existing flow sliders and palette/seed rows are unchanged.

### 5.2 Export panel

A small panel (or modal) triggered by "Export": format, size (presets + custom),
duration/loops, fps, an estimated-size hint, and a progress bar during capture.
"Export Image" (still PNG) stays as a one-click default for the common case.

### 5.3 Ambient / fullscreen mode (Phase 1)

A "Fullscreen" toggle (and `f` key) enters the Fullscreen API, hides all UI,
and fills the screen with the live animated canvas at the viewport's aspect
ratio — an instant "living wallpaper" preview. `Esc` exits. This is nearly free
given the engine and showcases motion; included in Phase 1.

### 5.4 Accessibility & motion safety

- Honor `prefers-reduced-motion`: default to `still` mode and require explicit
  opt-in to animate when the user's OS requests reduced motion.
- All new controls get labels/`aria-label`s consistent with existing controls.
- Canvas `describe()` text updates to mention the active motion mode.

---

## 6. Phase 3 — Expansion (concrete scope)

In scope (defined here, built in Phase 3):

- **Favorites** (`favorites.js`): star the current composition; store an array
  of param-hashes in `localStorage`; a "Favorites" strip mirrors the gallery UI
  and loads on click. Capacity-bounded (e.g. 50).
- **Surprise me:** a button that randomizes seed + all generator sliders within
  range (seeded by `Math.random`), then renders. Distinct from the existing
  per-seed "Randomize".
- **Palette editor:** edit the active palette's bg + colors with color inputs;
  "extract from image" reads an uploaded image, samples dominant colors
  (simple k-means or quantization on a downscaled bitmap) into a new palette.
  Custom palettes persist in `localStorage` and are selectable in the palette
  dropdown.
- **Second generator — Voronoi** (`generators/voronoi.js`): a deterministic
  Voronoi-shard generator implementing the Generator interface, proving the
  pluggable architecture end-to-end (its sliders, presets, and URL keys).

Explicitly out of scope (named to avoid ambiguity; revisit later if desired):
audio-reactive motion, reaction-diffusion / attractor generators, cloud/
community sharing, print-shop metadata export.

---

## 7. Testing

Existing tests are pure-module (params/palettes/presets) and must keep passing.
New pure logic is tested the same way (Node `--test`, no DOM/p5):

- **params:** new fields round-trip through encode/decode; old URLs (no `m`/`g`)
  decode to `still`/`flow`; clamping of `fadeAmount`/`breatheSpeed`; size
  validation/clamping in `export.js` (pure helper).
- **generators registry:** every generator has a unique id, label, schema, and
  valid default params within range; `getGenerator` wraps/falls back safely.
- **motion registry:** every mode id resolves; `still` is the default; looping
  modes report a positive integer `period`.
- **favorites (Phase 3):** add/remove/dedupe/cap logic is a pure module over an
  injected storage object.
- **palette extraction (Phase 3):** the color-quantization function is pure
  (pixels in → palette out) and unit-tested on fixed pixel arrays.

Rendering/visual behavior (engine loop, capture, DOM wiring) is verified
manually in-browser per phase (`npm run dev`), since canvas output isn't unit-
testable without a headless GPU harness. Each phase ends with a manual
verification checklist in its plan.

---

## 8. Risks & mitigations

- **Refactor risk to the deterministic still path.** Mitigation: `still` mode
  delegates to the unchanged `FlowField` math; add a test/visual check that a
  known `(seed, params)` still renders identically before/after the refactor.
- **Capture performance at high res.** Mitigation: resolution caps for animation,
  frame-count limit, progress UI, off-main-thread encoding for GIF (worker).
- **Bundle weight from gif.js / zip.** Mitigation: lazy-load only on first use,
  isolated to Phase 2.
- **Browser support for MediaRecorder/captureStream.** Mitigation: feature-
  detect; hide WebM export and show a hint if unsupported; PNG-zip is the
  universal fallback.

---

## 9. Delivery phases (summary)

- **Phase 1 — Motion & WebM:** engine + Generator refactor (flow only) + 4 motion
  modes + Motion UI + WebM capture + resolution presets (1080p/4K/phone/square) +
  custom size + ambient fullscreen + reduced-motion handling.
- **Phase 2 — Export everywhere:** GIF (gif.js worker) + PNG-sequence ZIP +
  ultrawide & tablet presets + lazy-load plumbing + capacity guards.
- **Phase 3 — Expansion:** favorites + surprise-me + palette editor (incl. image
  extraction) + Voronoi generator.

Each phase is independently shippable and gets its own implementation plan.
