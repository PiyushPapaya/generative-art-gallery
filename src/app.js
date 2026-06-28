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
import { exportGif } from './capture/gif.js';
import { exportPngZip } from './capture/pngzip.js';
import { SIZE_PRESETS, clampSize } from './export.js';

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

  if (!webmSupported()) {
    const opt = document.querySelector('#export-format option[value="webm"]');
    if (opt) { opt.disabled = true; opt.textContent = 'Animation (WebM — unsupported)'; }
  }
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
      await new Promise((r) => setTimeout(r, 0));
      const g = state.engine.renderToSize(w, h);
      state.p.saveCanvas(g, `flowfield-${state.params.seed}-${w}x${h}`, 'png');
      g.remove();
      progress.textContent = 'Saved';
    } else if (format === 'gif') {
      await runGifExport(w, h, progress);
    } else if (format === 'pngzip') {
      await runPngZipExport(w, h, progress);
    } else {
      await runWebMExport(w, h, progress);
    }
    setTimeout(() => { progress.textContent = ''; }, 1500);
  });
}

async function runWebMExport(w, h, progress) {
  if (!webmSupported()) { progress.textContent = 'WebM unsupported'; return; }
  const loopFrames = state.engine.loopLength();
  const seekable = state.engine.motion.seekable && loopFrames > 0;

  if (seekable) {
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
    state.p.noLoop();
    const blob = await recordWebM(state.p.canvas, {
      fps: 30, durationMs: 5000,
      onProgress: (x) => { progress.textContent = `Capturing ${Math.round(x * 100)}%`; },
    });
    downloadBlob(blob, `flowfield-${state.params.seed}.webm`);
    state.p.loop();
  }
}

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
    state.p.windowResized?.();
  });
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
    applyReducedMotionDefault();
    state.engine = new Renderer(p, state.params);
    buildControls();
    syncControls();
    wireShare();
    buildExportPanel();
    wireExportPanel();
    wireFullscreen();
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
    let size;
    if (document.fullscreenElement) {
      size = Math.min(window.innerWidth, window.innerHeight);
    } else {
      size = Math.min(holder.clientWidth || 600, 800);
    }
    p.resizeCanvas(size, size);
    state.engine.setParams(state.params);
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
