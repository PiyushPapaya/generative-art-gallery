// src/app.js
import { defaultParams } from './params.js';
import { FlowField } from './sketch.js';

const state = { params: defaultParams(), field: null, p: null };

const sketch = (p) => {
  p.setup = () => {
    const holder = document.getElementById('canvas-holder');
    const size = Math.min(holder.clientWidth || 600, 800);
    p.createCanvas(size, size).parent(holder);
    state.p = p;
    state.field = new FlowField(p, state.params);
  };
  p.draw = () => {
    if (state.field.done) { p.noLoop(); return; }
    for (let i = 0; i < 4 && !state.field.done; i++) state.field.step();
  };
};

new p5(sketch);
