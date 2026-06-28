// src/gallery.js
import { PRESETS } from './presets.js';
import { clampParams } from './params.js';
import { FlowField } from './sketch.js';

const THUMB_SIZE = 240; // offscreen render size; displayed scaled-down

// Thumbnails are previews, not the real artwork — render them cheaply so the
// gallery never blocks the page. Cap particles and steps; the full-fidelity
// version still renders when a preset is loaded into the main canvas.
const THUMB_PARTICLE_CAP = 1200;
const THUMB_STEPS = 140;

// Build all cards immediately (instant, no rendering), then render each
// thumbnail only when it scrolls into view — and yield to the browser between
// renders so the page stays responsive. This removes the on-load freeze.
export function initGallery(p, onLoad) {
  const strip = document.getElementById('gallery-strip');
  strip.innerHTML = '';

  const renderThumb = (preset, img) => {
    const params = clampParams({ seed: preset.seed, ...preset.params });
    const thumbParams = {
      ...params,
      particleCount: Math.min(params.particleCount, THUMB_PARTICLE_CAP),
    };
    const g = p.createGraphics(THUMB_SIZE, THUMB_SIZE);
    const field = new FlowField(g, thumbParams);
    field.runToEnd(THUMB_STEPS);
    img.src = g.elt.toDataURL('image/png');
    img.dataset.rendered = '1';
    g.remove(); // free the offscreen buffer; the data URL is already captured
  };

  // Render lazily as cards enter the viewport; fall back to eager render if
  // IntersectionObserver is unavailable.
  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries, obs) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const img = entry.target;
          obs.unobserve(img);
          // Defer to idle time so scrolling stays smooth.
          requestIdle(() => renderThumb(JSON.parse(img.dataset.preset), img));
        }
      }, { rootMargin: '200px' })
    : null;

  for (const preset of PRESETS) {
    const params = clampParams({ seed: preset.seed, ...preset.params });
    const card = document.createElement('button');
    card.className = 'thumb';
    card.type = 'button';
    card.setAttribute('aria-label', `Load preset ${preset.title}`);
    const frame = document.createElement('div');
    frame.className = 'frame';
    const img = document.createElement('img');
    img.alt = preset.title;
    img.loading = 'lazy';
    img.dataset.preset = JSON.stringify(preset);
    frame.append(img);
    const label = document.createElement('span');
    label.textContent = preset.title;
    card.append(frame, label);
    card.addEventListener('click', () => onLoad(params));
    strip.append(card);

    if (observer) observer.observe(img);
    else requestIdle(() => renderThumb(preset, img));
  }
}

// Prefer requestIdleCallback; fall back to a macrotask so we always yield.
function requestIdle(fn) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 500 });
  else setTimeout(fn, 0);
}
