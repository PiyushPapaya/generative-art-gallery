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
      const tmp = { field, params: this.params, frame: frameIndex };
      this.motion.renderFrame(tmp, frameIndex);
    }
    return g;
  }
}
