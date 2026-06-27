# Generative Art Gallery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static, buildless p5.js page that generates flow-field art with a live param explorer, shareable seed/param URLs, a 12-preset gallery, share + PNG export.

**Architecture:** Vanilla p5.js loaded via CDN in instance mode. ES modules loaded directly in the browser (`<script type="module">`) — no bundler. Pure-logic modules (`params`, `palettes`, `presets`) carry zero p5/DOM dependency so they are unit-tested with Node's built-in test runner. p5-dependent modules (`sketch`, `gallery`, `app`) are verified visually in a browser. The whole system hangs on one invariant: rendering is a pure function of `(seed, params)` — every render begins with `randomSeed(seed); noiseSeed(seed);` and uses no non-deterministic input.

**Tech Stack:** p5.js 1.9.4 (CDN), vanilla ES modules, plain HTML/CSS, Node `node --test` for unit tests. No build step.

---

## File Structure

```
index.html              p5 + module entry; canvas, controls, gallery, buttons
style.css               layout & control styling
src/
  params.js   (testable) schema, defaults, clamp, URL-hash encode/decode
  palettes.js (testable) curated color palettes + getPalette() wrap
  presets.js  (testable) the 12 hand-picked gallery entries
  sketch.js   (visual)   FlowField class — the deterministic renderer
  gallery.js  (visual)   builds cached thumbnails, wires click -> load
  app.js      (visual)   glue: read URL, build controls, randomize, share, export
test/
  params.test.js
  palettes.test.js
  presets.test.js
package.json            dev-only: `npm test` -> node --test
README.md               seeded showcase images + how-it-works + deploy notes
```

**Conventions used throughout this plan:**
- **Run the unit tests:** `npm test`
- **Run the app locally** (ES modules require http, not `file://`): from the project root run
  `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
  (Alternative: `python -m http.server 8000`.)
- Commit after every task.

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `src/.gitkeep`, `test/.gitkeep` (placeholders so dirs exist; removed as real files land)

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "generative-art-gallery",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test"
  }
}
```

- [ ] **Step 2: Create the source/test directories**

```bash
mkdir -p src test
touch src/.gitkeep test/.gitkeep
```

- [ ] **Step 3: Verify the test runner works (no tests yet is fine)**

Run: `npm test`
Expected: exits cleanly (it reports 0 tests or "no test files"). If `node` is missing, install Node 18+ first.

- [ ] **Step 4: Commit**

```bash
git add package.json src/.gitkeep test/.gitkeep
git commit -m "chore: scaffold project structure and test runner"
```

---

## Task 2: `params.js` — schema, clamp, URL encode/decode (TDD)

This is the moat-critical module. It must be pure (no p5, no DOM).

**Files:**
- Create: `src/params.js`
- Test: `test/params.test.js`

- [ ] **Step 1: Write the failing tests**

```js
// test/params.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultParams, clampParams, encodeParams, decodeParams, randomSeedValue,
} from '../src/params.js';

test('round-trips default params through encode/decode', () => {
  const p = defaultParams();
  assert.deepEqual(decodeParams(encodeParams(p)), p);
});

test('decode of empty hash yields defaults', () => {
  assert.deepEqual(decodeParams(''), defaultParams());
});

test('clamps out-of-range values and rounds integer params', () => {
  const c = clampParams({
    seed: 5, particleCount: 999999, noiseScale: 0.5,
    stepSize: 2.7, trailOpacity: -3, paletteId: 1,
  });
  assert.equal(c.particleCount, 8000);
  assert.equal(c.noiseScale, 0.02);
  assert.equal(c.stepSize, 3);
  assert.equal(c.trailOpacity, 1);
  assert.equal(c.seed, 5);
});

test('invalid / missing values fall back to defaults', () => {
  const c = decodeParams('#s=abc&pc=&ns=xyz');
  const d = defaultParams();
  assert.equal(c.seed, d.seed);
  assert.equal(c.particleCount, d.particleCount);
  assert.equal(c.noiseScale, d.noiseScale);
});

test('randomSeedValue returns an integer in range', () => {
  for (let i = 0; i < 50; i++) {
    const s = randomSeedValue();
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 999999);
  }
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../src/params.js'` / undefined exports.

- [ ] **Step 3: Implement `src/params.js`**

```js
// src/params.js
// Pure module: no p5, no DOM. Importable in Node tests and the browser.

export const SEED = { key: 's', min: 0, max: 999999, default: 42, int: true };

export const PARAM_SCHEMA = {
  particleCount: { key: 'pc',  min: 500,   max: 8000, default: 2000,  int: true  },
  noiseScale:    { key: 'ns',  min: 0.001, max: 0.02, default: 0.006, int: false },
  stepSize:      { key: 'ss',  min: 1,     max: 8,    default: 2,     int: true  },
  trailOpacity:  { key: 'to',  min: 1,     max: 40,   default: 12,    int: true  },
  paletteId:     { key: 'pal', min: 0,     max: 9999, default: 0,     int: true  },
};

export function defaultParams() {
  const p = { seed: SEED.default };
  for (const name in PARAM_SCHEMA) p[name] = PARAM_SCHEMA[name].default;
  return p;
}

function clampOne(value, spec) {
  let v = Number(value);
  if (!Number.isFinite(v)) v = spec.default;
  if (v < spec.min) v = spec.min;
  if (v > spec.max) v = spec.max;
  if (spec.int) v = Math.round(v);
  return v;
}

export function clampParams(p) {
  const out = { seed: clampOne(p.seed, SEED) };
  for (const name in PARAM_SCHEMA) out[name] = clampOne(p[name], PARAM_SCHEMA[name]);
  return out;
}

export function encodeParams(p) {
  const c = clampParams(p);
  const parts = [`${SEED.key}=${c.seed}`];
  for (const name in PARAM_SCHEMA) parts.push(`${PARAM_SCHEMA[name].key}=${c[name]}`);
  return '#' + parts.join('&');
}

export function decodeParams(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const map = {};
  for (const pair of raw.split('&')) {
    const [k, v] = pair.split('=');
    if (k) map[k] = v;
  }
  const merged = { seed: map[SEED.key] };
  for (const name in PARAM_SCHEMA) merged[name] = map[PARAM_SCHEMA[name].key];
  return clampParams(merged); // fills NaN/missing with defaults
}

export function randomSeedValue() {
  return Math.floor(Math.random() * (SEED.max + 1));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all 5 `params` tests green.

- [ ] **Step 5: Commit**

```bash
git add src/params.js test/params.test.js
git rm --cached src/.gitkeep test/.gitkeep 2>/dev/null; rm -f src/.gitkeep test/.gitkeep
git commit -m "feat: deterministic params schema with URL hash encode/decode"
```

---

## Task 3: `palettes.js` — curated palettes + wrap lookup (TDD)

**Files:**
- Create: `src/palettes.js`
- Test: `test/palettes.test.js`

- [ ] **Step 1: Write the failing tests**

```js
// test/palettes.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, getPalette } from '../src/palettes.js';

test('every palette has a bg and at least two colors', () => {
  for (const p of PALETTES) {
    assert.equal(typeof p.name, 'string');
    assert.equal(typeof p.bg, 'string');
    assert.ok(Array.isArray(p.colors) && p.colors.length >= 2);
  }
});

test('getPalette wraps negative and overflow indices', () => {
  const n = PALETTES.length;
  assert.equal(getPalette(0), PALETTES[0]);
  assert.equal(getPalette(n), PALETTES[0]);
  assert.equal(getPalette(-1), PALETTES[n - 1]);
  assert.equal(getPalette(n + 1), PALETTES[1]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../src/palettes.js'`.

- [ ] **Step 3: Implement `src/palettes.js`**

```js
// src/palettes.js
export const PALETTES = [
  { name: 'Ember',    bg: '#0b0a0f', colors: ['#ff4e00', '#ec9f05', '#f5bb00', '#ff1d15', '#9e0059'] },
  { name: 'Aurora',   bg: '#04111a', colors: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#fee440'] },
  { name: 'Mono Ink', bg: '#0d0d0d', colors: ['#f2f2f2', '#bdbdbd', '#7a7a7a', '#4a4a4a', '#e0e0e0'] },
  { name: 'Sakura',   bg: '#1a0f14', colors: ['#ffb7c5', '#ff8fab', '#fb6f92', '#ffc2d1', '#ffe5ec'] },
  { name: 'Deep Sea', bg: '#02060a', colors: ['#012a4a', '#2a6f97', '#468faf', '#61a5c2', '#a9d6e5'] },
  { name: 'Solar',    bg: '#160d02', colors: ['#ffba08', '#faa307', '#f48c06', '#e85d04', '#dc2f02'] },
  { name: 'Vapor',    bg: '#0f0a1e', colors: ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96'] },
  { name: 'Forest',   bg: '#06120c', colors: ['#1b4332', '#2d6a4f', '#40916c', '#74c69d', '#b7e4c7'] },
];

export function getPalette(id) {
  const n = PALETTES.length;
  const idx = ((Math.trunc(Number(id) || 0) % n) + n) % n;
  return PALETTES[idx];
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — `palettes` tests green (and `params` still green).

- [ ] **Step 5: Commit**

```bash
git add src/palettes.js test/palettes.test.js
git commit -m "feat: curated color palettes with wrap-around lookup"
```

---

## Task 4: `presets.js` — 12 hand-picked gallery entries (TDD)

**Files:**
- Create: `src/presets.js`
- Test: `test/presets.test.js`

- [ ] **Step 1: Write the failing tests**

```js
// test/presets.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/presets.js';
import { clampParams } from '../src/params.js';
import { PALETTES } from '../src/palettes.js';

test('there are exactly 12 presets, each with a title', () => {
  assert.equal(PRESETS.length, 12);
  for (const p of PRESETS) assert.ok(p.title && typeof p.title === 'string');
});

test('every preset is already within valid param ranges', () => {
  for (const p of PRESETS) {
    const full = { seed: p.seed, ...p.params };
    // If a preset were out of range, clampParams would change it.
    assert.deepEqual(clampParams(full), full, `preset "${p.title}" is out of range`);
  }
});

test('every preset references a real palette index', () => {
  for (const p of PRESETS) {
    assert.ok(p.params.paletteId >= 0 && p.params.paletteId < PALETTES.length);
  }
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../src/presets.js'`.

- [ ] **Step 3: Implement `src/presets.js`**

```js
// src/presets.js
// Each entry: { title, seed, params }. params holds the five slider values.
// All values must sit inside the ranges in params.js (enforced by tests).
export const PRESETS = [
  { title: 'First Light', seed: 42,     params: { particleCount: 2000, noiseScale: 0.006, stepSize: 2, trailOpacity: 12, paletteId: 0 } },
  { title: 'Tide',        seed: 1337,   params: { particleCount: 3500, noiseScale: 0.004, stepSize: 3, trailOpacity: 8,  paletteId: 4 } },
  { title: 'Static',      seed: 7,      params: { particleCount: 6000, noiseScale: 0.012, stepSize: 1, trailOpacity: 20, paletteId: 2 } },
  { title: 'Bloom',       seed: 314,    params: { particleCount: 2500, noiseScale: 0.008, stepSize: 2, trailOpacity: 10, paletteId: 3 } },
  { title: 'Solar Wind',  seed: 99,     params: { particleCount: 4000, noiseScale: 0.005, stepSize: 4, trailOpacity: 6,  paletteId: 5 } },
  { title: 'Neon Drift',  seed: 256,    params: { particleCount: 3000, noiseScale: 0.007, stepSize: 3, trailOpacity: 9,  paletteId: 6 } },
  { title: 'Undergrowth', seed: 2718,   params: { particleCount: 5000, noiseScale: 0.009, stepSize: 2, trailOpacity: 14, paletteId: 7 } },
  { title: 'Whisper',     seed: 161803, params: { particleCount: 1200, noiseScale: 0.003, stepSize: 5, trailOpacity: 5,  paletteId: 1 } },
  { title: 'Furnace',     seed: 808,    params: { particleCount: 7000, noiseScale: 0.011, stepSize: 2, trailOpacity: 16, paletteId: 0 } },
  { title: 'Glacier',     seed: 4096,   params: { particleCount: 3200, noiseScale: 0.006, stepSize: 3, trailOpacity: 7,  paletteId: 4 } },
  { title: 'Petals',      seed: 555,    params: { particleCount: 2800, noiseScale: 0.0045,stepSize: 2, trailOpacity: 11, paletteId: 3 } },
  { title: 'Voltage',     seed: 31415,  params: { particleCount: 4500, noiseScale: 0.015, stepSize: 1, trailOpacity: 22, paletteId: 6 } },
];
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all `presets` tests green. If "out of range" fails, adjust the offending value into its range.

- [ ] **Step 5: Commit**

```bash
git add src/presets.js test/presets.test.js
git commit -m "feat: 12 curated gallery presets, range-validated"
```

---

## Task 5: `sketch.js` (FlowField) + minimal page — first art on screen

The FlowField is p5-dependent, so it is verified visually. This task also creates a
**minimal** `index.html` and `app.js` that render the default params with no controls,
just to prove the renderer works end to end.

**Files:**
- Create: `src/sketch.js`
- Create: `index.html`
- Create: `src/app.js`

- [ ] **Step 1: Implement `src/sketch.js`**

```js
// src/sketch.js
import { getPalette } from './palettes.js';

// Fixed step budget so a finished render is reproducible from (seed, params).
export const MAX_STEPS = 280;

export class FlowField {
  constructor(g, params) {
    this.g = g;
    this.setParams(params);
  }

  setParams(params) {
    this.params = params;
    this.reset();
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
      const angle = g.noise(pt.x * noiseScale, pt.y * noiseScale) * Math.PI * 4;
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

  runToEnd() {
    this.reset();
    while (!this.done) this.step();
  }
}
```

- [ ] **Step 2: Create minimal `index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Generative Art Gallery</title>
  <link rel="stylesheet" href="style.css" />
  <script
    src="https://cdn.jsdelivr.net/npm/p5@1.9.4/lib/p5.min.js"
    integrity="sha384-6Twx1hAeKnwfOYJAHtYeJETRiGD5pRPkjjh0pVbG1QoesncjOpw5e75Y1kOkXeRI"
    crossorigin="anonymous"></script>
</head>
<body>
  <main>
    <h1>Generative Art Gallery</h1>
    <div id="canvas-holder"></div>
  </main>
  <script type="module" src="src/app.js"></script>
</body>
</html>
```

- [ ] **Step 3: Create minimal `src/app.js`**

```js
// src/app.js
import { defaultParams } from './params.js';
import { FlowField } from './sketch.js';

const state = { params: defaultParams(), field: null, p: null };

const sketch = (p) => {
  p.setup = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.createCanvas(size, size).parent(holder);
    state.p = p;
    state.field = new FlowField(p, state.params);
  };
  p.draw = () => {
    if (state.field.done) { p.noLoop(); return; }
    for (let i = 0; i < 4 && !state.field.done; i++) state.field.step();
  };
};

new p5(sketch);
```

- [ ] **Step 4: Verify in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected: a square canvas paints from a dark background, builds up swirling flow lines over ~1 second, then settles (stops animating). No console errors.

- [ ] **Step 5: Commit**

```bash
git add src/sketch.js index.html src/app.js
git commit -m "feat: deterministic flow-field renderer with first canvas output"
```

---

## Task 6: Controls — sliders, palette dropdown, seed display, randomize

**Files:**
- Modify: `src/app.js` (add control building + live re-render)
- Create: `style.css`
- Modify: `index.html` (add controls container)

- [ ] **Step 1: Add the controls container to `index.html`**

Replace the `<main>` block with:

```html
  <main>
    <h1>Generative Art Gallery</h1>
    <div class="stage">
      <div id="canvas-holder"></div>
      <aside id="controls"></aside>
    </div>
  </main>
```

- [ ] **Step 2: Create `style.css`**

```css
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body {
  margin: 0; background: #0a0a0c; color: #e7e7ea;
  font: 14px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
}
main { max-width: 1100px; margin: 0 auto; padding: 24px; }
h1 { font-weight: 600; letter-spacing: -0.01em; }
.stage { display: flex; gap: 24px; align-items: flex-start; }
#canvas-holder { flex: 1 1 auto; min-width: 0; line-height: 0; }
#canvas-holder canvas { width: 100%; height: auto; border-radius: 8px; }
#controls {
  flex: 0 0 240px; display: flex; flex-direction: column; gap: 16px;
  background: #131318; padding: 16px; border-radius: 10px;
}
.ctl { display: flex; flex-direction: column; gap: 4px; }
.ctl label { font-size: 12px; color: #a9a9b2; display: flex; justify-content: space-between; }
.ctl input[type=range] { width: 100%; }
.ctl select, .btn {
  width: 100%; padding: 8px; border-radius: 6px;
  background: #1d1d24; color: #e7e7ea; border: 1px solid #2c2c36;
}
.btn { cursor: pointer; font-weight: 600; }
.btn:hover { background: #262630; }
.seed-row { display: flex; gap: 8px; align-items: center; }
.seed-row code { flex: 1; background: #1d1d24; padding: 6px 8px; border-radius: 6px; }
@media (max-width: 720px) {
  .stage { flex-direction: column; }
  #controls { flex-basis: auto; width: 100%; }
}
```

- [ ] **Step 3: Rewrite `src/app.js` to build controls and re-render live**

```js
// src/app.js
import {
  defaultParams, clampParams, PARAM_SCHEMA, SEED, randomSeedValue,
} from './params.js';
import { PALETTES } from './palettes.js';
import { FlowField } from './sketch.js';

const state = { params: defaultParams(), field: null, p: null };
const inputs = {}; // name -> DOM element

function restart() {
  state.field.setParams(state.params);
  state.p.loop();
}

function makeSlider(name, spec) {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  const text = document.createElement('span');
  const val = document.createElement('span');
  text.textContent = name;
  label.append(text, val);
  const input = document.createElement('input');
  input.type = 'range';
  input.min = spec.min; input.max = spec.max;
  input.step = spec.int ? 1 : 0.001;
  input.value = state.params[name];
  val.textContent = state.params[name];
  input.addEventListener('input', () => {
    state.params[name] = spec.int ? Math.round(+input.value) : +input.value;
    val.textContent = state.params[name];
    restart();
  });
  inputs[name] = { input, val };
  wrap.append(label, input);
  return wrap;
}

function makePaletteDropdown() {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  label.textContent = 'palette';
  const select = document.createElement('select');
  PALETTES.forEach((p, i) => {
    const opt = document.createElement('option');
    opt.value = i; opt.textContent = p.name;
    select.append(opt);
  });
  select.value = state.params.paletteId;
  select.addEventListener('change', () => {
    state.params.paletteId = +select.value;
    restart();
  });
  inputs.paletteId = { input: select };
  wrap.append(label, select);
  return wrap;
}

function makeSeedRow() {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  label.textContent = 'seed';
  const row = document.createElement('div');
  row.className = 'seed-row';
  const code = document.createElement('code');
  code.textContent = state.params.seed;
  const btn = document.createElement('button');
  btn.className = 'btn'; btn.textContent = 'Randomize';
  btn.style.width = 'auto';
  btn.addEventListener('click', () => {
    state.params.seed = randomSeedValue();
    code.textContent = state.params.seed;
    restart();
  });
  inputs.seed = { code };
  row.append(code, btn);
  wrap.append(label, row);
  return wrap;
}

function buildControls() {
  const host = document.getElementById('controls');
  host.innerHTML = '';
  host.append(makeSeedRow());
  for (const name in PARAM_SCHEMA) host.append(makeSlider(name, PARAM_SCHEMA[name]));
  host.append(makePaletteDropdown());
}

// Push state.params back into every control (used by gallery/URL load later).
function syncControls() {
  for (const name in PARAM_SCHEMA) {
    if (inputs[name]) {
      inputs[name].input.value = state.params[name];
      if (inputs[name].val) inputs[name].val.textContent = state.params[name];
    }
  }
  if (inputs.paletteId) inputs.paletteId.input.value = state.params.paletteId;
  if (inputs.seed) inputs.seed.code.textContent = state.params.seed;
}

const sketch = (p) => {
  p.setup = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.createCanvas(size, size).parent(holder);
    state.p = p;
    state.params = clampParams(state.params);
    state.field = new FlowField(p, state.params);
    buildControls();
    syncControls();
  };
  p.draw = () => {
    if (state.field.done) { p.noLoop(); return; }
    for (let i = 0; i < 4 && !state.field.done; i++) state.field.step();
  };
};

new p5(sketch);
```

- [ ] **Step 4: Verify in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected: a controls panel beside the canvas. Dragging any slider re-renders the art live; the value readout updates. Changing the palette dropdown changes colors. "Randomize" changes the seed number and produces a different image while keeping slider settings. No console errors.

- [ ] **Step 5: Commit**

```bash
git add src/app.js style.css index.html
git commit -m "feat: live control panel (sliders, palette, seed, randomize)"
```

---

## Task 7: Shareable URL hash + share button

**Files:**
- Modify: `src/app.js` (read hash on load, write hash on change, add share button)
- Modify: `index.html` (add an actions bar)

- [ ] **Step 1: Add an actions bar to `index.html`**

Add directly below the `<h1>`:

```html
    <div class="actions">
      <button id="share-btn" class="btn">Share</button>
      <span id="share-status"></span>
    </div>
```

And add to `style.css`:

```css
.actions { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; }
.actions .btn { width: auto; }
#share-status { font-size: 12px; color: #6ee7b7; }
```

- [ ] **Step 2: Wire URL read/write and the share button in `src/app.js`**

Add these imports to the existing import from `./params.js`:

```js
import {
  defaultParams, clampParams, decodeParams, encodeParams,
  PARAM_SCHEMA, SEED, randomSeedValue,
} from './params.js';
```

Add this helper near the top (after `restart`):

```js
function writeUrl() {
  history.replaceState(null, '', encodeParams(state.params));
}
```

Change `restart()` so every render also updates the URL:

```js
function restart() {
  writeUrl();
  state.field.setParams(state.params);
  state.p.loop();
}
```

In `p.setup`, replace the line `state.params = clampParams(state.params);` with a read from the URL:

```js
    state.params = window.location.hash
      ? decodeParams(window.location.hash)
      : defaultParams();
```

Add a `wireShare()` function and call it at the end of `p.setup` (after `syncControls()`):

```js
function wireShare() {
  const btn = document.getElementById('share-btn');
  const status = document.getElementById('share-status');
  btn.addEventListener('click', async () => {
    writeUrl();
    try {
      await navigator.clipboard.writeText(window.location.href);
      status.textContent = 'copied!';
    } catch {
      status.textContent = 'copy this URL from the address bar';
    }
    setTimeout(() => { status.textContent = ''; }, 2000);
  });
}
```

- [ ] **Step 3: Verify round-trip in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected:
1. Dragging sliders updates the address bar hash live (e.g. `#s=42&pc=...`).
2. Click "Share" → "copied!" appears.
3. Paste the URL into a **new** browser tab → the identical art renders (same seed + params reflected in the controls).

- [ ] **Step 4: Commit**

```bash
git add src/app.js index.html style.css
git commit -m "feat: shareable URL hash with copy-to-clipboard"
```

---

## Task 8: PNG export

**Files:**
- Modify: `index.html` (add export button)
- Modify: `src/app.js` (wire export)

- [ ] **Step 1: Add the export button to the actions bar in `index.html`**

```html
      <button id="export-btn" class="btn">Export PNG</button>
```

- [ ] **Step 2: Wire export in `src/app.js`**

Add a `wireExport()` function and call it at the end of `p.setup`:

```js
function wireExport() {
  document.getElementById('export-btn').addEventListener('click', () => {
    state.p.saveCanvas(`flowfield-${state.params.seed}`, 'png');
  });
}
```

- [ ] **Step 3: Verify in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected: clicking "Export PNG" downloads `flowfield-<seed>.png` showing exactly the current canvas.

- [ ] **Step 4: Commit**

```bash
git add index.html src/app.js
git commit -m "feat: export current frame as PNG"
```

---

## Task 9: Gallery — cached thumbnails + click-to-load

**Files:**
- Create: `src/gallery.js`
- Modify: `src/app.js` (init gallery, expose a load callback + `syncControls`)
- Modify: `index.html` (gallery strip container)
- Modify: `style.css` (gallery styling)

- [ ] **Step 1: Add the gallery container to `index.html`** (below `</main>`-internal content, inside `<main>` after `.stage`)

```html
      <section class="gallery">
        <h2>Gallery</h2>
        <div id="gallery-strip"></div>
      </section>
```

- [ ] **Step 2: Add gallery styles to `style.css`**

```css
.gallery { margin-top: 28px; }
.gallery h2 { font-size: 16px; font-weight: 600; }
#gallery-strip {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 12px;
}
.thumb { cursor: pointer; border: 1px solid #2c2c36; border-radius: 8px; overflow: hidden; background: #131318; }
.thumb:hover { border-color: #6ee7b7; }
.thumb img { display: block; width: 100%; height: auto; }
.thumb span { display: block; padding: 6px 8px; font-size: 12px; color: #c9c9d2; }
```

- [ ] **Step 3: Implement `src/gallery.js`**

```js
// src/gallery.js
import { PRESETS } from './presets.js';
import { clampParams } from './params.js';
import { FlowField } from './sketch.js';

const THUMB_SIZE = 240; // offscreen render size; displayed scaled-down

// Render each preset once into an offscreen p5.Graphics, cache as a data URL,
// and build clickable thumbnails. onLoad receives the clamped params object.
export function initGallery(p, onLoad) {
  const strip = document.getElementById('gallery-strip');
  strip.innerHTML = '';
  for (const preset of PRESETS) {
    const params = clampParams({ seed: preset.seed, ...preset.params });
    const g = p.createGraphics(THUMB_SIZE, THUMB_SIZE);
    const field = new FlowField(g, params);
    field.runToEnd();

    const card = document.createElement('div');
    card.className = 'thumb';
    const img = document.createElement('img');
    img.src = g.elt.toDataURL('image/png');
    img.alt = preset.title;
    const label = document.createElement('span');
    label.textContent = preset.title;
    card.append(img, label);
    card.addEventListener('click', () => onLoad(params));
    strip.append(card);

    g.remove(); // free the offscreen buffer; the data URL is already captured
  }
}
```

- [ ] **Step 4: Wire the gallery into `src/app.js`**

Add the import:

```js
import { initGallery } from './gallery.js';
```

At the end of `p.setup` (after `wireShare()` / `wireExport()`), add:

```js
    initGallery(p, (params) => {
      state.params = params;
      syncControls();
      restart();
    });
```

- [ ] **Step 5: Verify in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected: a grid of 12 distinct thumbnails with titles. Clicking one loads its seed + params into the controls, updates the URL hash, and re-renders the main canvas to match the thumbnail. No console errors.

- [ ] **Step 6: Commit**

```bash
git add src/gallery.js src/app.js index.html style.css
git commit -m "feat: 12-preset gallery with cached thumbnails and click-to-load"
```

---

## Task 10: Robustness — bad-hash fallback + responsive resize

**Files:**
- Modify: `src/app.js`

- [ ] **Step 1: Confirm bad-hash fallback (already handled by `decodeParams`)**

`decodeParams` clamps and fills defaults, so a garbage hash cannot crash rendering.
Add a manual verification only — no code change required for the fallback itself.

- [ ] **Step 2: Add responsive canvas resize to `src/app.js`**

Add a `p.windowResized` handler inside the `sketch` function (alongside `p.setup`/`p.draw`):

```js
  p.windowResized = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.resizeCanvas(size, size);
    state.field.setParams(state.params); // re-render at the new size (still deterministic)
    p.loop();
  };
```

- [ ] **Step 3: Verify in the browser**

Run: `npx --yes serve -l 8000 .` then open `http://localhost:8000`.
Expected:
1. Visit `http://localhost:8000/#s=abc&pc=garbage` → renders the default-ish art, no crash, controls show valid clamped values.
2. Resize the window narrow (<720px) → controls stack below the canvas; canvas shrinks to fit and re-renders.

- [ ] **Step 4: Commit**

```bash
git add src/app.js
git commit -m "feat: responsive canvas resize and confirmed bad-hash fallback"
```

---

## Task 11: README with seeded images + deploy

**Files:**
- Create: `README.md`
- Create: `docs/images/` (exported showcase PNGs)

- [ ] **Step 1: Generate at least 6 showcase images**

Run the app locally. For 6 different looks (use gallery presets and/or randomize),
click **Export PNG** for each. Move the downloaded files into `docs/images/` with
descriptive names, e.g. `first-light.png`, `tide.png`, etc. Note each one's seed
(shown in the controls / filename `flowfield-<seed>.png`).

- [ ] **Step 2: Write `README.md`**

```markdown
# Generative Art Gallery

Make pretty math-art in your browser. A flow-field generator with a live param
explorer, shareable links, and a curated gallery. Pure client-side p5.js — no
backend, no build step.

**[▶ Live demo](https://YOUR-DEPLOY-URL)**

## Showcase

Every image below is reproducible — its seed is listed next to it.

| | |
|---|---|
| ![First Light](docs/images/first-light.png)<br>`seed 42` | ![Tide](docs/images/tide.png)<br>`seed 1337` |
| ![Solar Wind](docs/images/solar-wind.png)<br>`seed 99` | ![Neon Drift](docs/images/neon-drift.png)<br>`seed 256` |
| ![Glacier](docs/images/glacier.png)<br>`seed 4096` | ![Voltage](docs/images/voltage.png)<br>`seed 31415` |

## How it works

Every image is a pure function of `(seed, params)`. The renderer calls
`randomSeed(seed)` and `noiseSeed(seed)` before drawing, so the same seed and
slider values always produce a pixel-identical result. That single property gives
you shareable URLs (the params live in the link hash), a gallery that is just an
array of seeds, and the reproducible images above.

## Run locally

```bash
npx serve -l 8000 .
# open http://localhost:8000
```

## Test

```bash
npm test
```
```

(Replace `YOUR-DEPLOY-URL` after deploying, and adjust image filenames/seeds to
the ones you actually exported.)

- [ ] **Step 3: Deploy**

Pick one:
- **GitHub Pages:** push to GitHub, then Settings → Pages → deploy from the
  default branch root. The site serves `index.html` directly.
- **Vercel:** `npx vercel` and accept defaults (no framework, no build command).

After deploying, paste the live URL into `README.md` and verify a shared link
from the live site round-trips.

- [ ] **Step 4: Commit**

```bash
git add README.md docs/images
git commit -m "docs: README with seeded showcase images and deploy instructions"
```

---

## Self-Review Notes (for the implementer)

- **Determinism check (do this once after Task 9):** load any gallery preset, export a PNG, reload the page with the same hash, export again — the two PNGs should be identical. If they differ, something in the draw path is reading non-seeded state (search `sketch.js` / `app.js` for `Date`, `Math.random`, or unseeded `random()`).
- **Spec coverage:** seeded determinism (Task 5), 5 sliders + seed + randomize (Task 6), shareable URLs (Task 7), PNG export (Task 8), 12-preset gallery with cached thumbnails (Task 9), bad-hash fallback + responsive (Task 10), seeded README + deploy (Task 11). Layer 3 (extra algorithms) intentionally excluded.
- **Type consistency:** `clampParams`, `encodeParams`, `decodeParams`, `defaultParams`, `randomSeedValue`, `PARAM_SCHEMA`, `SEED` (params.js); `PALETTES`, `getPalette` (palettes.js); `PRESETS` (presets.js); `FlowField` with `setParams`/`reset`/`step`/`runToEnd`/`done` + `MAX_STEPS` (sketch.js); `initGallery` (gallery.js) — names are used consistently across all tasks.
```
