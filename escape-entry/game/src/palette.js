// palette.js — cold gothic silhouette palette, five-step lightness, seeded grain
export const INK = '#0A0D14';       // near-black ground
export const SLATE = '#1C2333';     // cold wall slate
export const STEEL = '#3A5A8C';     // cold steel blue rim light
export const COPPER = '#E8A663';    // the one warm light: interactables
export const LAMP = '#FFD9A0';      // warm lamp core
export const DANGER = '#8C2F39';    // danger red
export const PARCHMENT = '#D9CBA8'; // clue card parchment
export const BLACK = '#000000';     // pure silhouette fill

// Five discrete lightness steps. Nothing in the game blends smoothly:
// every shade, cone band and vignette ring picks one of these alphas.
export const STEPS = [0.08, 0.18, 0.35, 0.6, 1.0];

export function stepAlpha(t) {
  const clamped = Math.max(0, Math.min(0.999, t));
  return STEPS[Math.floor(clamped * STEPS.length)];
}

// Deterministic RNG so screenshots and grain are reproducible.
export function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const FLOOR = '#151B28';     // floor, one step below the slate wall

// Full-frame 1px grain at native resolution, alpha 0.04. Never upscale a
// small tile: at 200% zoom there must be fine grain, no block boundaries.
export function makeGrainTile(width, height, seed) {
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = height;
  const ctx = tile.getContext('2d');
  const img = ctx.createImageData(width, height);
  const rng = makeRng(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const grey = Math.floor(rng() * 255);
    img.data[i] = grey;
    img.data[i + 1] = grey;
    img.data[i + 2] = grey;
    img.data[i + 3] = Math.round(0.04 * 255);
  }
  ctx.putImageData(img, 0, 0);
  return tile;
}

export function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}
