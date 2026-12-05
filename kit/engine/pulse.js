// Shared helpers for beat-locked highlights (previously copy-pasted in CalendarStrip, PosterCard, PosterProcess).

/** Continuous sine modulation locked to the beat grid: 0 on the beat, 1 half a beat later. Pure function of the frame. */
export function sinePulse(globalFrame, offsetFrames, framesPerBeat) {
  const sinceOffset = globalFrame - offsetFrames;
  const phase = ((sinceOffset % framesPerBeat) + framesPerBeat) % framesPerBeat;
  const angle = (2 * Math.PI * phase) / framesPerBeat;
  return (1 - Math.cos(angle)) / 2;
}

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

/** Lighten a #RRGGBB colour towards white by t (0..1); returns an rgb() string. */
export function lighten(hex, t) {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${Math.round(r + (255 - r) * t)}, ${Math.round(g + (255 - g) * t)}, ${Math.round(b + (255 - b) * t)})`;
}
