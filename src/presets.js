// src/presets.js
// Each entry: { title, seed, params }. params holds the five slider values.
// All values must sit inside the ranges in params.js (enforced by tests).
export const PRESETS = [
  { title: 'First Light', seed: 42,     params: { particleCount: 2000, noiseScale: 0.006, stepSize: 2, trailOpacity: 12, paletteId: 0 } },
  { title: 'Tide',        seed: 1337,   params: { particleCount: 3500, noiseScale: 0.004, stepSize: 3, trailOpacity: 8,  paletteId: 4 } },
  { title: 'Static',      seed: 7,      params: { particleCount: 6000, noiseScale: 0.012, stepSize: 1, trailOpacity: 20, paletteId: 2 } },
  { title: 'Bloom',       seed: 314,    params: { particleCount: 2500, noiseScale: 0.008, stepSize: 2, trailOpacity: 10, paletteId: 3 } },
  { title: 'Solar Wind',  seed: 99,     params: { particleCount: 4000, noiseScale: 0.005, stepSize: 4, trailOpacity: 6,  paletteId: 5 } },
  { title: 'Neon Drift',  seed: 256,    params: { particleCount: 3000, noiseScale: 0.007, stepSize: 3, trailOpacity: 9,  paletteId: 6 } },
  { title: 'Undergrowth', seed: 2718,   params: { particleCount: 5000, noiseScale: 0.009, stepSize: 2, trailOpacity: 14, paletteId: 7 } },
  { title: 'Whisper',     seed: 161803, params: { particleCount: 1200, noiseScale: 0.003, stepSize: 5, trailOpacity: 5,  paletteId: 1 } },
  { title: 'Furnace',     seed: 808,    params: { particleCount: 7000, noiseScale: 0.011, stepSize: 2, trailOpacity: 16, paletteId: 0 } },
  { title: 'Glacier',     seed: 4096,   params: { particleCount: 3200, noiseScale: 0.006, stepSize: 3, trailOpacity: 7,  paletteId: 4 } },
  { title: 'Petals',      seed: 555,    params: { particleCount: 2800, noiseScale: 0.0045,stepSize: 2, trailOpacity: 11, paletteId: 3 } },
  { title: 'Voltage',     seed: 31415,  params: { particleCount: 4500, noiseScale: 0.015, stepSize: 1, trailOpacity: 22, paletteId: 6 } },
];
