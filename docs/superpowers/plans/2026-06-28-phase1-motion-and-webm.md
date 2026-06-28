# Phase 1: Motion & WebM Export — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the flow-field artwork come alive with four selectable motion modes, exportable as WebM video and multi-resolution stills, plus an ambient fullscreen mode.

**Architecture:** Generalize the renderer into a mode-driven engine. `FlowField` becomes one implementation of a `Generator` interface; a `motion.js` registry supplies four `MotionMode` strategies that drive how the engine steps and composites; `engine.js` owns a generator + mode and exposes render/seek/render-to-size; `export.js` and `capture/webm.js` handle sizing and recording. The deterministic `seed+params→image` contract is preserved by keeping `still` mode delegating to unchanged `FlowField` math.

**Tech Stack:** Vanilla ES modules, p5.js 1.9 (instance mode), `MediaRecorder` + `canvas.captureStream` (no new libraries), Node `--test` for pure-module tests.

---

## File Structure

- `src/params.js` — *modify*: add `generator`, `motion`, `fadeAmount`, `breatheSpeed` to the param space; keep existing keys.
- `src/generators/flowField.js` — *create*: today's `FlowField`, moved + extended with `bgColor`, `period`, optional noise-`z`.
- `src/generators/index.js` — *create*: `GENERATORS` registry + `getGenerator(id)`.
- `src/sketch.js` — *modify*: re-export from `generators/flowField.js` for back-compat, or delete after callers updated.
- `src/motion.js` — *create*: `MOTION_MODES` registry of the four strategies + `still`.
- `src/engine.js` — *create*: `Renderer` class (generator + mode + loop + seek + renderToSize).
- `src/export.js` — *create*: resolution presets + custom-size validation (pure helpers).
- `src/capture/webm.js` — *create*: WebM recording via MediaRecorder.
- `src/app.js` — *modify*: build motion/generator dropdowns, conditional mode sliders, export panel, fullscreen toggle, reduced-motion default; delegate draw loop to the engine.
- `test/params.test.js` — *modify*: cover new params + back-compat.
- `test/generators.test.js` — *create*: registry invariants.
- `test/motion.test.js` — *create*: registry invariants.
- `test/export.test.js` — *create*: size preset + custom-size validation.

---

## Task 1: Extend the param model

**Files:**
- Modify: `src/params.js`
- Test: `test/params.test.js`

- [ ] **Step 1: Write failing tests**

Add to `test/params.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeParams, decodeParams, defaultParams } from '../src/params.js';

test('new motion/generator params round-trip through encode/decode', () => {
  const p = { ...defaultParams(), motion: 'breathe', generator: 'flow', fadeAmount: 20, breatheSpeed: 0.01 };
  const out = decodeParams(encodeParams(p));
  assert.equal(out.motion, 'breathe');
  assert.equal(out.generator, 'flow');
  assert.equal(out.fadeAmount, 20);
  assert.equal(out.breatheSpeed, 0.01);
});

test('old URL without m/g decodes to still/flow defaults', () => {
  // an encoded hash that predates motion params (only the original keys)
  const legacy = '#s=42&pc=2000&ns=0.006&ss=2&to=12&pal=0';
  const out = decodeParams(legacy);
  assert.equal(out.motion, 'still');
  assert.equal(out.generator, 'flow');
});

test('motion clamps unknown values to still', () => {
  const out = decodeParams('#s=42&m=nonsense');
  assert.equal(out.motion, 'still');
});
```

- [ ] **Step 2: Run tests, verify they fail**

Run: `node --test test/params.test.js`
Expected: FAIL — `out.motion` is `undefined`.

- [ ] **Step 3: Implement param additions**

In `src/params.js`, add enum specs and extend the schema handling. Add after `PARAM_SCHEMA`:

```js
export const MOTION_IDS = ['still', 'flow', 'replay', 'breathe', 'parallax'];
export const GENERATOR_IDS = ['flow']; // Phase 3 adds 'voronoi'

// Enum + numeric params that are NOT part of the five core sliders.
export const ENUM_SCHEMA = {
  generator: { key: 'g', values: GENERATOR_IDS, default: 'flow' },
  motion:    { key: 'm', values: MOTION_IDS,    default: 'still' },
};

export const MOTION_SCHEMA = {
  fadeAmount:   { key: 'fa', min: 1,     max: 40,   default: 8,     int: true  },
  breatheSpeed: { key: 'bs', min: 0.001, max: 0.02, default: 0.004, int: false },
};
```

Update `defaultParams`:

```js
export function defaultParams() {
  const p = { seed: SEED.default };
  for (const name in PARAM_SCHEMA) p[name] = PARAM_SCHEMA[name].default;
  for (const name in MOTION_SCHEMA) p[name] = MOTION_SCHEMA[name].default;
  for (const name in ENUM_SCHEMA) p[name] = ENUM_SCHEMA[name].default;
  return p;
}
```

Add an enum clamp helper and extend `clampParams`:

```js
function clampEnum(value, spec) {
  return spec.values.includes(value) ? value : spec.default;
}

export function clampParams(p) {
  const out = { seed: clampOne(p.seed, SEED) };
  for (const name in PARAM_SCHEMA) out[name] = clampOne(p[name], PARAM_SCHEMA[name]);
  for (const name in MOTION_SCHEMA) out[name] = clampOne(p[name], MOTION_SCHEMA[name]);
  for (const name in ENUM_SCHEMA) out[name] = clampEnum(p[name], ENUM_SCHEMA[name]);
  return out;
}
```

Extend `encodeParams`:

```js
export function encodeParams(p) {
  const c = clampParams(p);
  const parts = [`${SEED.key}=${c.seed}`];
  for (const name in PARAM_SCHEMA) parts.push(`${PARAM_SCHEMA[name].key}=${c[name]}`);
  for (const name in MOTION_SCHEMA) parts.push(`${MOTION_SCHEMA[name].key}=${c[name]}`);
  for (const name in ENUM_SCHEMA) parts.push(`${ENUM_SCHEMA[name].key}=${c[name]}`);
  return '#' + parts.join('&');
}
```

Extend `decodeParams` (the `merged` build) to read the new keys:

```js
export function decodeParams(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const map = {};
  for (const pair of raw.split('&')) {
    const [k, v] = pair.split('=');
    if (k) map[k] = v;
  }
  const merged = { seed: map[SEED.key] };
  for (const name in PARAM_SCHEMA) merged[name] = map[PARAM_SCHEMA[name].key];
  for (const name in MOTION_SCHEMA) merged[name] = map[MOTION_SCHEMA[name].key];
  for (const name in ENUM_SCHEMA) merged[name] = map[ENUM_SCHEMA[name].key];
  return clampParams(merged);
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test test/params.test.js`
Expected: PASS (all params tests, including the existing ones).

- [ ] **Step 5: Commit**

```bash
git add src/params.js test/params.test.js
git commit -m "feat: add motion and generator params with URL back-compat"
```

---

## Task 2: Generator interface + flow-field generator + registry

**Files:**
- Create: `src/generators/flowField.js`
- Create: `src/generators/index.js`
- Modify: `src/sketch.js` (re-export shim)
- Test: `test/generators.test.js`

- [ ] **Step 1: Write failing registry test**

Create `test/generators.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERATORS, getGenerator } from '../src/generators/index.js';

test('every generator has a unique id and label', () => {
  const ids = new Set();
  for (const gen of GENERATORS) {
    assert.equal(typeof gen.id, 'string');
    assert.equal(typeof gen.label, 'string');
    assert.ok(!ids.has(gen.id), `duplicate id ${gen.id}`);
    ids.add(gen.id);
  }
});

test('getGenerator returns flow by default and falls back for unknown ids', () => {
  assert.equal(getGenerator('flow').id, 'flow');
  assert.equal(getGenerator('nope').id, 'flow');
});
```

- [ ] **Step 2: Run test, verify it fails**

Run: `node --test test/generators.test.js`
Expected: FAIL — module `src/generators/index.js` not found.

- [ ] **Step 3: Move FlowField into generators/flowField.js and extend it**

Create `src/generators/flowField.js` (copy of current `src/sketch.js` with additions — full content):

```js
// src/generators/flowField.js
import { getPalette } from '../palettes.js';

// Fixed step budget so a finished render is reproducible from (seed, params).
export const MAX_STEPS = 280;

export class FlowField {
  static id = 'flow';
  static label = 'Flow Field';

  constructor(g, params) {
    this.g = g;
    this.z = 0; // noise time axis, used by breathe mode
    this.setParams(params);
  }

  setParams(params) {
    this.params = params;
    this.reset();
  }

  // Background color of the current palette — engines composite against this.
  get bgColor() {
    return getPalette(this.params.paletteId).bg;
  }

  // One seamless loop length, used by replay/breathe motion modes.
  get period() {
    return MAX_STEPS;
  }

  reset() {
    const g = this.g;
    g.randomSeed(this.params.seed);
    g.noiseSeed(this.params.seed);
    const pal = getPalette(this.params.paletteId);
    this.colors = pal.colors;
    g.push();
    g.background(pal.bg);
    g.pop();
    this.particles = [];
    for (let i = 0; i < this.params.particleCount; i++) {
      this.particles.push({
        x: g.random(g.width),
        y: g.random(g.height),
        c: this.colors[Math.floor(g.random(this.colors.length))],
      });
    }
    this.steps = 0;
  }

  get done() {
    return this.steps >= MAX_STEPS;
  }

  step() {
    const g = this.g;
    const { noiseScale, stepSize, trailOpacity } = this.params;
    g.push();
    g.strokeWeight(1);
    for (const pt of this.particles) {
      // this.z is 0 for still/flow/replay; breathe advances it to sway lines.
      const angle = g.noise(pt.x * noiseScale, pt.y * noiseScale, this.z) * Math.PI * 4;
      const nx = pt.x + Math.cos(angle) * stepSize;
      const ny = pt.y + Math.sin(angle) * stepSize;
      const col = g.color(pt.c);
      col.setAlpha(trailOpacity);
      g.stroke(col);
      g.line(pt.x, pt.y, nx, ny);
      pt.x = nx;
      pt.y = ny;
      if (pt.x < 0 || pt.x > g.width || pt.y < 0 || pt.y > g.height) {
        pt.x = g.random(g.width); // still seeded -> deterministic
        pt.y = g.random(g.height);
      }
    }
    g.pop();
    this.steps++;
  }

  // Paint a translucent wash of the background so old trails fade (flow mode).
  fade(amount) {
    const g = this.g;
    const c = g.color(this.bgColor);
    c.setAlpha(amount);
    g.push();
    g.noStroke();
    g.fill(c);
    g.rect(0, 0, g.width, g.height);
    g.pop();
  }

  // maxSteps lets cheap previews (e.g. gallery thumbnails) stop early.
  runToEnd(maxSteps = MAX_STEPS) {
    this.reset();
    const limit = Math.min(maxSteps, MAX_STEPS);
    while (this.steps < limit) this.step();
  }
}
```

Create `src/generators/index.js`:

```js
// src/generators/index.js
import { FlowField } from './flowField.js';

// Each entry exposes id/label/ctor implementing the Generator interface.
export const GENERATORS = [
  { id: FlowField.id, label: FlowField.label, ctor: FlowField },
];

export function getGenerator(id) {
  return GENERATORS.find((gen) => gen.id === id) || GENERATORS[0];
}
```

Replace `src/sketch.js` contents with a back-compat shim so existing imports keep working:

```js
// src/sketch.js
// Back-compat shim — FlowField moved to generators/flowField.js.
export { FlowField, MAX_STEPS } from './generators/flowField.js';
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test`
Expected: PASS — generators tests pass; existing presets/params tests (which import from `sketch.js` indirectly) still pass.

- [ ] **Step 5: Commit**

```bash
git add src/generators/ src/sketch.js test/generators.test.js
git commit -m "refactor: extract Generator interface and flow-field generator"
```

---

## Task 3: Motion mode registry

**Files:**
- Create: `src/motion.js`
- Test: `test/motion.test.js`

- [ ] **Step 1: Write failing test**

Create `test/motion.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_MODES, getMotion } from '../src/motion.js';

test('every motion mode has id, label, and a tick function', () => {
  const ids = new Set();
  for (const m of MOTION_MODES) {
    assert.equal(typeof m.id, 'string');
    assert.equal(typeof m.label, 'string');
    assert.equal(typeof m.tick, 'function');
    assert.ok(!ids.has(m.id), `duplicate ${m.id}`);
    ids.add(m.id);
  }
});

test('still is the default fallback', () => {
  assert.equal(getMotion('nope').id, 'still');
  assert.equal(getMotion('still').id, 'still');
});

test('seekable flag is set only on replay and breathe', () => {
  const seekable = MOTION_MODES.filter((m) => m.seekable).map((m) => m.id).sort();
  assert.deepEqual(seekable, ['breathe', 'replay']);
});
```

- [ ] **Step 2: Run test, verify it fails**

Run: `node --test test/motion.test.js`
Expected: FAIL — `src/motion.js` not found.

- [ ] **Step 3: Implement motion modes**

Create `src/motion.js`. Each mode's `tick(engine)` is called once per `p.draw`. The engine (Task 5) provides `engine.field`, `engine.params`, `engine.p`, `engine.frame`, and `engine.layers` (parallax). `seekable` modes also implement `renderFrame(engine, frameIndex)` used by capture.

```js
// src/motion.js
// MotionMode strategies. Each receives the engine and advances one frame.
// Modes never read wall-clock time inside renderFrame so capture is deterministic.

const STILL_STEPS_PER_FRAME = 4; // matches the original draw loop cadence

const still = {
  id: 'still', label: 'Still', seekable: false,
  tick(engine) {
    const f = engine.field;
    if (f.done) { engine.p.noLoop(); return; }
    for (let i = 0; i < STILL_STEPS_PER_FRAME && !f.done; i++) f.step();
  },
};

const flow = {
  id: 'flow', label: 'Flowing', seekable: false,
  tick(engine) {
    const f = engine.field;
    f.fade(engine.params.fadeAmount); // dissolve old trails
    f.step();
    if (f.done) f.steps = 0; // never finish; keep flowing
  },
};

const replay = {
  id: 'replay', label: 'Replay', seekable: true,
  tick(engine) {
    const f = engine.field;
    if (f.done) f.reset();
    f.step();
  },
  // Deterministic render of frame N within one loop period.
  renderFrame(engine, frameIndex) {
    const f = engine.field;
    const into = frameIndex % f.period;
    f.reset();
    for (let i = 0; i <= into; i++) f.step();
  },
};

const breathe = {
  id: 'breathe', label: 'Breathing', seekable: true,
  // Re-render the field each frame with the noise z-axis advanced so lines sway.
  // Capped step budget keeps it interactive; it is a sway, not a full build.
  STEPS: 90,
  tick(engine) {
    engine.field.z = engine.frame * engine.params.breatheSpeed;
    this.renderAt(engine, this.STEPS);
  },
  renderFrame(engine, frameIndex) {
    // One full breathe loop = 2*PI of noise z travel.
    const period = Math.max(1, Math.round((Math.PI * 2) / engine.params.breatheSpeed));
    engine.field.z = (frameIndex % period) * engine.params.breatheSpeed;
    this.renderAt(engine, this.STEPS);
  },
  renderAt(engine, steps) {
    const f = engine.field;
    f.reset();
    for (let i = 0; i < steps; i++) f.step();
  },
  period(engine) {
    return Math.max(1, Math.round((Math.PI * 2) / engine.params.breatheSpeed));
  },
};

const parallax = {
  id: 'parallax', label: 'Parallax', seekable: false,
  tick(engine) {
    engine.renderParallax(); // engine owns the layer buffers + pointer offset
  },
};

export const MOTION_MODES = [still, flow, replay, breathe, parallax];

export function getMotion(id) {
  return MOTION_MODES.find((m) => m.id === id) || MOTION_MODES[0];
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test test/motion.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/motion.js test/motion.test.js
git commit -m "feat: motion mode registry (still/flow/replay/breathe/parallax)"
```

---

## Task 4: Export sizing helpers

**Files:**
- Create: `src/export.js`
- Test: `test/export.test.js`

- [ ] **Step 1: Write failing test**

Create `test/export.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZE_PRESETS, clampSize, MIN_DIM, MAX_DIM } from '../src/export.js';

test('phase-1 presets include desktop, 4k, phone, square', () => {
  const ids = SIZE_PRESETS.map((s) => s.id);
  for (const id of ['desktop1080', '4k', 'phone', 'square']) {
    assert.ok(ids.includes(id), `missing preset ${id}`);
  }
});

test('clampSize rejects junk and clamps to bounds', () => {
  assert.deepEqual(clampSize('abc', -5), { w: MIN_DIM, h: MIN_DIM });
  assert.deepEqual(clampSize(99999, 99999), { w: MAX_DIM, h: MAX_DIM });
  assert.deepEqual(clampSize(1920, 1080), { w: 1920, h: 1080 });
});
```

- [ ] **Step 2: Run test, verify it fails**

Run: `node --test test/export.test.js`
Expected: FAIL — `src/export.js` not found.

- [ ] **Step 3: Implement export.js**

```js
// src/export.js
export const MIN_DIM = 256;
export const MAX_DIM = 7680;

export const SIZE_PRESETS = [
  { id: 'desktop1080', label: 'Desktop 1080p', w: 1920, h: 1080 },
  { id: '4k',          label: '4K',            w: 3840, h: 2160 },
  { id: 'phone',       label: 'Phone',         w: 1080, h: 2340 },
  { id: 'square',      label: 'Square',        w: 2048, h: 2048 },
  // Phase 2 adds ultrawide (3440x1440) and tablet (2048x2732).
];

function clampDim(v) {
  let n = Math.round(Number(v));
  if (!Number.isFinite(n)) n = MIN_DIM;
  return Math.max(MIN_DIM, Math.min(MAX_DIM, n));
}

export function clampSize(w, h) {
  return { w: clampDim(w), h: clampDim(h) };
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `node --test test/export.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/export.js test/export.test.js
git commit -m "feat: export size presets and clamping helpers"
```

---

## Task 5: Renderer engine + wire into app draw loop

**Files:**
- Create: `src/engine.js`
- Modify: `src/app.js` (replace inline draw logic; construct engine)

This task is verified manually in the browser (canvas rendering can't be unit-tested without a GPU harness).

- [ ] **Step 1: Implement engine.js**

```js
// src/engine.js
import { getGenerator } from './generators/index.js';
import { getMotion } from './motion.js';

const PARALLAX_LAYERS = 3;
const PARALLAX_SHIFT = 18; // max px offset of the back layer

// Owns a Generator instance + current MotionMode, drives the p5 draw loop,
// and renders frames deterministically for capture / sized export.
export class Renderer {
  constructor(p, params) {
    this.p = p;
    this.params = params;
    this.frame = 0;
    this.layers = null;
    this.build();
  }

  build() {
    const Gen = getGenerator(this.params.generator).ctor;
    this.field = new Gen(this.p, this.params);
    this.motion = getMotion(this.params.motion);
    this.frame = 0;
    this.buildLayersIfNeeded();
  }

  setParams(params) {
    this.params = params;
    const Gen = getGenerator(params.generator).ctor;
    if (!(this.field instanceof Gen)) this.field = new Gen(this.p, params);
    else this.field.setParams(params);
    this.motion = getMotion(params.motion);
    this.frame = 0;
    this.buildLayersIfNeeded();
    this.p.loop();
  }

  // Parallax pre-renders the finished field into N depth buffers once.
  buildLayersIfNeeded() {
    if (this.layers) { this.layers.forEach((g) => g.remove()); this.layers = null; }
    if (this.motion.id !== 'parallax') return;
    this.layers = [];
    const total = this.field.params.particleCount;
    for (let i = 0; i < PARALLAX_LAYERS; i++) {
      const g = this.p.createGraphics(this.p.width, this.p.height);
      const Gen = getGenerator(this.params.generator).ctor;
      // Each layer renders a fraction of particles for a depth slice.
      const layerParams = { ...this.params, particleCount: Math.round(total / PARALLAX_LAYERS) };
      const f = new Gen(g, layerParams);
      f.runToEnd();
      this.layers.push(g);
    }
  }

  tick() {
    this.motion.tick(this);
    this.frame++;
  }

  // Composite parallax layers offset by pointer position + slow drift.
  renderParallax() {
    const p = this.p;
    p.background(this.field.bgColor);
    const cx = (p.mouseX / p.width - 0.5) || 0;
    const cy = (p.mouseY / p.height - 0.5) || 0;
    const drift = Math.sin(this.frame * 0.01);
    this.layers.forEach((g, i) => {
      const depth = (i + 1) / this.layers.length;
      const dx = (cx + drift * 0.3) * PARALLAX_SHIFT * depth;
      const dy = cy * PARALLAX_SHIFT * depth;
      p.image(g, dx, dy);
    });
  }

  // Render one deterministic frame into the main canvas (capture, seekable modes).
  seek(frameIndex) {
    if (typeof this.motion.renderFrame === 'function') {
      this.motion.renderFrame(this, frameIndex);
    } else {
      this.frame = frameIndex;
      this.motion.tick(this);
    }
  }

  // How many frames make one seamless loop (replay/breathe); 0 = non-looping.
  loopLength() {
    if (this.motion.id === 'replay') return this.field.period;
    if (this.motion.id === 'breathe' && typeof this.motion.period === 'function') {
      return this.motion.period(this);
    }
    return 0;
  }

  // Render the current composition at an arbitrary size into an offscreen
  // graphics for still export. Returns the p5.Graphics (caller removes it).
  renderToSize(w, h, frameIndex = null) {
    const g = this.p.createGraphics(w, h);
    const Gen = getGenerator(this.params.generator).ctor;
    const field = new Gen(g, this.params);
    if (frameIndex == null || !this.motion.seekable) {
      field.runToEnd();
    } else {
      // mirror the seekable mode's renderFrame against the offscreen field
      const tmp = { field, params: this.params, frame: frameIndex };
      this.motion.renderFrame(tmp, frameIndex);
    }
    return g;
  }
}
```

- [ ] **Step 2: Wire engine into app.js**

In `src/app.js`, replace the `state.field` usage and the `p.draw`/`restart` logic. Change the state object and `restart`:

```js
import { Renderer } from './engine.js';

const state = { params: defaultParams(), engine: null, p: null };

function restart() {
  writeUrl();
  state.engine.setParams(state.params);
}
```

Replace `wireExport` to use the engine (still PNG kept working; full export panel comes in Task 8):

```js
function wireExport() {
  document.getElementById('export-btn').addEventListener('click', () => {
    const g = state.engine.renderToSize(state.p.width, state.p.height);
    state.p.saveCanvas(g, `flowfield-${state.params.seed}`, 'png');
    g.remove();
  });
}
```

In `sketch.setup`, replace field construction:

```js
    state.params = window.location.hash
      ? decodeParams(window.location.hash)
      : defaultParams();
    state.engine = new Renderer(p, state.params);
```

Replace `p.draw`:

```js
  p.draw = () => {
    state.engine.tick();
  };
```

Replace `p.windowResized` body's field call:

```js
  p.windowResized = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.resizeCanvas(size, size);
    state.engine.setParams(state.params); // re-render at the new size
  };
```

Update `initGallery`'s callback (it already calls `restart()` via `syncControls`) — no change needed because `restart()` now routes through the engine.

- [ ] **Step 3: Manual verification**

Run: `npm run dev`, open the printed URL.
Verify:
- Default load shows the same still flow-field as before (still mode).
- Dragging sliders / randomizing seed re-renders (still mode), identical to pre-refactor.
- Export PNG still downloads a correct image.
- No console errors.

- [ ] **Step 4: Commit**

```bash
git add src/engine.js src/app.js
git commit -m "feat: renderer engine driving the draw loop (still mode parity)"
```

---

## Task 6: Motion + generator UI controls

**Files:**
- Modify: `src/app.js`

Verified manually.

- [ ] **Step 1: Add a generic dropdown builder and motion/generator controls**

In `src/app.js`, add after `makePaletteDropdown`:

```js
function makeSelectRow(labelText, ariaName, options, currentValue, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  label.textContent = labelText;
  const select = document.createElement('select');
  select.setAttribute('aria-label', ariaName);
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value; o.textContent = opt.label;
    select.append(o);
  }
  select.value = currentValue;
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(label, select);
  return { wrap, select };
}
```

Import the registries at the top of `app.js`:

```js
import { GENERATORS } from './generators/index.js';
import { MOTION_MODES } from './motion.js';
import { MOTION_SCHEMA } from './params.js';
```

- [ ] **Step 2: Build motion/generator rows and conditional mode sliders in buildControls**

Replace `buildControls`:

```js
function buildControls() {
  const host = document.getElementById('controls');
  host.innerHTML = '';
  host.append(makeSeedRow());

  const gen = makeSelectRow('generator', 'generator',
    GENERATORS.map((g) => ({ value: g.id, label: g.label })),
    state.params.generator, (v) => { state.params.generator = v; restart(); });
  inputs.generator = { input: gen.select };
  host.append(gen.wrap);

  const motion = makeSelectRow('motion', 'motion',
    MOTION_MODES.map((m) => ({ value: m.id, label: m.label })),
    state.params.motion, (v) => { state.params.motion = v; refreshMotionSliders(); restart(); });
  inputs.motion = { input: motion.select };
  host.append(motion.wrap);

  for (const name in PARAM_SCHEMA) host.append(makeSlider(name, PARAM_SCHEMA[name]));
  host.append(makePaletteDropdown());

  // mode-specific sliders live in their own container so we can toggle them
  const motionHost = document.createElement('div');
  motionHost.id = 'motion-controls';
  host.append(motionHost);
  refreshMotionSliders();
}

// Show fadeAmount only for flow, breatheSpeed only for breathe.
function refreshMotionSliders() {
  const host = document.getElementById('motion-controls');
  if (!host) return;
  host.innerHTML = '';
  const m = state.params.motion;
  if (m === 'flow') host.append(makeSlider('fadeAmount', MOTION_SCHEMA.fadeAmount));
  if (m === 'breathe') host.append(makeSlider('breatheSpeed', MOTION_SCHEMA.breatheSpeed));
}
```

Note: `makeSlider` reads `state.params[name]` and writes back via `restart()`, so it works unchanged for `fadeAmount`/`breatheSpeed`.

- [ ] **Step 3: Update syncControls for the new selects**

In `syncControls`, after the palette line add:

```js
  if (inputs.generator) inputs.generator.input.value = state.params.generator;
  if (inputs.motion) inputs.motion.input.value = state.params.motion;
```

- [ ] **Step 4: Manual verification**

Run: `npm run dev`.
Verify:
- Motion dropdown switches modes live: **Still** (paints then stops), **Flowing** (perpetual drifting trails), **Replay** (paints, resets, repeats), **Breathing** (finished image sways), **Parallax** (image shifts as you move the mouse).
- `fadeAmount` slider appears only in Flowing; `breatheSpeed` only in Breathing.
- Switching a preset/seed keeps the selected motion mode.
- Reload with a motion in the URL restores that mode.

- [ ] **Step 5: Commit**

```bash
git add src/app.js
git commit -m "feat: motion and generator dropdowns with conditional mode sliders"
```

---

## Task 7: WebM capture

**Files:**
- Create: `src/capture/webm.js`
- Modify: `src/app.js` (temporary "Export WebM" button; full panel in Task 8)

Verified manually.

- [ ] **Step 1: Implement webm.js**

```js
// src/capture/webm.js
// Record the live p5 canvas to a WebM blob via MediaRecorder.
// For seekable modes the caller can drive engine.seek per frame and call
// requestFrame(); for real-time modes we just record wall-clock duration.

export function webmSupported() {
  return typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickMime() {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
}

// canvas: the HTMLCanvasElement to record (engine main canvas).
// opts: { fps, durationMs, onProgress(0..1), driveFrame?(frameIndex), totalFrames? }
// If driveFrame is provided the capture is deterministic frame-by-frame.
export async function recordWebM(canvas, opts) {
  const { fps = 30, durationMs = 4000, onProgress } = opts;
  const stream = canvas.captureStream(opts.driveFrame ? 0 : fps);
  const recorder = new MediaRecorder(stream, { mimeType: pickMime() });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });

  recorder.start();

  if (opts.driveFrame) {
    const track = stream.getVideoTracks()[0];
    const total = opts.totalFrames;
    for (let i = 0; i < total; i++) {
      opts.driveFrame(i);
      if (track.requestFrame) track.requestFrame();
      onProgress?.(i / total);
      await new Promise((r) => requestAnimationFrame(r));
    }
  } else {
    const start = performance.now();
    while (performance.now() - start < durationMs) {
      onProgress?.((performance.now() - start) / durationMs);
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  recorder.stop();
  onProgress?.(1);
  return done;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
```

- [ ] **Step 2: Add a temporary capture trigger in app.js**

Add an `Export WebM` button next to the existing buttons in `index.html` (in the `.actions` div):

```html
      <button id="webm-btn" class="btn">Export WebM</button>
```

Wire it in `app.js` (full panel/UI comes in Task 8; this proves the pipeline):

```js
import { recordWebM, webmSupported, downloadBlob } from './capture/webm.js';

function wireWebM() {
  const btn = document.getElementById('webm-btn');
  if (!webmSupported()) { btn.disabled = true; btn.textContent = 'WebM unsupported'; return; }
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const canvas = state.p.canvas;
    const loopFrames = state.engine.loopLength();
    const seekable = state.engine.motion.seekable && loopFrames > 0;
    state.p.noLoop();
    const blob = await recordWebM(canvas, seekable
      ? { fps: 30, totalFrames: loopFrames, driveFrame: (i) => state.engine.seek(i),
          onProgress: (x) => { btn.textContent = `Capturing ${Math.round(x * 100)}%`; } }
      : { fps: 30, durationMs: 5000,
          onProgress: (x) => { btn.textContent = `Capturing ${Math.round(x * 100)}%`; } });
    downloadBlob(blob, `flowfield-${state.params.seed}.webm`);
    btn.textContent = 'Export WebM';
    btn.disabled = false;
    state.p.loop();
  });
}
```

Call `wireWebM()` in `setup` alongside `wireExport()`.

- [ ] **Step 3: Manual verification**

Run: `npm run dev`.
Verify:
- In **Replay** or **Breathing** mode, "Export WebM" produces a downloaded `.webm` that loops seamlessly when played.
- In **Flowing**/**Parallax**, it records ~5s of live motion.
- Progress text updates during capture; button re-enables after.
- In an unsupported browser the button is disabled with a hint.

- [ ] **Step 4: Commit**

```bash
git add src/capture/webm.js src/app.js index.html
git commit -m "feat: WebM capture for live and seamless-loop motion"
```

---

## Task 8: Multi-resolution still export + export panel

**Files:**
- Modify: `src/app.js`, `index.html`, `style.css`

Replaces the bare PNG/WebM buttons with a small export panel offering size presets, custom size, and format. Verified manually.

- [ ] **Step 1: Add export panel markup**

In `index.html`, replace the `export-btn` and `webm-btn` with a single trigger:

```html
      <button id="export-btn" class="btn">Export…</button>
```

Add a panel container at the end of `<main>` (before the gallery `<section>` is fine):

```html
    <div id="export-panel" class="export-panel" hidden>
      <label>Format
        <select id="export-format">
          <option value="png">Image (PNG)</option>
          <option value="webm">Animation (WebM)</option>
        </select>
      </label>
      <label>Size
        <select id="export-size"></select>
      </label>
      <div class="custom-size" id="custom-size" hidden>
        <input id="export-w" type="number" inputmode="numeric" aria-label="width" />
        <span>×</span>
        <input id="export-h" type="number" inputmode="numeric" aria-label="height" />
      </div>
      <button id="export-run" class="btn">Render &amp; download</button>
      <span id="export-progress" role="status" aria-live="polite"></span>
    </div>
```

- [ ] **Step 2: Populate sizes and toggle the panel**

In `app.js`, import sizing and build the panel:

```js
import { SIZE_PRESETS, clampSize } from './export.js';

function buildExportPanel() {
  const sizeSel = document.getElementById('export-size');
  for (const s of SIZE_PRESETS) {
    const o = document.createElement('option');
    o.value = s.id; o.textContent = `${s.label} (${s.w}×${s.h})`;
    sizeSel.append(o);
  }
  const customOpt = document.createElement('option');
  customOpt.value = 'custom'; customOpt.textContent = 'Custom…';
  sizeSel.append(customOpt);

  sizeSel.addEventListener('change', () => {
    document.getElementById('custom-size').hidden = sizeSel.value !== 'custom';
  });
}

function resolveExportSize() {
  const id = document.getElementById('export-size').value;
  if (id === 'custom') {
    return clampSize(document.getElementById('export-w').value,
                     document.getElementById('export-h').value);
  }
  const preset = SIZE_PRESETS.find((s) => s.id === id);
  return { w: preset.w, h: preset.h };
}
```

- [ ] **Step 3: Replace wireExport / wireWebM with a single panel runner**

```js
function wireExportPanel() {
  const trigger = document.getElementById('export-btn');
  const panel = document.getElementById('export-panel');
  trigger.addEventListener('click', () => { panel.hidden = !panel.hidden; });

  const progress = document.getElementById('export-progress');
  document.getElementById('export-run').addEventListener('click', async () => {
    const { w, h } = resolveExportSize();
    const format = document.getElementById('export-format').value;
    if (format === 'png') {
      progress.textContent = 'Rendering…';
      // defer a tick so the label paints before the heavy render
      await new Promise((r) => setTimeout(r, 0));
      const g = state.engine.renderToSize(w, h);
      state.p.saveCanvas(g, `flowfield-${state.params.seed}-${w}x${h}`, 'png');
      g.remove();
      progress.textContent = 'Saved';
    } else {
      await runWebMExport(w, h, progress);
    }
    setTimeout(() => { progress.textContent = ''; }, 1500);
  });
}
```

For WebM at a chosen size, record an offscreen sized canvas for seekable modes, else the live canvas (cap animation size to 1080p — render to live canvas and note the size limitation):

```js
import { recordWebM, webmSupported, downloadBlob } from './capture/webm.js';

async function runWebMExport(w, h, progress) {
  if (!webmSupported()) { progress.textContent = 'WebM unsupported'; return; }
  const loopFrames = state.engine.loopLength();
  const seekable = state.engine.motion.seekable && loopFrames > 0;

  if (seekable) {
    // deterministic sized capture via an offscreen graphics
    const g = state.p.createGraphics(w, h);
    const { getGenerator } = await import('./generators/index.js');
    const Gen = getGenerator(state.params.generator).ctor;
    const field = new Gen(g, state.params);
    const tmp = { field, params: state.params, frame: 0 };
    const blob = await recordWebM(g.elt, {
      fps: 30, totalFrames: loopFrames,
      driveFrame: (i) => state.engine.motion.renderFrame(tmp, i),
      onProgress: (x) => { progress.textContent = `Capturing ${Math.round(x * 100)}%`; },
    });
    downloadBlob(blob, `flowfield-${state.params.seed}-${w}x${h}.webm`);
    g.remove();
  } else {
    // live modes: record the on-screen canvas (size = current canvas)
    state.p.noLoop();
    const blob = await recordWebM(state.p.canvas, {
      fps: 30, durationMs: 5000,
      onProgress: (x) => { progress.textContent = `Capturing ${Math.round(x * 100)}%`; },
    });
    downloadBlob(blob, `flowfield-${state.params.seed}.webm`);
    state.p.loop();
  }
}
```

Replace the `wireExport()` and `wireWebM()` calls in `setup` with `buildExportPanel(); wireExportPanel();`.

- [ ] **Step 4: Style the panel**

Add to `style.css` (match existing token style; minimal):

```css
.export-panel {
  display: flex; flex-wrap: wrap; gap: 12px; align-items: center;
  margin: 12px 0; padding: 12px; border: 1px solid #26262e; border-radius: 10px;
}
.export-panel label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.export-panel .custom-size { display: flex; align-items: center; gap: 6px; }
.export-panel input[type="number"] { width: 86px; }
```

- [ ] **Step 5: Manual verification**

Run: `npm run dev`.
Verify:
- "Export…" toggles the panel.
- PNG at each preset (1080p, 4K, phone, square) downloads at the correct pixel size; "Custom…" reveals W×H, clamps junk to 256, caps at 7680.
- "Animation (WebM)" downloads a seamless loop in Replay/Breathe at the chosen size, and a 5s clip in Flow/Parallax.
- Progress text shows during heavy renders.

- [ ] **Step 6: Commit**

```bash
git add src/app.js index.html style.css
git commit -m "feat: export panel with multi-resolution stills and sized WebM"
```

---

## Task 9: Ambient fullscreen + reduced-motion default

**Files:**
- Modify: `src/app.js`, `index.html`, `style.css`

Verified manually.

- [ ] **Step 1: Add a fullscreen toggle button**

In `index.html` `.actions`:

```html
      <button id="fs-btn" class="btn">Fullscreen</button>
```

- [ ] **Step 2: Implement fullscreen + reduced-motion in app.js**

```js
function wireFullscreen() {
  const btn = document.getElementById('fs-btn');
  const shell = document.querySelector('.canvas-shell');
  btn.addEventListener('click', async () => {
    if (!document.fullscreenElement) {
      await shell.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  });
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('is-fullscreen', !!document.fullscreenElement);
    // resize canvas to fill (or restore) on transition
    state.p.windowResized?.();
  });
  // 'f' shortcut
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' && e.target.tagName !== 'INPUT') btn.click();
  });
}

// If the OS asks for reduced motion, start in 'still' unless the URL opted in.
function applyReducedMotionDefault() {
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced && !window.location.hash.includes('m=')) {
    state.params.motion = 'still';
  }
}
```

Call `applyReducedMotionDefault()` right after params are decoded in `setup`, and `wireFullscreen()` alongside the other wiring.

For fullscreen sizing, update `windowResized` to fill when in fullscreen:

```js
  p.windowResized = () => {
    const holder = document.getElementById('canvas-holder');
    let size;
    if (document.fullscreenElement) {
      size = Math.min(window.innerWidth, window.innerHeight);
    } else {
      size = Math.min(holder.clientWidth || 600, 800);
    }
    p.resizeCanvas(size, size);
    state.engine.setParams(state.params);
  };
```

- [ ] **Step 3: Style fullscreen (hide UI)**

Add to `style.css`:

```css
.canvas-shell:fullscreen {
  display: flex; align-items: center; justify-content: center;
  width: 100vw; height: 100vh; background: #050506;
}
body.is-fullscreen #controls,
body.is-fullscreen .actions,
body.is-fullscreen .gallery,
body.is-fullscreen h1,
body.is-fullscreen .lede,
body.is-fullscreen .eyebrow { display: none; }
```

- [ ] **Step 4: Manual verification**

Run: `npm run dev`.
Verify:
- "Fullscreen" (and `f`) fills the screen with only the canvas; `Esc` exits and the UI returns.
- In fullscreen with a motion mode active, it animates as a living wallpaper.
- With OS "reduce motion" enabled and no `m=` in the URL, the page loads in Still; a shared URL with `m=breathe` still animates.

- [ ] **Step 5: Commit**

```bash
git add src/app.js index.html style.css
git commit -m "feat: ambient fullscreen mode and reduced-motion default"
```

---

## Self-Review (completed)

**Spec coverage:** motion engine + 4 modes (Tasks 2,3,5,6) ✓; WebM (Tasks 7,8) ✓; resolution presets + custom size (Tasks 4,8) ✓; ambient fullscreen (Task 9) ✓; reduced-motion (Task 9) ✓; deterministic still parity (Task 5 verification) ✓; new params + URL back-compat (Task 1) ✓. Phase-1 spec sections all mapped.

**Type consistency:** `engine.field`, `engine.params`, `engine.frame`, `engine.motion`, `engine.layers`, `engine.seek`, `engine.loopLength`, `engine.renderParallax` are defined in Task 5 and used consistently in Tasks 3/7/8. `motion.tick`, `motion.renderFrame`, `motion.seekable`, `motion.period` defined in Task 3 and used in Task 5. `field.fade`, `field.bgColor`, `field.period`, `field.z` defined in Task 2 and used in Task 3. `clampSize`, `SIZE_PRESETS` defined Task 4, used Task 8. `recordWebM`/`downloadBlob`/`webmSupported` defined Task 7, used Task 8.

**Placeholder scan:** no TBD/TODO; every code step shows complete code.

**Known tradeoff (documented, not a gap):** breathe and parallax re-render/pre-render the field, which is heavier than still/flow; step budgets and layer counts are capped to stay interactive. Animated WebM in live modes records at the on-screen canvas size (sized capture is supported only for seekable modes); this matches the spec's capacity-guard intent.
```
