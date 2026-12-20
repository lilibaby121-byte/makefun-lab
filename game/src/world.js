// Ember Coast world model: deterministic procedural terrain, a coastal city,
// the home runway and the ring course. No assets, everything is generated.
import { WORLD, RING_COURSE } from './config.js';

// Small seeded hash so terrain and city lights are identical every run.
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function ridgeNoise(x, z) {
  return 1 - Math.abs(smoothNoise(x, z) * 2 - 1);
}

// The island is a long coastal spine: sea to the west, a harbour city on the
// shore, forested hills, then the Ember Ridge mountains in the east.
export function terrainHeight(x, z) {
  const coastLine = -900 + Math.sin(z * 0.00035) * 700 + smoothNoise(z * 0.0004, 7.3) * 500;
  const inland = (x - coastLine) / 2600;                    // 0 at shore, 1 deep inland
  if (inland < -0.25) return -26 + smoothNoise(x * 0.001, z * 0.001) * 8; // open sea floor
  const shore = Math.max(0, Math.min(1, inland * 2.2));
  let h = shore * 46;
  h += Math.pow(Math.max(0, inland), 1.6) * 430;            // rising to the ridge
  h += ridgeNoise(x * 0.00055, z * 0.00055) * 185 * shore;  // mountain folds
  h += smoothNoise(x * 0.0022, z * 0.0022) * 64 * shore;    // rolling hills
  h += smoothNoise(x * 0.011, z * 0.011) * 7;               // ground detail
  // Flatten a shelf for the home airfield and harbour city.
  const airfield = Math.exp(-((x * x) / 900000 + ((z + 200) ** 2) / 2400000));
  h = h * (1 - airfield * 0.96) + 6 * airfield;
  const cityShelf = Math.exp(-(((x + 1150) ** 2) / 1600000 + ((z + 8200) ** 2) / 3600000));
  h = h * (1 - cityShelf * 0.9) + 14 * cityShelf;
  return h;
}

export function isWater(x, z) {
  return terrainHeight(x, z) < 3;
}

// Colour a terrain quad by altitude, slope and a little seeded variation.
export function terrainColour(height, slope, x, z, sunAmount) {
  const jitter = 0.92 + hash2(Math.round(x / 90), Math.round(z / 90)) * 0.16;
  let rgb;
  if (height < 3) rgb = [46, 138, 168];                     // shallow sea
  else if (height < 14) rgb = [232, 207, 154];              // sand
  else if (height < 150) rgb = [93, 156, 89];               // grass
  else if (height < 330) rgb = [47, 107, 70];               // forest
  else if (height < 560) rgb = [122, 106, 99];              // rock
  else rgb = [244, 247, 250];                               // snow caps
  if (slope > 0.85 && height >= 14) rgb = [110, 96, 90];    // cliffs read as rock
  const shade = Math.max(0.45, Math.min(1.18, sunAmount)) * jitter;
  return `rgb(${Math.min(255, rgb[0] * shade) | 0},${Math.min(255, rgb[1] * shade) | 0},${Math.min(255, rgb[2] * shade) | 0})`;
}

// Harbour city: a deterministic grid of lit towers near the fifth ring.
export function cityBuildings() {
  const buildings = [];
  for (let i = 0; i < 150; i++) {
    const gx = -1750 + (i % 15) * 95 + hash2(i, 3) * 40;
    const gz = -7300 - Math.floor(i / 15) * 150 - hash2(i, 9) * 60;
    const height = 42 + hash2(i, 21) * 150 * (1 - Math.abs(gx + 1150) / 1600);
    buildings.push({ x: gx, z: gz, width: 34 + hash2(i, 5) * 26, height: Math.max(26, height), seed: i });
  }
  return buildings;
}

// Scattered pine trees on the forested slopes, drawn as dark cones.
export function pineTreesAround(cx, cz, count) {
  const trees = [];
  for (let i = 0; i < count; i++) {
    const x = cx + (hash2(i, Math.round(cz / 500)) - 0.5) * 3600;
    const z = cz - hash2(i, 77) * 4200;
    const h = terrainHeight(x, z);
    if (h > 24 && h < 320) trees.push({ x, z, height: h, size: 13 + hash2(i, 31) * 12 });
  }
  return trees;
}

export function makeRingCourse() {
  return RING_COURSE.map((ring, index) => ({
    ...ring,
    index,
    passed: false,
    spin: index * 0.7,
  }));
}

export const RUNWAY = {
  ...WORLD.runway,
  thresholdZ: WORLD.runway.length / 2,   // land heading north (-z) over this end
  touchdownZone: { zMin: -320, zMax: 260, halfWidth: 30 },
};

export function distanceToRunwayCentreline(x) {
  return Math.abs(x - RUNWAY.x);
}
