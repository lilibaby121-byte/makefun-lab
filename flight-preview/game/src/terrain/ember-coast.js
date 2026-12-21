// Ember Coast terrain model: deterministic procedural coastline, cliffs,
// snow ridge, harbour city, pine forest and the home runway. No assets —
// every height and colour is generated from seeded noise, identical per run.
import { WORLD } from '../config.js';

// Small seeded hash so terrain and city lights are identical every run.
export function seededHash(x, z) {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = seededHash(xi, zi), b = seededHash(xi + 1, zi);
  const c = seededHash(xi, zi + 1), d = seededHash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function ridgeNoise(x, z) {
  return 1 - Math.abs(smoothNoise(x, z) * 2 - 1);
}

function fractalNoise(x, z) {
  return smoothNoise(x, z) * 0.55
    + smoothNoise(x * 2.3 + 13.7, z * 2.3 + 4.1) * 0.3
    + smoothNoise(x * 5.1 + 7.9, z * 5.1 + 21.3) * 0.15;
}

// The island is a long coastal spine: open sea to the west, a harbour bay
// and city on the shore, forested hills, sea cliffs, then the snow-capped
// Ember Ridge in the east. Shelves flatten the airfield and the city.
export function buildCoastalTerrainHeight(x, z) {
  const coastLine = -900 + Math.sin(z * 0.00035) * 700 + smoothNoise(z * 0.0004, 7.3) * 500;
  const inland = (x - coastLine) / 2600;                    // 0 at shore, 1 deep inland
  if (inland < -0.25) return -26 + smoothNoise(x * 0.001, z * 0.001) * 8; // open sea floor
  const shore = Math.max(0, Math.min(1, inland * 2.2));
  let h = shore * 40;
  h += Math.pow(Math.max(0, inland), 1.55) * 520;          // rising to the ridge
  h += Math.pow(ridgeNoise(x * 0.0005, z * 0.0005), 1.6) * 300 * shore; // sharp mountain folds
  h += fractalNoise(x * 0.0016, z * 0.0016) * 110 * shore; // rolling hill country
  h += smoothNoise(x * 0.011, z * 0.011) * 7;              // ground detail
  // A cliff band where the ridge meets the northern shore.
  const cliffBand = Math.exp(-(((z + 5600) / 900) ** 2)) * Math.max(0, inland) * 130;
  h += cliffBand * (0.6 + ridgeNoise(x * 0.0011, 3.3) * 0.7);
  // Flatten shelves for the home airfield and the harbour city.
  const airfield = Math.exp(-((x * x) / 900000 + ((z + 200) ** 2) / 2400000));
  h = h * (1 - airfield * 0.97) + 6 * airfield;
  const cityShelf = Math.exp(-(((x + 1150) ** 2) / 1700000 + ((z + 8200) ** 2) / 3800000));
  h = h * (1 - cityShelf * 0.92) + 14 * cityShelf;
  // Approach corridor: keep the final-approach path clear of rising ground.
  if (z > 300 && z < 1800 && Math.abs(x) < 460) {
    const corridor = (1 - Math.abs(x) / 460) * Math.min(1, (1800 - z) / 600);
    h = h * (1 - corridor * 0.97) + 5 * corridor * 0.97;
  }
  return h;
}

export const terrainHeight = buildCoastalTerrainHeight;

export function isWater(x, z) {
  return terrainHeight(x, z) < 3;
}

function mixColour(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Colour a terrain quad by altitude band, slope and seeded variation, so
// beaches foam, forests patch, cliffs stratify and snow caps the ridge.
export function terrainColour(height, slope, x, z, sunAmount) {
  const patch = fractalNoise(x * 0.004 + 31, z * 0.004 + 17);
  const jitter = 0.97 + seededHash(Math.round(x / 62), Math.round(z / 62)) * 0.06;
  let rgb;
  if (height < 1) rgb = mixColour([20, 88, 122], [40, 128, 160], Math.max(0, (height + 24) / 25) * 0.7 + patch * 0.12);
  else if (height < 5) rgb = [223, 246, 242];                       // foam line
  else if (height < 16) rgb = mixColour([232, 207, 154], [214, 186, 128], patch);
  else if (height < 210) {
    // Meadow and forest mosaic on the lowland shelf — large soft
    // patches, never a hard checkerboard of fields.
    const field = Math.floor(x / 560) + Math.floor(z / 560) * 7;
    rgb = seededHash(field, 61) > 0.78
      ? mixColour([138, 164, 94], [164, 178, 104], patch)
      : mixColour([84, 148, 86], [116, 172, 92], patch);
  }
  else if (height < 470) rgb = mixColour([47, 107, 70], [62, 122, 78], patch);
  else if (height < 680) {
    // Rock strata bands wrap the ridge shoulder like contour lines.
    const strata = Math.floor(height / 38) % 3;
    rgb = strata === 0 ? [124, 108, 96] : strata === 1 ? [104, 92, 86] : [88, 78, 76];
    rgb = mixColour(rgb, [140, 126, 112], patch * 0.35);
  }
  else {
    // Snowfield with blue shadow pockets and wind-scoured rock teeth.
    rgb = patch > 0.82 ? [168, 158, 150]
      : mixColour([214, 228, 242], [246, 249, 252], patch);
  }
  if (slope > 1.25 && height >= 14) {                                // cliff strata
    const band = Math.floor(height / 46) % 2;
    rgb = band ? [128, 104, 88] : [104, 88, 80];
  }
  const shade = height < 3 ? 0.94 + patch * 0.1 : Math.max(0.42, Math.min(1.2, sunAmount)) * jitter;
  return `rgb(${Math.min(255, rgb[0] * shade) | 0},${Math.min(255, rgb[1] * shade) | 0},${Math.min(255, rgb[2] * shade) | 0})`;
}

// Harbour city: a dense deterministic grid of lit towers on the city shelf,
// tallest at the waterfront core, with a harbour crane row along the quay.
export function buildHarbourCity() {
  const buildings = [];
  for (let i = 0; i < 430; i++) {
    const gx = -2050 + (i % 26) * 70 + seededHash(i, 3) * 30;
    const gz = -6950 - Math.floor(i / 26) * 150 - seededHash(i, 9) * 62;
    const core = Math.max(0, 1 - Math.hypot(gx + 1150, (gz + 8200) * 0.55) / 1500);
    const height = 30 + seededHash(i, 21) * 128 + core * core * 205;
    buildings.push({ x: gx, z: gz, width: 27 + seededHash(i, 5) * 28, height, seed: i });
  }
  return buildings;
}

// Fishing boats and a harbour ferry working the bay, wakes astern.
export function buildHarbourBoats() {
  const boats = [];
  for (let i = 0; i < 14; i++) {
    boats.push({
      x: -2350 + seededHash(i, 71) * 900,
      z: -2600 - seededHash(i, 73) * 5200,
      heading: seededHash(i, 79) * Math.PI * 2,
      length: 34 + seededHash(i, 83) * 42,
      seed: i,
    });
  }
  return boats;
}

// Wind turbines turning on the Ember Ridge shoulder — the coast's power.
export function buildRidgeWindTurbines() {
  const turbines = [];
  for (let i = 0; i < 9; i++) {
    const x = 1250 + i * 210 + seededHash(i, 89) * 90;
    const z = -3400 - i * 430;
    turbines.push({ x, z, ground: terrainHeight(x, z), height: 92, seed: i });
  }
  return turbines;
}

export function buildHarbourCranes() {
  const cranes = [];
  for (let i = 0; i < 6; i++) {
    cranes.push({ x: -1980 + seededHash(i, 51) * 120, z: -7200 - i * 340, height: 92 + seededHash(i, 53) * 26, seed: i });
  }
  return cranes;
}

export const LIGHTHOUSE = { x: -1520, z: -3350, height: 118 };

// Scattered pine trees on the forested slopes, drawn as dark cones.
export function pineTreesAround(cx, cz, count) {
  const trees = [];
  for (let i = 0; i < count; i++) {
    const x = cx + (seededHash(i, Math.round(cz / 500)) - 0.5) * 3800;
    const z = cz - seededHash(i, 77) * 4400;
    const h = terrainHeight(x, z);
    if (h > 24 && h < 340) trees.push({ x, z, height: h, size: 13 + seededHash(i, 31) * 13 });
  }
  return trees;
}

export const RUNWAY = {
  ...WORLD.runway,
  thresholdZ: WORLD.runway.length / 2,   // land heading north (-z) over this end
  touchdownZone: { zMin: -320, zMax: 260, halfWidth: 30 },
};

export function distanceToRunwayCentreline(x) {
  return Math.abs(x - RUNWAY.x);
}

// Ideal 3-degree glidepath height above the threshold at a given z.
export function glidepathHeightAt(z) {
  return 7 + Math.max(0, z - RUNWAY.thresholdZ) * 0.0524;
}
