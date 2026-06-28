// src/capture/plan.js
// Pure capacity guards for animated capture. No DOM, no p5 — unit-tested.

export const MAX_GIF_FRAMES = 60;   // GIFs balloon fast; keep them short
export const MAX_GIF_DIM = 720;     // longest side for GIF frames
export const MAX_ZIP_FRAMES = 120;  // PNG sequences are heavier but power-user

// Decide which frame indices to capture.
// seekable loops: sample evenly across [0, loopFrames) up to maxFrames.
// non-seekable: realtime capture of round(durationMs/1000*fps) frames, capped.
// Returns { indices: number[], realtime: boolean }.
export function planFrames({ seekable, loopFrames = 0, durationMs = 4000, fps = 30, maxFrames }) {
  if (seekable && loopFrames > 0) {
    if (loopFrames <= maxFrames) {
      return { indices: Array.from({ length: loopFrames }, (_, i) => i), realtime: false };
    }
    const step = loopFrames / maxFrames;
    const indices = [];
    for (let i = 0; i < maxFrames; i++) indices.push(Math.floor(i * step));
    return { indices, realtime: false };
  }
  const requested = Math.round((durationMs / 1000) * fps);
  const count = Math.max(1, Math.min(requested, maxFrames));
  return { indices: Array.from({ length: count }, (_, i) => i), realtime: true };
}

// Scale (w,h) so the longest side is <= maxDim, preserving aspect. Never upscales.
export function clampCaptureDim(w, h, maxDim) {
  const longest = Math.max(w, h);
  if (longest <= maxDim) return { w, h };
  const scale = maxDim / longest;
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}
