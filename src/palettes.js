// src/palettes.js
export const PALETTES = [
  { name: 'Ember',    bg: '#0b0a0f', colors: ['#ff4e00', '#ec9f05', '#f5bb00', '#ff1d15', '#9e0059'] },
  { name: 'Aurora',   bg: '#04111a', colors: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#fee440'] },
  { name: 'Mono Ink', bg: '#0d0d0d', colors: ['#f2f2f2', '#bdbdbd', '#7a7a7a', '#4a4a4a', '#e0e0e0'] },
  { name: 'Sakura',   bg: '#1a0f14', colors: ['#ffb7c5', '#ff8fab', '#fb6f92', '#ffc2d1', '#ffe5ec'] },
  { name: 'Deep Sea', bg: '#02060a', colors: ['#012a4a', '#2a6f97', '#468faf', '#61a5c2', '#a9d6e5'] },
  { name: 'Solar',    bg: '#160d02', colors: ['#ffba08', '#faa307', '#f48c06', '#e85d04', '#dc2f02'] },
  { name: 'Vapor',    bg: '#0f0a1e', colors: ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96'] },
  { name: 'Forest',   bg: '#06120c', colors: ['#1b4332', '#2d6a4f', '#40916c', '#74c69d', '#b7e4c7'] },
];

export function getPalette(id) {
  const n = PALETTES.length;
  const idx = ((Math.trunc(Number(id) || 0) % n) + n) % n;
  return PALETTES[idx];
}
