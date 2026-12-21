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

// Pre-rendered grain tile: sparse single pixels at stepped alphas.
export function makeGrainTile(seed) {
  const size = 256;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  const rng = makeRng(seed);
  for (let i = 0; i < 5200; i++) {
    const a = STEPS[Math.floor(rng() * 3)] * 0.5;
    ctx.fillStyle = rng() < 0.5
      ? `rgba(217,203,168,${a})`
      : `rgba(0,0,0,${a + 0.1})`;
    ctx.fillRect(Math.floor(rng() * size), Math.floor(rng() * size), 1, 1);
  }
  return tile;
}

export function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}
