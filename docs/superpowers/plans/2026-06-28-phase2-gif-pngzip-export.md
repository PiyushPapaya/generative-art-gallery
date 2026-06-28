# Phase 2: GIF + PNG-Sequence Export — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add animated GIF export and PNG-sequence ZIP export to the existing export panel, plus ultrawide & tablet size presets, with capacity guards so captures never run away.

**Architecture:** Reuse the Phase 1 engine's deterministic `seek()` / `motion.renderFrame()` frame rendering. A new pure `capture/plan.js` decides how many frames to capture and at what dimensions (the capacity guards — unit-tested). Two new capture modules — `capture/gif.js` (uses `gifenc`) and `capture/pngzip.js` (uses `fflate`) — lazy-load their encoder from a CDN only on first use and consume the frame plan. The export panel gains "GIF" and "PNG sequence (ZIP)" format options wired to these modules.

**Tech Stack:** Vanilla ES modules, p5.js (instance mode), `gifenc` + `fflate` lazy-imported from jsDelivr ESM CDN, Node `--test` for pure-module tests.

---

## Background for the implementer

From Phase 1 (already built and on this branch):

- `src/engine.js` `Renderer`: `state.engine` exposes `.loopLength()` (frames in one seamless loop; `0` if non-looping), `.motion.seekable` (bool), `.motion.renderFrame(tmpObj, i)` (renders frame `i` of a seekable mode into `tmpObj.field`), `.params`, and `.renderToSize(w, h)`.
- `src/capture/webm.js`: `recordWebM(canvas, opts)`, `webmSupported()`, `downloadBlob(blob, filename)`.
- `src/export.js`: `SIZE_PRESETS` (`{id,label,w,h}[]`), `clampSize(w,h)`, `MIN_DIM`, `MAX_DIM`.
- `src/app.js`: `buildExportPanel()`, `resolveExportSize()` (→ `{w,h}`), `wireExportPanel()`, `runWebMExport(w,h,progress)`. The format `<select id="export-format">` currently has `png` and `webm`. The run handler branches on format.
- `src/generators/index.js`: `getGenerator(id).ctor` constructs a generator over a `p5.Graphics`.
- A generator instance has `.elt` only on the `p5.Graphics` it draws to; you build one via `state.p.createGraphics(w,h)` whose `.elt` is the `HTMLCanvasElement`.

The deterministic seekable render pattern (copy from `runWebMExport`):
```js
const g = state.p.createGraphics(w, h);
const { getGenerator } = await import('../generators/index.js');
const Gen = getGenerator(state.params.generator).ctor;
const field = new Gen(g, state.params);
const tmp = { field, params: state.params, frame: 0 };
// for each frame i: state.engine.motion.renderFrame(tmp, i); then read g.elt pixels
g.remove();
```

---

## File Structure

- `src/export.js` — *modify*: add `ultrawide` and `tablet` to `SIZE_PRESETS`.
- `src/capture/plan.js` — *create*: pure capacity-guard helpers (`planFrames`, `clampCaptureDim`, limit constants).
- `src/capture/gif.js` — *create*: `gifSupported()`, `exportGif(...)` using lazy `gifenc`.
- `src/capture/pngzip.js` — *create*: `exportPngZip(...)` using lazy `fflate`.
- `src/app.js` — *modify*: add format options + branch the run handler to the new modules.
- `index.html` — *modify*: add the two `<option>`s to `#export-format`.
- `test/export.test.js` — *modify*: assert the two new presets exist.
- `test/plan.test.js` — *create*: capacity-guard unit tests.

---

## Task 1: Ultrawide & tablet size presets

**Files:**
- Modify: `src/export.js`
- Test: `test/export.test.js`

- [ ] **Step 1: Add failing test**

Append to `test/export.test.js`:

```js
test('phase-2 presets add ultrawide and tablet', () => {
  const byId = Object.fromEntries(SIZE_PRESETS.map((s) => [s.id, s]));
  assert.deepEqual([byId.ultrawide.w, byId.ultrawide.h], [3440, 1440]);
  assert.deepEqual([byId.tablet.w, byId.tablet.h], [2048, 2732]);
});
```

- [ ] **Step 2: Run test, verify it fails**

Run: `node --test test/export.test.js`
Expected: FAIL — `Cannot read properties of undefined (reading 'w')`.

- [ ] **Step 3: Add the presets**

In `src/export.js`, replace the trailing comment line in `SIZE_PRESETS` with the two entries:

```js
  { id: 'square',      label: 'Square',        w: 2048, h: 2048 },
  { id: 'ultrawide',   label: 'Ultrawide',     w: 3440, h: 1440 },
  { id: 'tablet',      label: 'Tablet',        w: 2048, h: 2732 },
];
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test test/export.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/export.js test/export.test.js
git commit -m "feat: ultrawide and tablet export presets"
```

---

## Task 2: Capture plan (capacity guards)

**Files:**
- Create: `src/capture/plan.js`
- Test: `test/plan.test.js`

The capacity guards decide, deterministically and without a browser, how many frames to capture and at what size — preventing runaway GIFs/ZIPs.

- [ ] **Step 1: Write failing tests**

Create `test/plan.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFrames, clampCaptureDim, MAX_GIF_FRAMES, MAX_GIF_DIM, MAX_ZIP_FRAMES } from '../src/capture/plan.js';

test('seekable loop shorter than the cap captures every frame', () => {
  const plan = planFrames({ seekable: true, loopFrames: 40, maxFrames: 60 });
  assert.deepEqual(plan.indices, Array.from({ length: 40 }, (_, i) => i));
});

test('seekable loop longer than the cap is evenly sampled down', () => {
  const plan = planFrames({ seekable: true, loopFrames: 280, maxFrames: 60 });
  assert.ok(plan.indices.length <= 60);
  assert.equal(plan.indices[0], 0);
  // strictly increasing, within range
  for (let i = 1; i < plan.indices.length; i++) {
    assert.ok(plan.indices[i] > plan.indices[i - 1]);
    assert.ok(plan.indices[i] < 280);
  }
});

test('non-seekable uses duration*fps capped at maxFrames', () => {
  const plan = planFrames({ seekable: false, durationMs: 5000, fps: 30, maxFrames: 60 });
  assert.equal(plan.indices.length, 60); // 150 requested -> capped to 60
  assert.equal(plan.realtime, true);
});

test('clampCaptureDim scales the longest side down to the cap, preserving aspect', () => {
  assert.deepEqual(clampCaptureDim(3840, 2160, 720), { w: 720, h: 405 });
  assert.deepEqual(clampCaptureDim(400, 600, 720), { w: 400, h: 600 }); // already small
});

test('limit constants are sane', () => {
  assert.ok(MAX_GIF_FRAMES > 0 && MAX_GIF_DIM > 0 && MAX_ZIP_FRAMES > 0);
});
```

- [ ] **Step 2: Run tests, verify they fail**

Run: `node --test test/plan.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement plan.js**

```js
// src/capture/plan.js
// Pure capacity guards for animated capture. No DOM, no p5 — unit-tested.

export const MAX_GIF_FRAMES = 60;   // GIFs balloon fast; keep them short
export const MAX_GIF_DIM = 720;     // longest side for GIF frames
export const MAX_ZIP_FRAMES = 120;  // PNG sequences are heavier but power-user

// Decide which frame indices to capture.
// seekable loops: sample evenly across [0, loopFrames) up to maxFrames.
// non-seekable: realtime capture of round(durationMs/1000*fps) frames, capped.
// Returns { indices: number[], realtime: boolean }.
export function planFrames({ seekable, loopFrames = 0, durationMs = 4000, fps = 30, maxFrames }) {
  if (seekable && loopFrames > 0) {
    if (loopFrames <= maxFrames) {
      return { indices: Array.from({ length: loopFrames }, (_, i) => i), realtime: false };
    }
    const step = loopFrames / maxFrames;
    const indices = [];
    for (let i = 0; i < maxFrames; i++) indices.push(Math.floor(i * step));
    return { indices, realtime: false };
  }
  const requested = Math.round((durationMs / 1000) * fps);
  const count = Math.max(1, Math.min(requested, maxFrames));
  return { indices: Array.from({ length: count }, (_, i) => i), realtime: true };
}

// Scale (w,h) so the longest side is <= maxDim, preserving aspect. Never upscales.
export function clampCaptureDim(w, h, maxDim) {
  const longest = Math.max(w, h);
  if (longest <= maxDim) return { w, h };
  const scale = maxDim / longest;
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test test/plan.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/capture/plan.js test/plan.test.js
git commit -m "feat: capture frame-plan capacity guards"
```

---

## Task 3: GIF export module

**Files:**
- Create: `src/capture/gif.js`
- Modify: `src/app.js` (temporary GIF branch; full wiring in Task 5)

Manual-verify task. Uses `gifenc` lazy-imported from jsDelivr ESM.

- [ ] **Step 1: Implement gif.js**

```js
// src/capture/gif.js
// Animated GIF export using gifenc (lazy-loaded ESM from CDN so it costs
// nothing until first use). Frames come from a renderFrame callback that
// draws frame i into a canvas we then read pixels from.
import { MAX_GIF_FRAMES, MAX_GIF_DIM, planFrames, clampCaptureDim } from './plan.js';

const GIFENC_URL = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm';

export function gifSupported() {
  return typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined';
}

// opts:
//   p            - p5 instance (for createGraphics)
//   params       - current artwork params
//   generatorId  - params.generator
//   seekable     - bool
//   loopFrames   - engine.loopLength()
//   renderFrame(field, tmp, i) - draws frame i into the offscreen field
//   width, height - requested size (capped to MAX_GIF_DIM)
//   fps          - frames per second (delay = 1000/fps)
//   onProgress(0..1)
// Returns a Blob (image/gif).
export async function exportGif(opts) {
  const { GIFEncoder, quantize, applyPalette } = await import(/* @vite-ignore */ GIFENC_URL);
  const { p, params, generatorId, seekable, loopFrames, renderFrame, fps = 20, onProgress } = opts;

  const { w, h } = clampCaptureDim(opts.width, opts.height, MAX_GIF_DIM);
  const plan = planFrames({ seekable, loopFrames, durationMs: 4000, fps, maxFrames: MAX_GIF_FRAMES });

  const { getGenerator } = await import('../generators/index.js');
  const Gen = getGenerator(generatorId).ctor;
  const g = p.createGraphics(w, h);
  const field = new Gen(g, params);
  const tmp = { field, params, frame: 0 };
  const ctx = g.elt.getContext('2d');

  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);

  for (let n = 0; n < plan.indices.length; n++) {
    renderFrame(field, tmp, plan.indices[n]);
    const { data } = ctx.getImageData(0, 0, w, h);
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    gif.writeFrame(index, w, h, { palette, delay });
    onProgress?.((n + 1) / plan.indices.length);
    // yield so the UI can paint progress
    await new Promise((r) => setTimeout(r, 0));
  }
  gif.finish();
  g.remove();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
```

- [ ] **Step 2: Add a temporary GIF trigger in app.js**

Add the `gif` option to `#export-format` in `index.html` (full option set finalized in Task 5):

```html
          <option value="gif">Animated GIF</option>
```

In `src/app.js`, extend the run handler's branch (in `wireExportPanel`'s click listener) to handle `gif`:

```js
    } else if (format === 'gif') {
      await runGifExport(w, h, progress);
    } else {
```

And add the runner:

```js
import { exportGif } from './capture/gif.js';
import { downloadBlob } from './capture/webm.js';

async function runGifExport(w, h, progress) {
  progress.textContent = 'Encoding GIF…';
  const loopFrames = state.engine.loopLength();
  const seekable = state.engine.motion.seekable && loopFrames > 0;
  if (!seekable) state.p.noLoop();
  const blob = await exportGif({
    p: state.p, params: state.params, generatorId: state.params.generator,
    seekable, loopFrames,
    renderFrame: (field, tmp, i) => {
      if (seekable) state.engine.motion.renderFrame(tmp, i);
      else { field.fade?.(state.params.fadeAmount); field.step(); }
    },
    width: w, height: h, fps: 20,
    onProgress: (x) => { progress.textContent = `Encoding GIF ${Math.round(x * 100)}%`; },
  });
  if (!seekable) state.p.loop();
  downloadBlob(blob, `flowfield-${state.params.seed}.gif`);
}
```

Note: `downloadBlob` is already exported from `capture/webm.js`; import it once (if app.js already imports it, don't duplicate).

- [ ] **Step 3: Manual verification**

Run: `npm run dev`, open the URL.
Verify:
- In **Replay** or **Breathing**, choose Format → Animated GIF, Render & download → a `.gif` downloads and loops seamlessly when opened.
- In **Flowing**, GIF captures live motion (≤60 frames).
- Progress text counts up; first use pauses briefly to fetch gifenc, then works (and is cached on subsequent uses).
- No console errors. GIF longest side is ≤720px even if 4K is selected.

- [ ] **Step 4: Commit**

```bash
git add src/capture/gif.js src/app.js index.html
git commit -m "feat: animated GIF export via lazy-loaded gifenc"
```

---

## Task 4: PNG-sequence ZIP export module

**Files:**
- Create: `src/capture/pngzip.js`
- Modify: `src/app.js` (temporary branch; finalized in Task 5)

Manual-verify task. Uses `fflate` lazy-imported from jsDelivr ESM.

- [ ] **Step 1: Implement pngzip.js**

```js
// src/capture/pngzip.js
// Export an animation as a ZIP of numbered PNG frames using fflate
// (lazy-loaded ESM from CDN). For external tooling / power users.
import { MAX_ZIP_FRAMES, planFrames } from './plan.js';

const FFLATE_URL = 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/+esm';

// Read a canvas as PNG bytes (Uint8Array).
function canvasToPngBytes(canvasEl) {
  return new Promise((resolve) => {
    canvasEl.toBlob((blob) => {
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
    }, 'image/png');
  });
}

// opts: same shape as exportGif minus fps; uses full requested width/height.
// Returns a Blob (application/zip).
export async function exportPngZip(opts) {
  const fflate = await import(/* @vite-ignore */ FFLATE_URL);
  const { p, params, generatorId, seekable, loopFrames, renderFrame, width, height, onProgress } = opts;

  const plan = planFrames({ seekable, loopFrames, durationMs: 4000, fps: 30, maxFrames: MAX_ZIP_FRAMES });

  const { getGenerator } = await import('../generators/index.js');
  const Gen = getGenerator(generatorId).ctor;
  const g = p.createGraphics(width, height);
  const field = new Gen(g, params);
  const tmp = { field, params, frame: 0 };

  const files = {};
  for (let n = 0; n < plan.indices.length; n++) {
    renderFrame(field, tmp, plan.indices[n]);
    const name = `frame-${String(n).padStart(4, '0')}.png`;
    files[name] = await canvasToPngBytes(g.elt);
    onProgress?.((n + 1) / plan.indices.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  g.remove();

  const zipped = await new Promise((resolve, reject) => {
    fflate.zip(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
  return new Blob([zipped], { type: 'application/zip' });
}
```

(PNGs are already compressed, so `level: 0` keeps zipping fast.)

- [ ] **Step 2: Add a temporary PNG-zip trigger in app.js**

Add the option to `#export-format` in `index.html`:

```html
          <option value="pngzip">PNG sequence (ZIP)</option>
```

Extend the run handler branch in `wireExportPanel`:

```js
    } else if (format === 'pngzip') {
      await runPngZipExport(w, h, progress);
    } else {
```

Add the runner:

```js
import { exportPngZip } from './capture/pngzip.js';

async function runPngZipExport(w, h, progress) {
  progress.textContent = 'Rendering frames…';
  const loopFrames = state.engine.loopLength();
  const seekable = state.engine.motion.seekable && loopFrames > 0;
  if (!seekable) state.p.noLoop();
  const blob = await exportPngZip({
    p: state.p, params: state.params, generatorId: state.params.generator,
    seekable, loopFrames,
    renderFrame: (field, tmp, i) => {
      if (seekable) state.engine.motion.renderFrame(tmp, i);
      else { field.fade?.(state.params.fadeAmount); field.step(); }
    },
    width: w, height: h,
    onProgress: (x) => { progress.textContent = `Rendering frames ${Math.round(x * 100)}%`; },
  });
  if (!seekable) state.p.loop();
  downloadBlob(blob, `flowfield-${state.params.seed}-frames.zip`);
}
```

- [ ] **Step 3: Manual verification**

Run: `npm run dev`.
Verify:
- In **Replay**/**Breathing**, Format → PNG sequence (ZIP) downloads `flowfield-<seed>-frames.zip` containing numbered `frame-0000.png …` at the chosen size.
- Frame count capped at 120; unzips to valid PNGs.
- Progress text updates; no console errors.

- [ ] **Step 4: Commit**

```bash
git add src/capture/pngzip.js src/app.js index.html
git commit -m "feat: PNG-sequence ZIP export via lazy-loaded fflate"
```

---

## Task 5: Finalize export-format options & guard unsupported

**Files:**
- Modify: `src/app.js`, `index.html`

Tidies the format dropdown (ensure the four options are present and ordered) and disables formats the browser can't do. Manual-verify.

- [ ] **Step 1: Confirm the format options in index.html**

`#export-format` should contain exactly these four options in this order:

```html
        <select id="export-format">
          <option value="png">Image (PNG)</option>
          <option value="webm">Animation (WebM)</option>
          <option value="gif">Animated GIF</option>
          <option value="pngzip">PNG sequence (ZIP)</option>
        </select>
```

Remove any duplicate `<option>` lines that Tasks 3–4 may have appended out of order, leaving exactly the block above.

- [ ] **Step 2: Disable WebM option when unsupported**

In `buildExportPanel()` (app.js), after the size options are built, add a feature check so users aren't offered a format that will fail:

```js
  import('./capture/webm.js').then(({ webmSupported }) => {
    if (!webmSupported()) {
      const opt = document.querySelector('#export-format option[value="webm"]');
      if (opt) { opt.disabled = true; opt.textContent = 'Animation (WebM — unsupported)'; }
    }
  });
```

- [ ] **Step 3: Manual verification**

Run: `npm run dev`.
Verify:
- Format dropdown shows exactly: Image (PNG), Animation (WebM), Animated GIF, PNG sequence (ZIP) — no duplicates.
- Each format produces the right download in Replay mode.
- In a browser without MediaRecorder, the WebM option is disabled with the "unsupported" label; GIF and PNG-zip still work.

- [ ] **Step 4: Commit**

```bash
git add src/app.js index.html
git commit -m "feat: finalize export formats and guard unsupported WebM"
```

---

## Self-Review (completed)

**Spec coverage (Phase 2):** GIF via lazy-loaded encoder (Task 3) ✓; PNG-sequence ZIP (Task 4) ✓; ultrawide + tablet presets (Task 1) ✓; lazy-load plumbing — dynamic `import()` of gifenc/fflate only on first use (Tasks 3,4) ✓; capacity guards — frame caps + GIF dimension cap (Task 2, applied in Tasks 3,4) ✓; unsupported-format guard (Task 5) ✓. Spec §4.2 and §9 Phase 2 all mapped.

**Placeholder scan:** none — every code step is complete. (The `/* @vite-ignore */` comments are harmless in a no-build setup and prevent tooling from trying to pre-bundle the CDN URL.)

**Type consistency:** `planFrames({ seekable, loopFrames, durationMs, fps, maxFrames }) → { indices, realtime }` and `clampCaptureDim(w,h,maxDim) → {w,h}` defined in Task 2 and consumed identically in Tasks 3 & 4. `exportGif(opts) → Blob` and `exportPngZip(opts) → Blob` share the same `opts` shape (`p, params, generatorId, seekable, loopFrames, renderFrame, width, height, onProgress`) and both are driven by the same `renderFrame(field, tmp, i)` callback signature used in app.js. `downloadBlob` reused from `capture/webm.js` (imported once). Format ids `png|webm|gif|pngzip` match between `index.html` options and the app.js run-handler branches.

**Known tradeoffs (documented, not gaps):** GIF is capped to 60 frames and 720px longest side (GIF files balloon otherwise); PNG-zip capped to 120 frames. Encoders load from a CDN on first use (consistent with p5's CDN load) — offline use of GIF/ZIP export will fail gracefully with a console error, while PNG/WebM (no CDN dep) keep working. gifenc encoding runs on the main thread with per-frame yields; acceptable at these frame caps.
```
