// src/app.js
import {
  defaultParams, clampParams, decodeParams, encodeParams,
  PARAM_SCHEMA, SEED, randomSeedValue,
} from './params.js';
import { PALETTES } from './palettes.js';
import { FlowField } from './sketch.js';
import { initGallery } from './gallery.js';

const state = { params: defaultParams(), field: null, p: null };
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
  state.field.setParams(state.params);
  state.p.loop();
}

function wireExport() {
  document.getElementById('export-btn').addEventListener('click', () => {
    state.p.saveCanvas(`flowfield-${state.params.seed}`, 'png');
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
    p.describe('Generative flow-field artwork rendered from the current seed and parameters.');
    state.p = p;
    state.params = window.location.hash
      ? decodeParams(window.location.hash)
      : defaultParams();
    state.field = new FlowField(p, state.params);
    buildControls();
    syncControls();
    wireShare();
    wireExport();
    initGallery(p, (params) => {
      state.params = params;
      syncControls();
      restart();
    });
  };
  p.draw = () => {
    if (state.field.done) { p.noLoop(); return; }
    for (let i = 0; i < 4 && !state.field.done; i++) state.field.step();
  };
  p.windowResized = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.resizeCanvas(size, size);
    state.field.setParams(state.params); // re-render at the new size (still deterministic)
    p.loop();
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
