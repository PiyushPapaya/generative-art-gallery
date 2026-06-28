// src/generators/index.js
import { FlowField } from './flowField.js';

// Each entry exposes id/label/ctor implementing the Generator interface.
export const GENERATORS = [
  { id: FlowField.id, label: FlowField.label, ctor: FlowField },
];

export function getGenerator(id) {
  return GENERATORS.find((gen) => gen.id === id) || GENERATORS[0];
}
