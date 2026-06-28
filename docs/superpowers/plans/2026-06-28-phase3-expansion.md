# Phase 3 — Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add favorites, a "surprise me" randomizer, an in-app palette editor (with extract-from-image), and a second pluggable generator (Voronoi) to the Generative Art Gallery — proving the Generator architecture end-to-end while preserving the deterministic `seed + params → image` contract.

**Architecture:** Four mostly-independent features built on the existing seams. New pure modules (`quantize.js`, `favorites.js`, `paletteStore.js`) are TDD'd with Node `--test` over injected dependencies. `voronoi.js` implements the documented Generator interface (spec §2.3) and is registered alongside `flowField.js`. Generator-specific sliders become dynamic (driven by `GENERATOR_SLIDERS` in `params.js`). Custom palettes use ids ≥ 1000 so the built-in modulo indexing — and its strict-equality tests — stay intact. No new third-party libraries; image color extraction uses a plain 2D canvas.

**Tech Stack:** Plain ES modules (no build step), p5.js (runtime, CDN as today), Node `node --test` for pure-module tests, Playwright on `http://127.0.0.1:8000` for browser verification.

---

## Conventions for every task

- Tests run with: `npm test` (alias for `node --test`). Run a single file with `node --test test/<file>.test.js`.
- Pure modules import **nothing** from p5 or the DOM, so they load in Node.
- Browser verification: `npm run dev` then drive `http://127.0.0.1:8000` with Playwright. Use `127.0.0.1` (NOT `localhost`), wait on `domcontentloaded`, and assert zero console errors. (See memory: browser-verification-constraint.)
- Determinism invariant: generators seed `randomSeed`/`noiseSeed` in `reset()` and use no wall-clock time in `step()`. Every new generator id must be in `GENERATOR_IDS` so URLs round-trip.
- Commit after every task with the exact message shown.

---

## Task 1: Voronoi params, generator-slider map, and `randomizeParams`

Adds the Voronoi slider keys to the param space (so URLs round-trip), a map of which sliders belong to which generator, and a pure randomizer for "Surprise me".

**Files:**
- Modify: `src/params.js`
- Test: `test/params.test.js` (append), `test/randomize.test.js` (create)

- [ ] **Step 1: Write the failing test for the new param keys + randomizer**

Create `test/randomize.test.js`:

```js
// test/randomize.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultParams, clampParams, encodeParams, decodeParams,
  GENERATOR_SLIDERS, PARAM_SCHEMA, randomizeParams,
} from '../src/params.js';

test('voronoi slider keys exist in PARAM_SCHEMA and round-trip', () => {
  for (const name of ['cellCount', 'relaxation', 'edgeWidth']) {
    assert.ok(PARAM_SCHEMA[name], `${name} missing from PARAM_SCHEMA`);
  }
  const p = { ...defaultParams(), generator: 'voronoi', cellCount: 120, relaxation: 3, edgeWidth: 2.5 };
  const out = decodeParams(encodeParams(p));
  assert.equal(out.cellCount, 120);
  assert.equal(out.relaxation, 3);
  assert.equal(out.edgeWidth, 2.5);
});

test('GENERATOR_SLIDERS lists only in-schema names for each generator', () => {
  for (const id of Object.keys(GENERATOR_SLIDERS)) {
    for (const name of GENERATOR_SLIDERS[id]) {
      assert.ok(PARAM_SCHEMA[name], `${id} references unknown slider ${name}`);
    }
  }
  assert.deepEqual(GENERATOR_SLIDERS.flow, ['particleCount', 'noiseScale', 'stepSize', 'trailOpacity']);
  assert.deepEqual(GENERATOR_SLIDERS.voronoi, ['cellCount', 'relaxation', 'edgeWidth']);
});

test('randomizeParams randomizes the active generator sliders within range', () => {
  let i = 0;
  const seq = [0.0, 0.25, 0.5, 0.75, 0.999, 0.1, 0.9]; // deterministic fake rng
  const rng = () => seq[(i++) % seq.length];
  const base = { ...defaultParams(), generator: 'voronoi' };
  const out = randomizeParams(base, rng);
  // Result is clamped/valid and keeps generator + motion.
  assert.deepEqual(out, clampParams(out));
  assert.equal(out.generator, 'voronoi');
  assert.equal(out.motion, base.motion);
  // Voronoi sliders are within range.
  assert.ok(out.cellCount >= PARAM_SCHEMA.cellCount.min && out.cellCount <= PARAM_SCHEMA.cellCount.max);
  assert.ok(out.edgeWidth >= PARAM_SCHEMA.edgeWidth.min && out.edgeWidth <= PARAM_SCHEMA.edgeWidth.max);
  // Does NOT touch the other generator's sliders.
  assert.equal(out.particleCount, base.particleCount);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/randomize.test.js`
Expected: FAIL — `randomizeParams`/`GENERATOR_SLIDERS` not exported, voronoi keys missing.

- [ ] **Step 3: Implement the params changes**

In `src/params.js`, add the three Voronoi entries to `PARAM_SCHEMA` (after `paletteId`):

```js
export const PARAM_SCHEMA = {
  particleCount: { key: 'pc',  min: 500,   max: 8000, default: 2000,  int: true  },
  noiseScale:    { key: 'ns',  min: 0.001, max: 0.02, default: 0.006, int: false },
  stepSize:      { key: 'ss',  min: 1,     max: 8,    default: 2,     int: true  },
  trailOpacity:  { key: 'to',  min: 1,     max: 40,   default: 12,    int: true  },
  paletteId:     { key: 'pal', min: 0,     max: 9999, default: 0,     int: true  },
  // Voronoi generator sliders (Phase 3). New keys; old URLs default these.
  cellCount:     { key: 'vc',  min: 20,    max: 300,  default: 80,    int: true  },
  relaxation:    { key: 'vr',  min: 0,     max: 4,    default: 1,     int: true  },
  edgeWidth:     { key: 've',  min: 0,     max: 6,    default: 1.5,   int: false },
};
```

Change `GENERATOR_IDS` to include voronoi:

```js
export const GENERATOR_IDS = ['flow', 'voronoi'];
```

Add the slider map and randomizer. Put `GENERATOR_SLIDERS` right after `ENUM_SCHEMA`, and `randomizeParams` near `randomSeedValue` at the bottom. Add the palettes import at the top of the file (it is a pure module, no cycle — `palettes.js` imports nothing from `params.js`):

```js
import { PALETTES } from './palettes.js';
```

```js
// Which sliders belong to each generator (drives the dynamic UI + Surprise me).
// paletteId is shared across generators, so it is NOT listed here.
export const GENERATOR_SLIDERS = {
  flow: ['particleCount', 'noiseScale', 'stepSize', 'trailOpacity'],
  voronoi: ['cellCount', 'relaxation', 'edgeWidth'],
};
```

```js
// Pure: randomize seed + the active generator's sliders + palette. Keeps
// generator and motion. rng defaults to Math.random; tests inject a fake.
export function randomizeParams(params, rng = Math.random) {
  const out = { ...params };
  out.seed = Math.floor(rng() * (SEED.max + 1));
  out.paletteId = Math.floor(rng() * PALETTES.length);
  for (const name of GENERATOR_SLIDERS[params.generator] || []) {
    const spec = PARAM_SCHEMA[name];
    out[name] = spec.min + rng() * (spec.max - spec.min);
  }
  return clampParams(out); // rounds ints, re-clamps
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/randomize.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Run the full suite — nothing else broke**

Run: `npm test`
Expected: all existing tests still pass (the default-params round-trip absorbs the new keys; presets stay in range). Total should be 26 + 3 new = 29.

- [ ] **Step 6: Commit**

```bash
git add src/params.js test/randomize.test.js
git commit -m "feat: voronoi param keys, generator-slider map, randomizeParams"
```

---

## Task 2: Voronoi generator

A deterministic Voronoi-shard generator implementing the Generator interface (spec §2.3). Cells are computed by clipping the canvas rectangle with the perpendicular bisector between each site and every other site (Sutherland–Hodgman half-plane clipping) — vector output, so it is resolution-independent. Optional Lloyd relaxation evens the cells. Cells are revealed progressively across `step()` calls so it has a finite `done`/`period` like `FlowField`.

**Files:**
- Create: `src/generators/voronoi.js`

> No unit test here — the Generator surface is exercised by the registry test in Task 3 and verified visually in Task 4. Geometry helpers are internal.

- [ ] **Step 1: Write the generator**

Create `src/generators/voronoi.js`:

```js
// src/generators/voronoi.js
import { getPalette } from '../palettes.js';

// Deterministic Voronoi shards. Same surface as FlowField so the engine,
// motion modes, parallax, and capture treat it identically.
export class Voronoi {
  static id = 'voronoi';
  static label = 'Voronoi';

  constructor(g, params) {
    this.g = g;
    this.z = 0; // unused by Voronoi; present for breathe-mode parity
    this.setParams(params);
  }

  setParams(params) {
    this.params = params;
    this.reset();
  }

  // Engine composites against this (parallax, flow wash).
  get bgColor() {
    return getPalette(this.params.paletteId).bg;
  }

  // One seamless loop = revealing every cell once.
  get period() {
    return Math.max(1, this.cells.length);
  }

  get done() {
    return this.drawn >= this.cells.length;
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

    // Seed sites deterministically inside the canvas.
    let sites = [];
    for (let i = 0; i < this.params.cellCount; i++) {
      sites.push([g.random(g.width), g.random(g.height)]);
    }
    // Lloyd relaxation: move each site to its cell centroid for evener shards.
    for (let r = 0; r < this.params.relaxation; r++) {
      const next = sites.map((s, i) => {
        const c = centroid(this.computeCell(s, sites));
        return c || sites[i];
      });
      sites = next;
    }
    // Final cells, each with a stable (seeded) palette color.
    this.cells = sites.map((s) => ({
      poly: this.computeCell(s, sites),
      c: this.colors[Math.floor(g.random(this.colors.length))],
    }));
    this.drawn = 0;
  }

  // Cell of `site` = canvas rect clipped by the bisector with every other site.
  computeCell(site, sites) {
    let poly = [[0, 0], [this.g.width, 0], [this.g.width, this.g.height], [0, this.g.height]];
    for (const other of sites) {
      if (other === site) continue;
      poly = clipHalfPlane(poly, site, other);
      if (poly.length === 0) break;
    }
    return poly;
  }

  // Reveal a batch of cells per tick (~40 ticks for a full build).
  step() {
    const g = this.g;
    const perStep = Math.max(1, Math.ceil(this.cells.length / 40));
    const pal = getPalette(this.params.paletteId);
    g.push();
    if (this.params.edgeWidth > 0) {
      g.strokeWeight(this.params.edgeWidth);
      g.stroke(pal.bg);
    } else {
      g.noStroke();
    }
    const end = Math.min(this.drawn + perStep, this.cells.length);
    for (let i = this.drawn; i < end; i++) {
      const cell = this.cells[i];
      if (cell.poly.length < 3) continue;
      g.fill(cell.c);
      g.beginShape();
      for (const [x, y] of cell.poly) g.vertex(x, y);
      g.endShape(g.CLOSE);
    }
    g.pop();
    this.drawn = end;
  }

  // Voronoi cells are opaque; flow mode simply re-reveals (no trail wash).
  fade() { /* intentional no-op */ }

  runToEnd(maxSteps = Infinity) {
    this.reset();
    let n = 0;
    while (!this.done && n++ < maxSteps) this.step();
  }
}

// --- pure geometry helpers ---

// Keep the half-plane of `poly` closer to `keep` than to `other`.
function clipHalfPlane(poly, keep, other) {
  const mx = (keep[0] + other[0]) / 2;
  const my = (keep[1] + other[1]) / 2;
  const dx = other[0] - keep[0];
  const dy = other[1] - keep[1];
  const side = (p) => (p[0] - mx) * dx + (p[1] - my) * dy; // <= 0 means "keep" side
  const intersect = (a, b) => {
    const da = side(a);
    const db = side(b);
    const t = da / (da - db);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ain = side(a) <= 0;
    const bin = side(b) <= 0;
    if (ain) out.push(a);
    if (ain !== bin) out.push(intersect(a, b));
  }
  return out;
}

// Area-weighted polygon centroid; null for degenerate polygons.
function centroid(poly) {
  if (poly.length < 3) return null;
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-6) return null;
  return [cx / (6 * area), cy / (6 * area)];
}
```

- [ ] **Step 2: Sanity-check it loads (no syntax errors)**

Run: `node -e "import('./src/generators/voronoi.js').then(m => console.log(typeof m.Voronoi))"`
Expected: prints `function`.

- [ ] **Step 3: Commit**

```bash
git add src/generators/voronoi.js
git commit -m "feat: add deterministic Voronoi generator"
```

---

## Task 3: Register Voronoi + generator schemas

Wire Voronoi into the registry and expose a `schema` on each generator entry (spec §2.3), then strengthen the registry test.

**Files:**
- Modify: `src/generators/index.js`
- Test: `test/generators.test.js`

- [ ] **Step 1: Extend the registry test**

Replace the contents of `test/generators.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERATORS, getGenerator } from '../src/generators/index.js';
import { clampParams, defaultParams } from '../src/params.js';

test('every generator has a unique id, label, schema', () => {
  const ids = new Set();
  for (const gen of GENERATORS) {
    assert.equal(typeof gen.id, 'string');
    assert.equal(typeof gen.label, 'string');
    assert.equal(typeof gen.ctor, 'function');
    assert.equal(typeof gen.schema, 'object');
    assert.ok(!ids.has(gen.id), `duplicate id ${gen.id}`);
    ids.add(gen.id);
  }
});

test('both flow and voronoi are registered', () => {
  const ids = GENERATORS.map((g) => g.id).sort();
  assert.deepEqual(ids, ['flow', 'voronoi']);
});

test('getGenerator returns flow by default and falls back for unknown ids', () => {
  assert.equal(getGenerator('flow').id, 'flow');
  assert.equal(getGenerator('voronoi').id, 'voronoi');
  assert.equal(getGenerator('nope').id, 'flow');
});

test('every generator schema lists valid, in-range default params', () => {
  const defaults = defaultParams();
  for (const gen of GENERATORS) {
    for (const name of Object.keys(gen.schema)) {
      const spec = gen.schema[name];
      assert.ok(spec.min <= spec.default && spec.default <= spec.max,
        `${gen.id}.${name} default out of range`);
    }
  }
  // Defaults are stable under clamping (i.e. already valid).
  assert.deepEqual(clampParams(defaults), defaults);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/generators.test.js`
Expected: FAIL — voronoi not registered, `gen.schema` undefined.

- [ ] **Step 3: Update the registry**

Replace `src/generators/index.js`:

```js
// src/generators/index.js
import { FlowField } from './flowField.js';
import { Voronoi } from './voronoi.js';
import { PARAM_SCHEMA, GENERATOR_SLIDERS } from '../params.js';

// Build a generator's slider schema from the shared PARAM_SCHEMA.
function schemaFor(id) {
  return Object.fromEntries(GENERATOR_SLIDERS[id].map((n) => [n, PARAM_SCHEMA[n]]));
}

// Each entry exposes id/label/ctor/schema implementing the Generator interface.
export const GENERATORS = [
  { id: FlowField.id, label: FlowField.label, ctor: FlowField, schema: schemaFor('flow') },
  { id: Voronoi.id,   label: Voronoi.label,   ctor: Voronoi,   schema: schemaFor('voronoi') },
];

export function getGenerator(id) {
  return GENERATORS.find((gen) => gen.id === id) || GENERATORS[0];
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/generators.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/generators/index.js test/generators.test.js
git commit -m "feat: register Voronoi generator with schema in registry"
```

---

## Task 4: Dynamic generator sliders + browser-verify Voronoi

Make the slider panel show only the active generator's sliders, rebuilding on generator switch. Then verify Voronoi renders deterministically in the browser.

**Files:**
- Modify: `src/app.js`

- [ ] **Step 1: Import `GENERATOR_SLIDERS`**

In `src/app.js`, extend the `params.js` import:

```js
import {
  defaultParams, clampParams, decodeParams, encodeParams,
  PARAM_SCHEMA, SEED, randomSeedValue, MOTION_SCHEMA,
  GENERATOR_SLIDERS, randomizeParams,
} from './params.js';
```

- [ ] **Step 2: Add `refreshGeneratorSliders` and host element**

In `buildControls()`, replace the line that builds all `PARAM_SCHEMA` sliders:

```js
  for (const name in PARAM_SCHEMA) host.append(makeSlider(name, PARAM_SCHEMA[name]));
  host.append(makePaletteDropdown());
```

with a dedicated host + palette dropdown + dynamic build:

```js
  const genHost = document.createElement('div');
  genHost.id = 'generator-controls';
  host.append(genHost);
  host.append(makePaletteDropdown());
  refreshGeneratorSliders();
```

Add this function next to `refreshMotionSliders`:

```js
// Show only the active generator's sliders; rebuild on generator switch.
function refreshGeneratorSliders() {
  const host = document.getElementById('generator-controls');
  if (!host) return;
  host.innerHTML = '';
  for (const name of GENERATOR_SLIDERS[state.params.generator] || []) {
    host.append(makeSlider(name, PARAM_SCHEMA[name]));
  }
}
```

- [ ] **Step 3: Rebuild sliders when the generator changes**

In `buildControls`, update the generator dropdown handler:

```js
  const gen = makeSelectRow('generator', 'generator',
    GENERATORS.map((g) => ({ value: g.id, label: g.label })),
    state.params.generator, (v) => {
      state.params.generator = v;
      refreshGeneratorSliders();
      restart();
    });
```

- [ ] **Step 4: Start the dev server**

Run: `npm run dev` (leave running; serves `http://127.0.0.1:8000`).

- [ ] **Step 5: Browser-verify Voronoi**

With Playwright (wait on `domcontentloaded`, use `127.0.0.1`):
1. Navigate to `http://127.0.0.1:8000`.
2. Select **Voronoi** in the Generator dropdown.
3. Confirm the sliders change to `cellCount / relaxation / edgeWidth` and the canvas renders shard cells.
4. Confirm **determinism**: note the seed, navigate to `http://127.0.0.1:8000/#s=42&g=voronoi&m=still` directly, confirm the same image renders (same seed → same shards).
5. Switch back to Flow Field; confirm flow sliders + flow render return.
6. Assert `browser_console_messages` shows zero errors.

Expected: Voronoi renders, sliders swap, URL `g=voronoi` round-trips, no console errors.

- [ ] **Step 6: Commit**

```bash
git add src/app.js
git commit -m "feat: dynamic per-generator sliders; wire Voronoi into UI"
```

---

## Task 5: "Surprise me" button

A button that randomizes seed + the active generator's sliders + palette via the pure `randomizeParams`, then re-renders.

**Files:**
- Modify: `index.html`, `src/app.js`

- [ ] **Step 1: Add the button to the actions row**

In `index.html`, inside `<div class="actions …>`, after the `fs-btn` button:

```html
      <button id="fs-btn" class="btn">Fullscreen</button>
      <button id="surprise-btn" class="btn">Surprise me</button>
```

- [ ] **Step 2: Wire it**

In `src/app.js`, add:

```js
function wireSurprise() {
  document.getElementById('surprise-btn').addEventListener('click', () => {
    state.params = randomizeParams(state.params);
    syncControls();
    refreshGeneratorSliders();
    refreshMotionSliders();
    restart();
  });
}
```

Call it from `p.setup`, after `wireFullscreen();`:

```js
    wireFullscreen();
    wireSurprise();
```

- [ ] **Step 3: Browser-verify**

With the dev server running, via Playwright:
1. Navigate to `http://127.0.0.1:8000`.
2. Click **Surprise me** several times; confirm seed, sliders, and palette change and the canvas re-renders each time.
3. Confirm the URL hash updates (so a surprise is shareable).
4. Assert zero console errors.

Expected: each click produces a new composition; URL reflects it.

- [ ] **Step 4: Commit**

```bash
git add index.html src/app.js
git commit -m "feat: Surprise me randomizer button"
```

---

## Task 6: Favorites pure module

Add/remove/dedupe/cap logic over an injected storage object (spec §6, §7). Capacity-bounded to 50; most-recent-first.

**Files:**
- Create: `src/favorites.js`
- Test: `test/favorites.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/favorites.test.js`:

```js
// test/favorites.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readFavorites, addFavorite, removeFavorite, isFavorite, FAV_CAP,
} from '../src/favorites.js';

function fakeStorage(initial) {
  const m = new Map(initial ? Object.entries(initial) : []);
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
  };
}

test('empty / missing storage reads as empty array', () => {
  assert.deepEqual(readFavorites(fakeStorage()), []);
});

test('add stores most-recent-first and is idempotent (dedupe)', () => {
  const s = fakeStorage();
  addFavorite(s, '#a');
  addFavorite(s, '#b');
  addFavorite(s, '#a'); // moves #a to front, no duplicate
  assert.deepEqual(readFavorites(s), ['#a', '#b']);
});

test('isFavorite reflects membership', () => {
  const s = fakeStorage();
  addFavorite(s, '#x');
  assert.equal(isFavorite(s, '#x'), true);
  assert.equal(isFavorite(s, '#y'), false);
});

test('remove deletes the entry', () => {
  const s = fakeStorage();
  addFavorite(s, '#a');
  addFavorite(s, '#b');
  removeFavorite(s, '#a');
  assert.deepEqual(readFavorites(s), ['#b']);
});

test('capacity is bounded to FAV_CAP, dropping the oldest', () => {
  const s = fakeStorage();
  for (let i = 0; i < FAV_CAP + 10; i++) addFavorite(s, `#${i}`);
  const list = readFavorites(s);
  assert.equal(list.length, FAV_CAP);
  assert.equal(list[0], `#${FAV_CAP + 9}`); // newest first
  assert.ok(!list.includes('#0'));          // oldest dropped
});

test('corrupt storage is treated as empty', () => {
  const s = fakeStorage({ 'gag:favorites': 'not json' });
  assert.deepEqual(readFavorites(s), []);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/favorites.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/favorites.js`:

```js
// src/favorites.js
// Pure favorites logic over an injected storage object (localStorage in the
// browser, a fake Map in tests). Stores an array of param-hash strings,
// most-recent-first, capped at FAV_CAP.
export const FAV_KEY = 'gag:favorites';
export const FAV_CAP = 50;

export function readFavorites(storage) {
  try {
    const arr = JSON.parse(storage.getItem(FAV_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((h) => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

function write(storage, list) {
  storage.setItem(FAV_KEY, JSON.stringify(list));
  return list;
}

export function addFavorite(storage, hash) {
  const list = readFavorites(storage);
  const next = [hash, ...list.filter((h) => h !== hash)].slice(0, FAV_CAP);
  return write(storage, next);
}

export function removeFavorite(storage, hash) {
  return write(storage, readFavorites(storage).filter((h) => h !== hash));
}

export function isFavorite(storage, hash) {
  return readFavorites(storage).includes(hash);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/favorites.test.js`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/favorites.js test/favorites.test.js
git commit -m "feat: pure favorites module (add/remove/dedupe/cap)"
```

---

## Task 7: Favorites UI (star button + strip)

A "Favorite" toggle for the current composition and a "Favorites" strip (mirroring the gallery) that loads on click. Thumbnails render with the composition's own generator.

**Files:**
- Modify: `index.html`, `src/app.js`, `style.css`

- [ ] **Step 1: HTML — button + strip section**

In `index.html`, add the star button after `surprise-btn`:

```html
      <button id="surprise-btn" class="btn">Surprise me</button>
      <button id="fav-btn" class="btn" aria-pressed="false">☆ Favorite</button>
```

Add a Favorites section immediately before the `<section class="gallery">`:

```html
    <section class="favorites" id="favorites-section" hidden>
      <h2>Favorites</h2>
      <div id="favorites-strip"></div>
    </section>
    <section class="gallery">
```

- [ ] **Step 2: CSS — reuse the gallery strip layout**

In `style.css`, append (mirrors the existing `#gallery-strip` rules — find that selector and reuse its grid/scroll properties; if `#gallery-strip` uses a class, add `#favorites-strip` to the same rule instead):

```css
#favorites-strip {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding-bottom: 8px;
}
```

> If `#gallery-strip` already has shared layout via a class, add `#favorites-strip` to that rule and skip the duplicate. Keep `.thumb`/`.frame` styles shared — the favorite cards reuse them.

- [ ] **Step 3: app.js — imports + helpers**

In `src/app.js` add imports:

```js
import { readFavorites, addFavorite, removeFavorite, isFavorite } from './favorites.js';
import { getGenerator } from './generators/index.js';
```

Add helpers:

```js
function currentHash() {
  return encodeParams(state.params);
}

function refreshFavButton() {
  const btn = document.getElementById('fav-btn');
  if (!btn) return;
  const on = isFavorite(localStorage, currentHash());
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '★ Favorited' : '☆ Favorite';
}

function loadComposition(params) {
  state.params = params;
  syncControls();
  refreshGeneratorSliders();
  refreshMotionSliders();
  restart();
}

function renderFavThumb(p, params) {
  const Gen = getGenerator(params.generator).ctor;
  const g = p.createGraphics(200, 200);
  const field = new Gen(g, params);
  field.runToEnd(140); // cheap preview; flow caps at 140, voronoi ignores
  const src = g.elt.toDataURL('image/png');
  g.remove();
  return src;
}

function renderFavoritesStrip(p) {
  const section = document.getElementById('favorites-section');
  const strip = document.getElementById('favorites-strip');
  const list = readFavorites(localStorage);
  section.hidden = list.length === 0;
  strip.innerHTML = '';
  for (const hash of list) {
    const params = decodeParams(hash);
    const card = document.createElement('button');
    card.className = 'thumb';
    card.type = 'button';
    card.setAttribute('aria-label', 'Load favorite');
    const frame = document.createElement('div');
    frame.className = 'frame';
    const img = document.createElement('img');
    img.alt = 'favorite';
    img.src = renderFavThumb(p, params);
    frame.append(img);
    card.append(frame);
    card.addEventListener('click', () => { loadComposition(params); refreshFavButton(); });
    strip.append(card);
  }
}

function wireFavorites(p) {
  document.getElementById('fav-btn').addEventListener('click', () => {
    const h = currentHash();
    if (isFavorite(localStorage, h)) removeFavorite(localStorage, h);
    else addFavorite(localStorage, h);
    refreshFavButton();
    renderFavoritesStrip(p);
  });
  renderFavoritesStrip(p);
  refreshFavButton();
}
```

- [ ] **Step 4: Keep the star in sync as params change**

In `restart()`, append a fav-button refresh:

```js
function restart() {
  writeUrl();
  state.engine.setParams(state.params);
  refreshFavButton();
}
```

> `refreshFavButton` guards on a missing element, so calling it before `wireFavorites` runs is safe.

- [ ] **Step 5: Replace the gallery onLoad with `loadComposition`, and wire favorites**

In `p.setup`, change the gallery init callback and add the favorites wiring (after `wireSurprise();`):

```js
    wireSurprise();
    wireFavorites(p);
    initGallery(p, (params) => loadComposition(params));
```

- [ ] **Step 6: Browser-verify**

With the dev server running, via Playwright:
1. Navigate to `http://127.0.0.1:8000`.
2. Click **☆ Favorite** → it becomes **★ Favorited**, and a Favorites strip appears with a thumbnail.
3. Click **Surprise me**, then favorite that one too → two thumbnails.
4. Reload the page → favorites persist (localStorage) and the strip re-renders.
5. Click a favorite thumbnail → the composition loads and the star shows **★ Favorited**.
6. Un-favorite → strip shrinks; when empty, the section hides.
7. Assert zero console errors.

Expected: favorites persist across reload, load on click, and the star reflects state.

- [ ] **Step 7: Commit**

```bash
git add index.html src/app.js style.css
git commit -m "feat: favorites star + persistent favorites strip"
```

---

## Task 8: Color-quantization pure module

Median-cut quantization: pixels in → palette hex array out. Deterministic (no random init), so it is unit-testable on fixed pixel arrays (spec §6, §7).

**Files:**
- Create: `src/quantize.js`
- Test: `test/quantize.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/quantize.test.js`:

```js
// test/quantize.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quantize } from '../src/quantize.js';

test('splits two obvious clusters into two colors', () => {
  // 4 black + 4 white pixels as [r,g,b] points.
  const pts = [];
  for (let i = 0; i < 4; i++) pts.push([0, 0, 0]);
  for (let i = 0; i < 4; i++) pts.push([255, 255, 255]);
  const out = quantize(pts, 2).sort();
  assert.deepEqual(out, ['#000000', '#ffffff']);
});

test('k=1 returns the overall average', () => {
  const out = quantize([[0, 0, 0], [255, 255, 255], [0, 0, 0], [255, 255, 255]], 1);
  assert.deepEqual(out, ['#808080']); // (0+255)/2 rounds to 128 = 0x80
});

test('accepts a flat RGBA Uint8 array', () => {
  const rgba = new Uint8ClampedArray([
    10, 20, 30, 255,
    10, 20, 30, 255,
    200, 210, 220, 255,
    200, 210, 220, 255,
  ]);
  const out = quantize(rgba, 2).sort();
  assert.deepEqual(out, ['#0a141e', '#c8d2dc']);
});

test('empty input yields empty palette', () => {
  assert.deepEqual(quantize([], 5), []);
});

test('fewer distinct pixels than k does not throw and returns <= k colors', () => {
  const out = quantize([[1, 2, 3]], 5);
  assert.ok(out.length >= 1 && out.length <= 5);
  assert.equal(out[0], '#010203');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/quantize.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/quantize.js`:

```js
// src/quantize.js
// Pure, deterministic median-cut color quantization.
// Input: array of [r,g,b] points OR a flat RGBA array (length % 4 === 0).
// Output: up to k lowercase hex color strings.
export function quantize(pixels, k = 5) {
  const points = toPoints(pixels);
  if (points.length === 0) return [];

  let buckets = [points];
  while (buckets.length < k) {
    let bi = -1;
    let best = -1;
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i].length < 2) continue;
      const r = channelRange(buckets[i]).range;
      if (r > best) { best = r; bi = i; }
    }
    if (bi === -1) break; // nothing left to split
    const { channel } = channelRange(buckets[bi]);
    const sorted = buckets[bi].slice().sort((a, b) => a[channel] - b[channel]);
    const mid = sorted.length >> 1;
    buckets.splice(bi, 1, sorted.slice(0, mid), sorted.slice(mid));
  }
  return buckets.map((b) => toHex(average(b)));
}

function toPoints(pixels) {
  if (pixels.length && Array.isArray(pixels[0])) {
    return pixels.map((p) => [p[0], p[1], p[2]]);
  }
  const out = [];
  for (let i = 0; i + 2 < pixels.length; i += 4) {
    out.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
  }
  return out;
}

// Widest color channel of a bucket and its range.
function channelRange(bucket) {
  const min = [255, 255, 255];
  const max = [0, 0, 0];
  for (const p of bucket) {
    for (let c = 0; c < 3; c++) {
      if (p[c] < min[c]) min[c] = p[c];
      if (p[c] > max[c]) max[c] = p[c];
    }
  }
  let channel = 0;
  let range = -1;
  for (let c = 0; c < 3; c++) {
    const r = max[c] - min[c];
    if (r > range) { range = r; channel = c; }
  }
  return { channel, range };
}

function average(bucket) {
  const sum = [0, 0, 0];
  for (const p of bucket) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; }
  const n = bucket.length || 1;
  return [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)];
}

function toHex([r, g, b]) {
  const h = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/quantize.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/quantize.js test/quantize.test.js
git commit -m "feat: pure median-cut color quantization module"
```

---

## Task 9: Custom-palette persistence + registry

Let palettes.js resolve custom palettes by id (≥ 1000) without disturbing the built-in modulo indexing (the strict-equality tests in `palettes.test.js` must keep passing). Add a pure `paletteStore.js` for localStorage persistence.

**Files:**
- Modify: `src/palettes.js`
- Create: `src/paletteStore.js`
- Test: `test/palettes.test.js` (append), `test/paletteStore.test.js` (create)

- [ ] **Step 1: Write the failing tests**

Append to `test/palettes.test.js`:

```js
import { CUSTOM_BASE, setCustomPalettes, allPalettes } from '../src/palettes.js';

test('built-in modulo indexing is unchanged when no customs registered', () => {
  setCustomPalettes([]);
  const n = PALETTES.length;
  assert.equal(getPalette(0), PALETTES[0]);
  assert.equal(getPalette(n), PALETTES[0]);
  assert.equal(getPalette(-1), PALETTES[n - 1]);
});

test('custom palettes resolve by id >= CUSTOM_BASE', () => {
  const custom = { id: CUSTOM_BASE, name: 'Mine', bg: '#000000', colors: ['#fff', '#f00'] };
  setCustomPalettes([custom]);
  assert.equal(getPalette(CUSTOM_BASE), custom);
  assert.equal(allPalettes().length, PALETTES.length + 1);
  // Unknown custom id falls back to a built-in via modulo (no throw).
  assert.equal(getPalette(CUSTOM_BASE + 99), PALETTES[0]);
  setCustomPalettes([]); // reset for other tests
});
```

Create `test/paletteStore.test.js`:

```js
// test/paletteStore.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readCustomPalettes, addCustomPalette, nextCustomId,
} from '../src/paletteStore.js';
import { CUSTOM_BASE } from '../src/palettes.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
  };
}

test('empty storage reads empty', () => {
  assert.deepEqual(readCustomPalettes(fakeStorage()), []);
});

test('add assigns incrementing ids from CUSTOM_BASE and persists', () => {
  const s = fakeStorage();
  const a = addCustomPalette(s, { name: 'A', bg: '#000', colors: ['#fff', '#f00'] });
  const b = addCustomPalette(s, { name: 'B', bg: '#111', colors: ['#0f0', '#00f'] });
  assert.equal(a.id, CUSTOM_BASE);
  assert.equal(b.id, CUSTOM_BASE + 1);
  assert.equal(readCustomPalettes(s).length, 2);
});

test('nextCustomId is one past the max existing id', () => {
  assert.equal(nextCustomId([]), CUSTOM_BASE);
  assert.equal(nextCustomId([{ id: CUSTOM_BASE + 5 }]), CUSTOM_BASE + 6);
});

test('invalid palettes are filtered on read', () => {
  const s = fakeStorage();
  s.setItem('gag:palettes', JSON.stringify([
    { id: CUSTOM_BASE, name: 'ok', bg: '#000', colors: ['#fff', '#f00'] },
    { id: CUSTOM_BASE + 1, name: 'bad', colors: ['#fff'] }, // too few colors, no bg
  ]));
  assert.equal(readCustomPalettes(s).length, 1);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/palettes.test.js test/paletteStore.test.js`
Expected: FAIL — `CUSTOM_BASE`/`setCustomPalettes`/`allPalettes` and `paletteStore.js` missing.

- [ ] **Step 3: Implement palettes.js custom support**

Replace `src/palettes.js`:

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

// Custom palettes (from the editor) use ids at/above this base, keeping the
// built-in 0..7 indices — and their modulo wrap — untouched.
export const CUSTOM_BASE = 1000;
let CUSTOM = [];

export function setCustomPalettes(list) {
  CUSTOM = Array.isArray(list) ? list.slice() : [];
}

export function getCustomPalettes() {
  return CUSTOM.slice();
}

export function allPalettes() {
  return [...PALETTES, ...CUSTOM];
}

export function getPalette(id) {
  const n = Number(id);
  if (n >= CUSTOM_BASE) {
    const found = CUSTOM.find((p) => p.id === n);
    if (found) return found;
    // fall through to a built-in if the custom id isn't registered
  }
  const len = PALETTES.length;
  const idx = ((Math.trunc(n || 0) % len) + len) % len;
  return PALETTES[idx];
}
```

- [ ] **Step 4: Implement paletteStore.js**

Create `src/paletteStore.js`:

```js
// src/paletteStore.js
// Pure persistence for custom palettes over an injected storage object.
import { CUSTOM_BASE } from './palettes.js';

export const PAL_KEY = 'gag:palettes';

function valid(p) {
  return p && Number.isFinite(p.id) && typeof p.bg === 'string'
    && Array.isArray(p.colors) && p.colors.length >= 2;
}

export function readCustomPalettes(storage) {
  try {
    const arr = JSON.parse(storage.getItem(PAL_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter(valid) : [];
  } catch {
    return [];
  }
}

export function writeCustomPalettes(storage, list) {
  storage.setItem(PAL_KEY, JSON.stringify(list));
  return list;
}

export function nextCustomId(list) {
  return list.reduce((m, p) => Math.max(m, p.id), CUSTOM_BASE - 1) + 1;
}

export function addCustomPalette(storage, palette) {
  const list = readCustomPalettes(storage);
  const id = nextCustomId(list);
  const entry = { id, name: palette.name || 'Custom', bg: palette.bg, colors: palette.colors };
  const next = [...list, entry];
  writeCustomPalettes(storage, next);
  return { id, list: next };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `node --test test/palettes.test.js test/paletteStore.test.js`
Expected: PASS. Then `npm test` — full suite green.

- [ ] **Step 6: Commit**

```bash
git add src/palettes.js src/paletteStore.js test/palettes.test.js test/paletteStore.test.js
git commit -m "feat: custom-palette registry + pure persistence store"
```

---

## Task 10: Palette editor UI (edit + extract-from-image)

A panel to edit the active palette's bg + colors, extract a palette from an uploaded image (via the pure quantizer on a downscaled 2D canvas — no p5, no library), save as a custom palette, and select it. The palette dropdown is rebuilt to include customs.

**Files:**
- Modify: `index.html`, `src/app.js`, `style.css`

- [ ] **Step 1: HTML — trigger button + panel**

In `index.html`, add a trigger in the actions row after `fav-btn`:

```html
      <button id="fav-btn" class="btn" aria-pressed="false">☆ Favorite</button>
      <button id="palette-btn" class="btn">Palette…</button>
```

Add the panel right after the export panel (`</div>` that closes `#export-panel`):

```html
    <div id="palette-panel" class="export-panel" hidden>
      <label>Name
        <input id="pal-name" type="text" aria-label="palette name" />
      </label>
      <label>Background
        <input id="pal-bg" type="color" aria-label="palette background" />
      </label>
      <div id="pal-colors" class="pal-colors" aria-label="palette colors"></div>
      <label>Extract from image
        <input id="pal-image" type="file" accept="image/*" aria-label="extract palette from image" />
      </label>
      <button id="pal-save" class="btn">Save as custom palette</button>
      <span id="pal-status" role="status" aria-live="polite"></span>
    </div>
```

- [ ] **Step 2: CSS**

Append to `style.css`:

```css
.pal-colors { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
.pal-colors input[type="color"] { width: 36px; height: 36px; padding: 0; border: none; background: none; }
```

- [ ] **Step 3: app.js — imports**

Add to `src/app.js`:

```js
import { allPalettes, getPalette, setCustomPalettes } from './palettes.js';
import { readCustomPalettes, addCustomPalette } from './paletteStore.js';
import { quantize } from './quantize.js';
```

> `PALETTES` is already imported in app.js — keep that import; just add the names above (do not duplicate `PALETTES`).

- [ ] **Step 4: app.js — load customs at startup + rebuildable dropdown**

Add helpers:

```js
function loadCustomPalettes() {
  setCustomPalettes(readCustomPalettes(localStorage));
}

// Rebuild the palette <select> to include built-ins (value = index) and
// customs (value = their id). Safe to call any time.
function rebuildPaletteDropdown() {
  const select = inputs.paletteId && inputs.paletteId.input;
  if (!select) return;
  const cur = state.params.paletteId;
  select.innerHTML = '';
  allPalettes().forEach((pal, i) => {
    const opt = document.createElement('option');
    opt.value = i < PALETTES.length ? i : pal.id;
    opt.textContent = pal.name;
    select.append(opt);
  });
  select.value = cur;
}
```

In `makePaletteDropdown()`, replace the manual `PALETTES.forEach(...)` option-building loop with built-in + custom options. The simplest change: after appending the dropdown to `inputs.paletteId`, call `rebuildPaletteDropdown()`. Concretely, replace the body that builds options:

```js
  PALETTES.forEach((p, i) => {
    const opt = document.createElement('option');
    opt.value = i; opt.textContent = p.name;
    select.append(opt);
  });
  select.value = state.params.paletteId;
```

with:

```js
  inputs.paletteId = { input: select }; // register early so rebuild can find it
  rebuildPaletteDropdown();
```

and remove the now-duplicate `inputs.paletteId = { input: select };` line later in that function (keep a single registration). Ensure the `change` handler still sets `state.params.paletteId = +select.value;` and calls `restart()`.

- [ ] **Step 5: app.js — the editor itself**

```js
function addColorInput(host, value) {
  const inp = document.createElement('input');
  inp.type = 'color';
  inp.value = normalizeHex(value);
  host.append(inp);
}

// <input type=color> requires #rrggbb; expand #rgb and default unknowns.
function normalizeHex(c) {
  if (typeof c !== 'string') return '#000000';
  let s = c.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    s = '#' + s.slice(1).split('').map((ch) => ch + ch).join('');
  }
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : '#000000';
}

// Downscale an uploaded image to 64x64 on a plain 2D canvas and quantize.
function extractFromImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const px = ctx.getImageData(0, 0, 64, 64).data;
      URL.revokeObjectURL(url);
      resolve(quantize(px, 5));
    };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

function loadActiveIntoEditor() {
  const pal = getPalette(state.params.paletteId);
  document.getElementById('pal-bg').value = normalizeHex(pal.bg);
  const nameInput = document.getElementById('pal-name');
  nameInput.value = pal.id >= 1000 ? pal.name : `Custom ${pal.name}`;
  const colorsHost = document.getElementById('pal-colors');
  colorsHost.innerHTML = '';
  pal.colors.forEach((c) => addColorInput(colorsHost, c));
}

function wirePaletteEditor() {
  const trigger = document.getElementById('palette-btn');
  const panel = document.getElementById('palette-panel');
  const status = document.getElementById('pal-status');
  const colorsHost = document.getElementById('pal-colors');

  trigger.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) loadActiveIntoEditor();
  });

  document.getElementById('pal-image').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    status.textContent = 'Extracting…';
    try {
      const colors = await extractFromImage(file);
      colorsHost.innerHTML = '';
      colors.forEach((c) => addColorInput(colorsHost, c));
      status.textContent = `Extracted ${colors.length} colors`;
    } catch {
      status.textContent = 'Could not read that image';
    }
  });

  document.getElementById('pal-save').addEventListener('click', () => {
    const colors = [...colorsHost.querySelectorAll('input')].map((i) => i.value);
    if (colors.length < 2) { status.textContent = 'Need at least 2 colors'; return; }
    const palette = {
      name: document.getElementById('pal-name').value || 'Custom',
      bg: document.getElementById('pal-bg').value,
      colors,
    };
    const { id } = addCustomPalette(localStorage, palette);
    setCustomPalettes(readCustomPalettes(localStorage));
    state.params.paletteId = id;
    rebuildPaletteDropdown();
    if (inputs.paletteId) inputs.paletteId.input.value = id;
    status.textContent = 'Saved';
    restart();
  });
}
```

- [ ] **Step 6: app.js — call the new setup in `p.setup`**

Load customs **before** building controls (so the dropdown includes them), and wire the editor after. In `p.setup`:

```js
    applyReducedMotionDefault();
    loadCustomPalettes();
    state.engine = new Renderer(p, state.params);
    buildControls();
    syncControls();
    wireShare();
    buildExportPanel();
    wireExportPanel();
    wireFullscreen();
    wireSurprise();
    wirePaletteEditor();
    wireFavorites(p);
    initGallery(p, (params) => loadComposition(params));
```

- [ ] **Step 7: Browser-verify**

With the dev server running, via Playwright:
1. Navigate to `http://127.0.0.1:8000`.
2. Click **Palette…** → panel opens pre-filled with the active palette's bg + color swatches.
3. Change a color swatch and **Save as custom palette** → the new palette appears in the Palette dropdown, is selected, and the canvas re-renders with it.
4. Reload → custom palette persists in the dropdown (localStorage), and selecting it renders correctly.
5. Use **Extract from image**: upload any small image (e.g. write a temp PNG to the scratchpad and upload it via `browser_file_upload`) → swatches repopulate with extracted colors; Save → selectable.
6. Confirm determinism is intact for built-ins: load `#s=42&pal=0&g=flow&m=still` → unchanged render.
7. Assert zero console errors.

Expected: editor edits + image extraction produce persistent, selectable custom palettes; built-in determinism untouched.

- [ ] **Step 8: Commit**

```bash
git add index.html src/app.js style.css
git commit -m "feat: in-app palette editor with image color extraction"
```

---

## Task 11: Full-suite verification + final integration pass

- [ ] **Step 1: Run the complete test suite**

Run: `npm test`
Expected: all green (26 original + new: 3 randomize + 1 generators rewrite delta + 6 favorites + 5 quantize + 2 palettes + 4 paletteStore). Confirm `fail 0`.

- [ ] **Step 2: End-to-end browser smoke test**

With the dev server running, via Playwright, exercise all four features in one session and confirm zero console errors:
1. Switch generator Flow ↔ Voronoi; sliders swap; both render.
2. **Surprise me** a few times.
3. Favorite two compositions (one flow, one voronoi); reload; load each from the strip.
4. Open the palette editor, extract from an image, save, select the custom palette, reload, re-select.
5. Export an image (still) at one preset to confirm the export path still works with a custom palette + Voronoi.
6. Confirm a shared URL with `g=voronoi` reproduces its image.

- [ ] **Step 3: Update the spec status**

In `docs/superpowers/specs/2026-06-28-motion-export-expansion-design.md`, mark Phase 3 delivered (add a one-line note under §9 Phase 3, e.g. `Phase 3 — Expansion: ✅ delivered <date>`).

- [ ] **Step 4: Final commit**

```bash
git add docs/superpowers/specs/2026-06-28-motion-export-expansion-design.md
git commit -m "docs: mark Phase 3 expansion delivered"
```

---

## Self-review notes (for the implementer)

- **Determinism:** Voronoi seeds `randomSeed`/`noiseSeed` in `reset()`, uses no wall-clock time, and is in `GENERATOR_IDS` — URLs round-trip (verified in Task 4 step 5). `randomizeParams` is pure with an injectable rng.
- **No new libraries:** image extraction uses a plain 2D `<canvas>` + the pure `quantize.js`. No CDN, no `vendor/` addition needed.
- **Palette test safety:** custom ids start at `CUSTOM_BASE = 1000`; `getPalette` only intercepts ids ≥ 1000, so the existing strict-equality modulo tests (`getPalette(n) === PALETTES[0]`, etc.) keep passing.
- **Naming consistency:** `refreshGeneratorSliders`, `refreshMotionSliders`, `loadComposition`, `currentHash`, `refreshFavButton`, `rebuildPaletteDropdown`, `setCustomPalettes`, `readCustomPalettes`, `addCustomPalette`, `quantize`, `randomizeParams`, `GENERATOR_SLIDERS` are referenced identically across tasks.
- **Backward compatibility:** new params (`vc`/`vr`/`ve`) are absent from old URLs and default in via `clampParams`; `g=voronoi` is additive.
```
