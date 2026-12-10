// Used by the desk renderer and the shared inspection face inside raw cards and slabs.
export const FOIL_STOPS = [
  [0.36, '#d99db9', 0.44],
  [0.43, '#ffb678', 0.48],
  [0.48, '#fff0a6', 0.55],
  [0.53, '#a8e2af', 0.51],
  [0.59, '#93dfe4', 0.50],
  [0.64, '#93b7eb', 0.47],
  [0.69, '#c3a7e8', 0.47],
];

export const inspectionSpectrum = [
  'transparent 25%',
  ...FOIL_STOPS.map(([position, color, alpha]) =>
    color + Math.round(alpha * 255).toString(16).padStart(2, '0') + ' ' + position * 100 + '%'),
  'transparent 80%',
].join(', ');
