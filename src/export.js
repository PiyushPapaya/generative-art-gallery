// src/export.js
export const MIN_DIM = 256;
export const MAX_DIM = 7680;

export const SIZE_PRESETS = [
  { id: 'desktop1080', label: 'Desktop 1080p', w: 1920, h: 1080 },
  { id: '4k',          label: '4K',            w: 3840, h: 2160 },
  { id: 'phone',       label: 'Phone',         w: 1080, h: 2340 },
  { id: 'square',      label: 'Square',        w: 2048, h: 2048 },
  { id: 'ultrawide',   label: 'Ultrawide',     w: 3440, h: 1440 },
  { id: 'tablet',      label: 'Tablet',        w: 2048, h: 2732 },
];

function clampDim(v) {
  let n = Math.round(Number(v));
  if (!Number.isFinite(n)) n = MIN_DIM;
  return Math.max(MIN_DIM, Math.min(MAX_DIM, n));
}

export function clampSize(w, h) {
  return { w: clampDim(w), h: clampDim(h) };
}
