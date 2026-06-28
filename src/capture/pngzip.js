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

// opts: { p, params, generatorId, seekable, loopFrames, renderFrame, width, height, onProgress }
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
