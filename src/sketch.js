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

  // maxSteps lets cheap previews (e.g. gallery thumbnails) stop early.
  // Omit it to run the full deterministic budget.
  runToEnd(maxSteps = MAX_STEPS) {
    this.reset();
    const limit = Math.min(maxSteps, MAX_STEPS);
    while (this.steps < limit) this.step();
  }
}
