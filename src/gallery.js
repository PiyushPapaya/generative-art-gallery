// src/gallery.js
import { PRESETS } from './presets.js';
import { clampParams } from './params.js';
import { FlowField } from './sketch.js';

const THUMB_SIZE = 240; // offscreen render size; displayed scaled-down

// Render each preset once into an offscreen p5.Graphics, cache as a data URL,
// and build clickable thumbnails. onLoad receives the clamped params object.
export function initGallery(p, onLoad) {
  const strip = document.getElementById('gallery-strip');
  strip.innerHTML = '';
  for (const preset of PRESETS) {
    const params = clampParams({ seed: preset.seed, ...preset.params });
    const g = p.createGraphics(THUMB_SIZE, THUMB_SIZE);
    const field = new FlowField(g, params);
    field.runToEnd();

    const card = document.createElement('button');
    card.className = 'thumb';
    card.type = 'button';
    card.setAttribute('aria-label', `Load preset ${preset.title}`);
    const frame = document.createElement('div');
    frame.className = 'frame';
    const img = document.createElement('img');
    img.src = g.elt.toDataURL('image/png');
    img.alt = preset.title;
    frame.append(img);
    const label = document.createElement('span');
    label.textContent = preset.title;
    card.append(frame, label);
    card.addEventListener('click', () => onLoad(params));
    strip.append(card);

    g.remove(); // free the offscreen buffer; the data URL is already captured
  }
}
