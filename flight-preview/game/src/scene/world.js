// World-space dressing: cloud banks that live at real coordinates
// over Ember Coast, so the chase camera projects them like terrain —
// they parallax past, tilt with the banked horizon and sort by depth
// instead of sliding across the screen as a painted backdrop.
import { seededHash } from '../terrain/ember-coast.js';

// Deterministic cloud clusters strung along the coast and over the
// ridge, each a handful of puffs with offsets in metres.
export function buildWorldClouds() {
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    const cx = -3600 + seededHash(i, 401) * 7200;
    const cz = 2400 - seededHash(i, 403) * 14200;
    const cy = 430 + seededHash(i, 407) * 620;
    const radius = 190 + seededHash(i, 409) * 330;
    const puffs = [];
    for (let p = 0; p < 6; p++) {
      puffs.push({
        ox: (seededHash(i * 7 + p, 411) - 0.5) * radius * 2.6,
        oy: (seededHash(i * 7 + p, 413) - 0.5) * radius * 0.42,
        oz: (seededHash(i * 7 + p, 417) - 0.5) * radius * 1.1,
        scale: 0.55 + seededHash(i * 7 + p, 419) * 0.75,
      });
    }
    clouds.push({ x: cx, y: cy, z: cz, radius, puffs, seed: i });
  }
  return clouds;
}

export const WORLD_CLOUDS = buildWorldClouds();
