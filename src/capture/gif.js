// src/capture/gif.js
// Animated GIF export using gifenc. The encoder is vendored locally
// (vendor/gifenc.js) and lazy-loaded on first use, so there is no runtime
// third-party CDN fetch (supply-chain safe) and it works offline. Frames come
// from a renderFrame callback that draws frame i into a canvas we read pixels from.
import { MAX_GIF_FRAMES, MAX_GIF_DIM, planFrames, clampCaptureDim } from './plan.js';

const GIFENC_URL = new URL('../../vendor/gifenc.js', import.meta.url).href;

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
    await new Promise((r) => setTimeout(r, 0));
  }
  gif.finish();
  g.remove();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
