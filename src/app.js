// src/app.js
import {
  defaultParams, clampParams, decodeParams, encodeParams,
  PARAM_SCHEMA, SEED, randomSeedValue, MOTION_SCHEMA,
} from './params.js';
import { PALETTES } from './palettes.js';
import { Renderer } from './engine.js';
import { initGallery } from './gallery.js';
import { GENERATORS } from './generators/index.js';
import { MOTION_MODES } from './motion.js';
import { recordWebM, webmSupported, downloadBlob } from './capture/webm.js';

const state = { params: defaultParams(), engine: null, p: null };
const inputs = {}; // name -> DOM element

// Re-trigger a one-shot CSS animation by removing the class, forcing a reflow,
// then re-adding it. Keeps delight touches replayable on every action.
function replayAnim(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // reflow
  el.classList.add(cls);
}

function writeUrl() {
  history.replaceState(null, '', encodeParams(state.params));
}

function restart() {
  writeUrl();
  state.engine.setParams(state.params);
}

function wireExport() {
  document.getElementById('export-btn').addEventListener('click', () => {
    const g = state.engine.renderToSize(state.p.width, state.p.height);
    state.p.saveCanvas(g, `flowfield-${state.params.seed}`, 'png');
    g.remove();
  });
}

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
    replayAnim(status, 'show');
    setTimeout(() => { status.textContent = ''; status.classList.remove('show'); }, 2000);
  });
}

function makeSlider(name, spec) {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  const text = document.createElement('span');
  const val = document.createElement('span');
  val.className = 'val';
  text.textContent = name;
  label.append(text, val);
  const input = document.createElement('input');
  input.type = 'range';
  input.min = spec.min; input.max = spec.max;
  input.step = spec.int ? 1 : 0.001;
  input.setAttribute('aria-label', name); // associate the visible label for AT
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

function makePaletteDropdown() {
  const wrap = document.createElement('div');
  wrap.className = 'ctl';
  const label = document.createElement('label');
  label.textContent = 'palette';
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'palette');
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
    replayAnim(code, 'flash');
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

// Push state.params back into every control (used by gallery/URL load later).
function syncControls() {
  for (const name in PARAM_SCHEMA) {
    if (inputs[name]) {
      inputs[name].input.value = state.params[name];
      if (inputs[name].val) inputs[name].val.textContent = state.params[name];
    }
  }
  if (inputs.paletteId) inputs.paletteId.input.value = state.params.paletteId;
  if (inputs.generator) inputs.generator.input.value = state.params.generator;
  if (inputs.motion) inputs.motion.input.value = state.params.motion;
  if (inputs.seed) inputs.seed.code.textContent = state.params.seed;
}

const sketch = (p) => {
  p.setup = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.createCanvas(size, size).parent(holder);
    p.describe('Generative flow-field artwork rendered from the current seed and parameters.');
    state.p = p;
    state.params = window.location.hash
      ? decodeParams(window.location.hash)
      : defaultParams();
    state.engine = new Renderer(p, state.params);
    buildControls();
    syncControls();
    wireShare();
    wireExport();
    wireWebM();
    initGallery(p, (params) => {
      state.params = params;
      syncControls();
      restart();
    });
  };
  p.draw = () => {
    state.engine.tick();
  };
  p.windowResized = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.resizeCanvas(size, size);
    state.engine.setParams(state.params); // re-render at the new size
  };
};

if (typeof p5 === 'undefined') {
  // p5 is loaded from a CDN; if a network/proxy/adblock blocks it, fail loudly
  // instead of leaving a silently-empty canvas + controls.
  const holder = document.getElementById('canvas-holder');
  if (holder) {
    const msg = document.createElement('p');
    msg.style.cssText = 'padding:24px;color:#9a9aa6;font-size:14px;line-height:1.5;';
    msg.textContent =
      'Could not load p5.js from the CDN. Check your network connection ' +
      '(or any ad/script blocker) and reload.';
    holder.append(msg);
  }
  console.error('p5.js failed to load — aborting sketch initialization.');
} else {
  new p5(sketch);
}
