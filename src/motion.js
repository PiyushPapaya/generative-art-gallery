// src/motion.js
// MotionMode strategies. Each receives the engine and advances one frame.
// Modes never read wall-clock time inside renderFrame so capture is deterministic.

const STILL_STEPS_PER_FRAME = 4; // matches the original draw loop cadence

const still = {
  id: 'still', label: 'Still', seekable: false,
  tick(engine) {
    const f = engine.field;
    if (f.done) { engine.p.noLoop(); return; }
    for (let i = 0; i < STILL_STEPS_PER_FRAME && !f.done; i++) f.step();
  },
};

const flow = {
  id: 'flow', label: 'Flowing', seekable: false,
  tick(engine) {
    const f = engine.field;
    f.fade(engine.params.fadeAmount); // dissolve old trails
    f.step();
    if (f.done) f.steps = 0; // never finish; keep flowing
  },
};

const replay = {
  id: 'replay', label: 'Replay', seekable: true,
  tick(engine) {
    const f = engine.field;
    if (f.done) f.reset();
    f.step();
  },
  // Deterministic render of frame N within one loop period.
  renderFrame(engine, frameIndex) {
    const f = engine.field;
    const into = frameIndex % f.period;
    f.reset();
    for (let i = 0; i <= into; i++) f.step();
  },
};

const breathe = {
  id: 'breathe', label: 'Breathing', seekable: true,
  // Re-render the field each frame with the noise z-axis advanced so lines sway.
  // Capped step budget keeps it interactive; it is a sway, not a full build.
  STEPS: 90,
  tick(engine) {
    engine.field.z = engine.frame * engine.params.breatheSpeed;
    this.renderAt(engine, this.STEPS);
  },
  renderFrame(engine, frameIndex) {
    // One full breathe loop = 2*PI of noise z travel.
    const period = Math.max(1, Math.round((Math.PI * 2) / engine.params.breatheSpeed));
    engine.field.z = (frameIndex % period) * engine.params.breatheSpeed;
    this.renderAt(engine, this.STEPS);
  },
  renderAt(engine, steps) {
    const f = engine.field;
    f.reset();
    for (let i = 0; i < steps; i++) f.step();
  },
  period(engine) {
    return Math.max(1, Math.round((Math.PI * 2) / engine.params.breatheSpeed));
  },
};

const parallax = {
  id: 'parallax', label: 'Parallax', seekable: false,
  tick(engine) {
    engine.renderParallax(); // engine owns the layer buffers + pointer offset
  },
};

export const MOTION_MODES = [still, flow, replay, breathe, parallax];

export function getMotion(id) {
  return MOTION_MODES.find((m) => m.id === id) || MOTION_MODES[0];
}
