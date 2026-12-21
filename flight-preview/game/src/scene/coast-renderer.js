// Scene renderer: low-sun dawn with hillshaded terrain, cloud shadows,
// a sun-glitter path on the sea and warm atmospheric fog; harbour city
// with cast shadows, cranes and lighthouse; canyon cargo gates and the
// offshore platform; the home runway with PAPI and approach lights;
// glowing sky-rings and the rim-lit Skimmer. All Canvas 2D, no assets.
import { PALETTE, WORLD, CARGO_PLATFORM } from '../config.js';
import { predictCargoImpact } from '../missions/cargo-drop.js';
import {
  terrainHeight, terrainColour, buildHarbourCity, buildHarbourCranes,
  buildHarbourBoats, buildRidgeWindTurbines,
  pineTreesAround, seededHash, RUNWAY, LIGHTHOUSE, glidepathHeightAt,
} from '../terrain/ember-coast.js';
import { createChaseCamera } from '../camera/chase-camera.js';
import { WORLD_CLOUDS } from './world.js';

const BUILDINGS = buildHarbourCity();
const CRANES = buildHarbourCranes();
const BOATS = buildHarbourBoats();
const TURBINES = buildRidgeWindTurbines();

export function createSceneRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0, dpr = 1, currentSunHeight = 0.5;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function drawDawnSky(time, sunHeight) {
    const night = sunHeight < 0.18; // dusk deepens into a night sortie
    const gradient = ctx.createLinearGradient(0, 0, 0, height * 0.74);
    if (night) {
      gradient.addColorStop(0, '#050d24');
      gradient.addColorStop(0.55, '#10264a');
      gradient.addColorStop(0.86, '#3a3a63');
      gradient.addColorStop(1, '#c96f4a'); // last ember band on the horizon
    } else {
      gradient.addColorStop(0, PALETTE.skyTop);
      gradient.addColorStop(0.52, PALETTE.skyMid);
      gradient.addColorStop(0.86, '#e9a06b');
      gradient.addColorStop(1, PALETTE.skyHorizon);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    if (night) { // stars come out and the moon takes the sun's watch
      for (let i = 0; i < 150; i++) {
        const sx = seededHash(i, 301) * width, sy = seededHash(i, 307) * height * 0.52;
        ctx.fillStyle = `rgba(255,255,255,${0.35 + seededHash(i, 311) * 0.6})`;
        ctx.beginPath();
        ctx.arc(sx, sy, seededHash(i, 313) > 0.9 ? 2.1 : 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      const moonX = width * 0.82, moonY = height * 0.16;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, height * 0.2);
      moonGlow.addColorStop(0, 'rgba(220,235,255,0.5)');
      moonGlow.addColorStop(1, 'rgba(220,235,255,0)');
      ctx.fillStyle = moonGlow;
      ctx.fillRect(0, 0, width, height * 0.6);
      ctx.fillStyle = '#eef4fb';
      ctx.beginPath(); ctx.arc(moonX, moonY, height * 0.032, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(160,180,205,0.55)';
      ctx.beginPath(); ctx.arc(moonX - height * 0.012, moonY - height * 0.008, height * 0.008, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(moonX + height * 0.014, moonY + height * 0.012, height * 0.006, 0, Math.PI * 2); ctx.fill();
    }
    const sunX = width * 0.80, sunY = height * (0.44 - sunHeight * 0.16);
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, height * 0.36);
    halo.addColorStop(0, 'rgba(255,232,170,0.95)');
    halo.addColorStop(0.16, 'rgba(255,196,116,0.5)');
    halo.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height * 0.78);
    // God-ray fan raking down-left from the low sun across the coast.
    for (let ray = 0; ray < 7; ray++) {
      const spread = (ray - 3) * 0.16;
      ctx.fillStyle = `rgba(255,214,150,${0.055 - Math.abs(ray - 3) * 0.008})`;
      ctx.beginPath();
      ctx.moveTo(sunX, sunY);
      ctx.lineTo(sunX - width * 0.85, sunY + height * (0.55 + spread));
      ctx.lineTo(sunX - width * 0.85, sunY + height * (0.63 + spread));
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(sunX, sunY, height * 0.03, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,236,190,0.85)';
    ctx.beginPath(); ctx.arc(sunX, sunY, height * 0.044, 0, Math.PI * 2); ctx.fill();

    // Aurora ribbons the Skimmer is named for.
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const y = height * (0.055 + band * 0.042)
          + Math.sin(x * 0.004 + time * 0.35 + band * 1.7) * height * 0.026;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${band === 1 ? '150,240,200' : '110,220,255'},${(night ? 0.42 : 0.19) - band * 0.05})`;
      ctx.lineWidth = height * (0.034 - band * 0.007);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

  }


  // World-space clouds: projected through the same camera as the
  // terrain, depth-sorted far-to-near, puffs aligned to the banked
  // horizon. Dawn-lit from below, ember-grey at night.
  function drawWorldClouds(camera, time, sunHeight) {
    const night = sunHeight < 0.18;
    const visible = [];
    for (const cloud of WORLD_CLOUDS) {
      const drift = Math.sin(time * 0.012 + cloud.seed * 1.7) * 60;
      const centre = camera.project({ x: cloud.x + drift, y: cloud.y, z: cloud.z });
      if (!centre || centre.depth > 9500) continue;
      if (centre.x < -width * 0.6 || centre.x > width * 1.6
        || centre.y < -height * 0.5 || centre.y > height * 1.1) continue;
      visible.push({ cloud, centre, drift });
    }
    visible.sort((a, b) => b.centre.depth - a.centre.depth);
    for (const { cloud, centre, drift } of visible) {
      const fog = Math.min(0.75, centre.depth / 9500);
      const baseAlpha = (night ? 0.34 : 0.62) * (1 - fog * 0.5);
      for (const puff of cloud.puffs) {
        const pt = camera.project({
          x: cloud.x + drift + puff.ox, y: cloud.y + puff.oy, z: cloud.z + puff.oz,
        });
        if (!pt) continue;
        const r = Math.max(3, cloud.radius * puff.scale * pt.scale);
        ctx.fillStyle = night
          ? `rgba(150,160,200,${baseAlpha * 0.8})`
          : `rgba(255,244,228,${baseAlpha})`;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, r * 1.9, r * 0.62, -camera.rollAngle, 0, Math.PI * 2);
        ctx.fill();
        // Warm underlight where the dawn catches the cloud base.
        ctx.fillStyle = night ? 'rgba(201,111,74,0.10)' : 'rgba(246,193,119,0.20)';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y + r * 0.3, r * 1.7, r * 0.3, -camera.rollAngle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Distant ridge lines: two silhouette crests sampled from the real
  // terrain far east and north, hazed by distance, so the coast has
  // a recognisable mountain spine on the horizon at any heading.
  function drawDistantRidges(camera) {
    const crests = [
      { from: { x: 2600, z: 2600 }, to: { x: 3400, z: -12500 }, alpha: 0.34 },
      { from: { x: -4200, z: -10800 }, to: { x: 3600, z: -12800 }, alpha: 0.26 },
    ];
    for (const crest of crests) {
      const points = [];
      for (let i = 0; i <= 42; i++) {
        const t = i / 42;
        const x = crest.from.x + (crest.to.x - crest.from.x) * t;
        const z = crest.from.z + (crest.to.z - crest.from.z) * t;
        const p = camera.project({ x, y: Math.max(60, terrainHeight(x, z)) + 130, z });
        if (p) points.push(p);
      }
      if (points.length < 3) continue;
      ctx.beginPath();
      points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.strokeStyle = currentSunHeight < 0.18
        ? `rgba(140,170,220,${crest.alpha})` : `rgba(90,120,165,${crest.alpha})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Snow glint along the crest where it catches the light.
      ctx.strokeStyle = `rgba(244,247,250,${crest.alpha * 0.55})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y - 2) : ctx.lineTo(p.x, p.y - 2));
      ctx.stroke();
    }
  }

  // Layered pine silhouette: 2-3 stacked canopy tiers, trunk and
  // branch strokes when near, colour and alpha fogged by distance so
  // far belts melt into the hillside instead of stamping on top.
  function drawPine(base, size, depth, seed) {
    const fog = Math.min(1, depth / 3000);
    const alpha = 1 - fog * 0.55;
    const mix = (dark, light) => Math.round(dark + (light - dark) * fog * 0.7);
    const tiers = size > 7 ? 3 : 2;
    if (depth < 1100 && size > 6) { // trunk + bare lower branches
      ctx.strokeStyle = `rgba(74,50,34,${alpha})`;
      ctx.lineWidth = Math.max(1, size * 0.09);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(base.x, base.y - size * 0.55);
      ctx.stroke();
      ctx.lineWidth = Math.max(0.7, size * 0.045);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - size * 0.34);
        ctx.lineTo(base.x + side * size * 0.34, base.y - size * 0.52);
        ctx.moveTo(base.x, base.y - size * 0.5);
        ctx.lineTo(base.x + side * size * 0.26, base.y - size * 0.66);
        ctx.stroke();
      }
    }
    for (let tier = 0; tier < tiers; tier++) {
      const t = tier / tiers;
      const tierW = size * (0.62 - t * 0.3);
      const tierBaseY = base.y - size * (0.18 + t * 1.05);
      const tierTopY = base.y - size * (1.05 + t * 1.15);
      const sway = Math.sin(seed * 3.1 + tier) * size * 0.03;
      ctx.fillStyle = `rgba(${mix(24, 120)},${mix(66, 140)},${mix(42, 130)},${alpha})`;
      ctx.beginPath();
      ctx.moveTo(base.x + sway, tierTopY);
      ctx.lineTo(base.x - tierW, tierBaseY);
      ctx.lineTo(base.x - tierW * 0.35, tierBaseY - size * 0.1);
      ctx.lineTo(base.x + tierW * 0.35, tierBaseY - size * 0.1);
      ctx.lineTo(base.x + tierW, tierBaseY);
      ctx.closePath(); ctx.fill();
      // Lit eastern edge of each tier.
      ctx.fillStyle = `rgba(${mix(90, 170)},${mix(160, 190)},${mix(110, 165)},${alpha * 0.45})`;
      ctx.beginPath();
      ctx.moveTo(base.x + sway, tierTopY);
      ctx.lineTo(base.x + tierW, tierBaseY);
      ctx.lineTo(base.x, tierBaseY);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawProceduralTerrain(camera, state, time) {
    const step = WORLD.terrainStep;
    const radius = WORLD.terrainRadius;
    const centreX = Math.round((state.x + Math.sin(state.heading) * 1750) / step) * step;
    const centreZ = Math.round((state.z - Math.cos(state.heading) * 1750) / step) * step;
    const heights = [];
    for (let j = -radius; j <= radius; j++) {
      const row = [];
      for (let i = -radius; i <= radius; i++) {
        row.push(terrainHeight(centreX + i * step, centreZ + j * step));
      }
      heights.push(row);
    }
    const quads = [];
    for (let j = 0; j < radius * 2; j++) {
      for (let i = 0; i < radius * 2; i++) {
        const x0 = centreX + (i - radius) * step, z0 = centreZ + (j - radius) * step;
        const corners = [
          { x: x0, y: Math.max(0, heights[j][i]), z: z0 },
          { x: x0 + step, y: Math.max(0, heights[j][i + 1]), z: z0 },
          { x: x0 + step, y: Math.max(0, heights[j + 1][i + 1]), z: z0 + step },
          { x: x0, y: Math.max(0, heights[j + 1][i]), z: z0 + step },
        ];
        const projected = corners.map((c) => camera.project(c));
        if (projected.some((p) => !p)) continue;
        const depth = projected.reduce((sum, p) => sum + p.depth, 0) / 4;
        if (depth > WORLD.viewDistance) continue;
        const avgHeight = (heights[j][i] + heights[j][i + 1] + heights[j + 1][i] + heights[j + 1][i + 1]) / 4;
        const slope = Math.abs(heights[j][i] - heights[j + 1][i + 1]) / step
          + Math.abs(heights[j][i + 1] - heights[j + 1][i]) / step;
        // Hillshade from the surface normal against a low western sun:
        // west faces catch gold, east faces fall into blue shadow, so
        // every fold of the ridge reads as volume, not flat colour.
        const dhdx = (heights[j][i + 1] - heights[j][i]) / step;
        const dhdz = (heights[j + 1][i] - heights[j][i]) / step;
        const invLen = 1 / Math.hypot(dhdx, 1, dhdz);
        const sunDot = (-dhdx * -0.72 + 0.42 + -dhdz * 0.3) * invLen;
        const sunAmount = 0.74 + Math.max(0, sunDot) * 0.58;
        // Drifting cloud shadows darken whole swathes of ground.
        const cloudField = Math.sin((x0 + time * 26) * 0.00042 + Math.sin(z0 * 0.00031) * 2.1)
          + Math.sin((z0 - time * 11) * 0.00055 + 1.7);
        const cloudShadow = avgHeight >= 3 && cloudField > 1.05
          ? Math.min(0.34, (cloudField - 1.05) * 0.42) : 0;
        quads.push({ projected, depth, colour: terrainColour(avgHeight, slope, x0, z0, sunAmount), water: avgHeight < 3, x0, z0, cloudShadow });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const quad of quads) {
      const fog = Math.min(0.7, quad.depth / WORLD.viewDistance);
      ctx.beginPath();
      quad.projected.forEach((p, index) => index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = quad.colour;
      ctx.fill();
      ctx.strokeStyle = quad.colour; // seal antialias seams between quads
      ctx.lineWidth = 1.1;
      ctx.stroke();
      if (quad.cloudShadow > 0.02) {
        ctx.fillStyle = `rgba(18,34,58,${quad.cloudShadow})`;
        ctx.fill();
      }
      if (fog > 0.04) { // haze swallows the far coast, warm at dawn, blue at night
        if (currentSunHeight < 0.18) {
          ctx.fillStyle = `rgba(16,32,66,${fog * 0.55})`;
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(238,196,158,${fog * 0.42})`;
          ctx.fill();
          ctx.fillStyle = `rgba(168,198,226,${fog * 0.30})`;
          ctx.fill();
        }
      }
      if (quad.water) {
        // Sun-glitter path: a bright broken column on the water under
        // the sun's azimuth, fading with distance, sparkles animated.
        const column = Math.exp(-(((quad.x0 + 2350) / 850) ** 2));
        const sparkle = 0.5 + 0.5 * Math.sin(time * 2.4 + quad.x0 * 0.005 + quad.z0 * 0.004);
        const glitter = column * (0.05 + 0.16 * sparkle) * Math.max(0, 1 - quad.depth / 5200);
        if (glitter > 0.015) {
          ctx.fillStyle = `rgba(255,226,170,${glitter})`;
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(223,246,242,0.035)';
        ctx.fill();
      }
    }
  }

  function drawHarbourCityAndForest(camera, state, time) {
    const sorted = BUILDINGS
      .map((b) => ({ b, base: camera.project({ x: b.x, y: 12, z: b.z }) }))
      .filter((item) => item.base && item.base.depth < 4800)
      .sort((a, b) => b.base.depth - a.base.depth);
    for (const { b, base } of sorted) {
      const top = camera.project({ x: b.x, y: 12 + b.height, z: b.z });
      if (!top) continue;
      const w = Math.max(2, b.width * base.scale);
      const side = Math.max(1.5, w * 0.34);
      const shade = 0.4 + seededHash(b.seed, 3) * 0.32;
      // Long dawn shadow thrown east across the street grid.
      const shadowTip = camera.project({ x: b.x + b.height * 1.15, y: 12, z: b.z + b.height * 0.34 });
      if (shadowTip) {
        ctx.fillStyle = 'rgba(10,22,40,0.34)';
        ctx.beginPath();
        ctx.moveTo(base.x - w / 2, base.y);
        ctx.lineTo(base.x + w / 2, base.y);
        ctx.lineTo(shadowTip.x + w / 2, shadowTip.y);
        ctx.lineTo(shadowTip.x - w / 2, shadowTip.y);
        ctx.closePath(); ctx.fill();
      }
      // Cool shadow side face; the front face catches warm sun.
      ctx.fillStyle = `rgb(${40 * shade + 20 | 0},${54 * shade + 28 | 0},${84 * shade + 40 | 0})`;
      ctx.beginPath();
      ctx.moveTo(base.x + w / 2, base.y);
      ctx.lineTo(base.x + w / 2 + side, base.y - side * 0.5);
      ctx.lineTo(base.x + w / 2 + side, top.y - side * 0.5);
      ctx.lineTo(base.x + w / 2, top.y);
      ctx.closePath(); ctx.fill();
      const litFace = ctx.createLinearGradient(base.x - w / 2, top.y, base.x + w / 2, base.y);
      litFace.addColorStop(0, `rgb(${118 * shade + 62 | 0},${104 * shade + 56 | 0},${104 * shade + 58 | 0})`);
      litFace.addColorStop(1, `rgb(${72 * shade + 40 | 0},${82 * shade + 44 | 0},${112 * shade + 52 | 0})`);
      ctx.fillStyle = litFace;
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      // Sunlit roof face caps the tower.
      ctx.fillStyle = `rgb(${150 * shade + 70 | 0},${158 * shade + 74 | 0},${172 * shade + 80 | 0})`;
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2, top.y);
      ctx.lineTo(base.x - w / 2 + side, top.y - side * 0.5);
      ctx.lineTo(base.x + w / 2 + side, top.y - side * 0.5);
      ctx.lineTo(base.x + w / 2, top.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,217,138,0.92)';
      const rows = Math.min(11, Math.max(2, Math.floor(b.height / 20)));
      const cols = Math.max(2, Math.floor(w / 7));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (seededHash(b.seed * 7 + r, c * 13) > 0.4) {
            ctx.fillStyle = seededHash(b.seed + r, c * 29) > 0.82
              ? 'rgba(190,230,255,0.95)' : 'rgba(255,217,138,0.92)';
            ctx.fillRect(base.x - w / 2 + (c + 0.5) * w / cols - 1, top.y + (r + 0.6) * (base.y - top.y) / rows, 2.1, 2.6);
          }
        }
      }
      if (b.height > 190) { // aviation beacon on the tallest towers
        ctx.fillStyle = `rgba(255,82,82,${0.55 + 0.45 * Math.sin(time * 3 + b.seed)})`;
        ctx.beginPath(); ctx.arc(base.x, top.y - 3, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Avenue light strips stitching the city grid together at dawn.
    ctx.fillStyle = 'rgba(255,196,110,0.85)';
    for (let avenue = 0; avenue < 7; avenue++) {
      for (let lamp = 0; lamp < 26; lamp++) {
        const p = camera.project({
          x: -1980 + avenue * 245, y: 15, z: -6920 - lamp * 118,
        });
        if (!p || p.depth > 4600) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, 1.9 * p.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let street = 0; street < 9; street++) {
      for (let lamp = 0; lamp < 22; lamp++) {
        const p = camera.project({
          x: -2040 + lamp * 88, y: 15, z: -7060 - street * 310,
        });
        if (!p || p.depth > 4600) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.9, 1.6 * p.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Container stacks on the quay: colour blocks under the cranes.
    const containerColours = ['#c8553d', '#2e7d9b', '#d9a441', '#4e7a51', '#7a5ea8'];
    for (let stack = 0; stack < 64; stack++) {
      const cxw = -2130 + seededHash(stack, 131) * 260;
      const czw = -7050 - seededHash(stack, 137) * 2300;
      const base = camera.project({ x: cxw, y: 10, z: czw });
      const top = camera.project({ x: cxw, y: 10 + 13 * (1 + Math.floor(seededHash(stack, 139) * 3)), z: czw });
      if (!base || !top || base.depth > 4400) continue;
      const w = Math.max(2, 30 * base.scale);
      ctx.fillStyle = containerColours[stack % containerColours.length];
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(base.x - w / 2, top.y, w, Math.max(1, (base.y - top.y) * 0.18));
    }
    // Harbour cranes along the quay.
    ctx.strokeStyle = 'rgba(38,54,72,0.9)';
    for (const crane of CRANES) {
      const base = camera.project({ x: crane.x, y: 8, z: crane.z });
      const top = camera.project({ x: crane.x, y: 8 + crane.height, z: crane.z });
      const jib = camera.project({ x: crane.x - 74, y: 8 + crane.height, z: crane.z });
      if (!base || !top || !jib || base.depth > 4200) continue;
      ctx.lineWidth = Math.max(1.4, 3.4 * base.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.lineTo(jib.x, jib.y);
      ctx.moveTo(top.x, top.y); ctx.lineTo(base.x + (jib.x - base.x) * -0.4, base.y);
      ctx.stroke();
    }
    // Lighthouse with a sweeping beam.
    const lhBase = camera.project({ x: LIGHTHOUSE.x, y: 4, z: LIGHTHOUSE.z });
    const lhTop = camera.project({ x: LIGHTHOUSE.x, y: LIGHTHOUSE.height, z: LIGHTHOUSE.z });
    if (lhBase && lhTop && lhBase.depth < 5200) {
      const w = Math.max(3, 15 * lhBase.scale);
      for (let band = 0; band < 4; band++) {
        ctx.fillStyle = band % 2 ? '#e86a4e' : '#f4f7fa';
        const y0 = lhBase.y - (lhBase.y - lhTop.y) * band / 4;
        const y1 = lhBase.y - (lhBase.y - lhTop.y) * (band + 1) / 4;
        ctx.fillRect(lhBase.x - w / 2, y1, w, y0 - y1);
      }
      const beamAngle = time * 0.7;
      ctx.fillStyle = 'rgba(255,240,190,0.20)';
      ctx.beginPath();
      ctx.moveTo(lhTop.x, lhTop.y);
      ctx.lineTo(lhTop.x + Math.cos(beamAngle) * width * 0.34, lhTop.y + Math.sin(beamAngle) * height * 0.1 - 14);
      ctx.lineTo(lhTop.x + Math.cos(beamAngle) * width * 0.34, lhTop.y + Math.sin(beamAngle) * height * 0.1 + 14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath(); ctx.arc(lhTop.x, lhTop.y, Math.max(2.4, 4.4 * lhBase.scale), 0, Math.PI * 2); ctx.fill();
    }
    for (const tree of pineTreesAround(state.x, state.z, 130)) {
      const base = camera.project({ x: tree.x, y: tree.height, z: tree.z });
      if (!base || base.depth > 2800) continue;
      const size = Math.min(26, tree.size * base.scale);
      if (size < 2) continue;
      drawPine(base, size, base.depth, tree.x * 0.01 + tree.z * 0.013);
    }
  }

  // Boats working the bay with foam wakes, turbines turning on the ridge:
  // the coast is inhabited, not a backdrop.
  function drawHarbourBoatsAndTurbines(camera, time) {
    for (const boat of BOATS) {
      const drift = Math.sin(time * 0.05 + boat.seed) * 26;
      const bow = camera.project({ x: boat.x + Math.sin(boat.heading) * boat.length / 2, y: 3, z: boat.z - Math.cos(boat.heading) * boat.length / 2 + drift });
      const stern = camera.project({ x: boat.x - Math.sin(boat.heading) * boat.length / 2, y: 3, z: boat.z + Math.cos(boat.heading) * boat.length / 2 + drift });
      if (!bow || !stern || bow.depth > 5200) continue;
      ctx.strokeStyle = 'rgba(223,246,242,0.5)';
      ctx.lineWidth = Math.max(1, 5 * stern.scale);
      ctx.beginPath();
      ctx.moveTo(stern.x, stern.y);
      ctx.lineTo(stern.x + (stern.x - bow.x) * 1.7, stern.y + (stern.y - bow.y) * 1.7 + 3);
      ctx.stroke();
      ctx.strokeStyle = boat.seed % 3 ? '#e86a4e' : '#f4f7fa';
      ctx.lineWidth = Math.max(1.6, 6.5 * bow.scale);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(stern.x, stern.y); ctx.lineTo(bow.x, bow.y); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    for (const turbine of TURBINES) {
      const base = camera.project({ x: turbine.x, y: turbine.ground, z: turbine.z });
      const hub = camera.project({ x: turbine.x, y: turbine.ground + turbine.height, z: turbine.z });
      if (!base || !hub || base.depth > 5600) continue;
      ctx.strokeStyle = 'rgba(238,244,248,0.92)';
      ctx.lineWidth = Math.max(1.2, 3.2 * base.scale);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
      const blade = Math.max(5, 44 * hub.scale);
      ctx.lineWidth = Math.max(1, 2.2 * hub.scale);
      for (let i = 0; i < 3; i++) {
        const angle = time * 1.15 + turbine.seed + i * Math.PI * 2 / 3;
        ctx.beginPath();
        ctx.moveTo(hub.x, hub.y);
        ctx.lineTo(hub.x + Math.cos(angle) * blade, hub.y + Math.sin(angle) * blade);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(hub.x, hub.y, Math.max(1.4, 2.6 * hub.scale), 0, Math.PI * 2); ctx.fill();
    }
  }

  // Low mist banks drifting over the bay and valley floor for depth.
  function drawCoastalMistBands(camera, state, time) {
    for (let i = 0; i < 9; i++) {
      const wx = state.x + (seededHash(i, 101) - 0.5) * 5200 + Math.sin(time * 0.03 + i) * 120;
      const wz = state.z - 900 - seededHash(i, 103) * 3400;
      const p = camera.project({ x: wx, y: 46 + seededHash(i, 107) * 70, z: wz });
      if (!p || p.depth > 5200) continue;
      const w = Math.min(width * 0.42, 620 * p.scale);
      const mist = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, w);
      mist.addColorStop(0, 'rgba(235,244,250,0.11)');
      mist.addColorStop(1, 'rgba(235,244,250,0)');
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, w, w * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Approach-corridor dressing: suburb blocks, hangars and pine belts
  // lining both sides of the final-approach path, so the ground under
  // the Home Gate reads as a lived-in airfield valley, not bare fields.
  function drawApproachCorridor(camera, time) {
    const items = [];
    for (let i = 0; i < 150; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (170 + seededHash(i, 201) * 640);
      const z = -620 + seededHash(i, 203) * 2450;
      const base = camera.project({ x, y: 6, z });
      if (!base || base.depth > 3000) continue;
      items.push({ i, x, z, base });
    }
    items.sort((a, b) => b.base.depth - a.base.depth);
    for (const { i, x, z, base } of items) {
      if (seededHash(i, 207) < 0.42) { // pine cluster
        for (let t = 0; t < 3; t++) {
          const p = camera.project({ x: x + (t - 1) * 17, y: 6, z: z + (t % 2) * 14 });
          if (!p) continue;
          const size = Math.min(30, 15 * p.scale);
          if (size < 2) continue;
          drawPine(p, size, p.depth, i * 1.7 + t * 2.3);
        }
        continue;
      }
      const height = 17 + seededHash(i, 211) * 42;
      const top = camera.project({ x, y: 6 + height, z });
      if (!top) continue;
      const w = Math.max(2.5, (26 + seededHash(i, 213) * 30) * base.scale);
      const shade = 0.55 + seededHash(i, 217) * 0.4;
      ctx.fillStyle = `rgb(${96 * shade + 34 | 0},${104 * shade + 38 | 0},${118 * shade + 44 | 0})`;
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      ctx.fillStyle = seededHash(i, 219) > 0.6 ? '#8a5a44' : '#5d6b78'; // tiled or slate roof
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2 - 2, top.y);
      ctx.lineTo(base.x, top.y - w * 0.24);
      ctx.lineTo(base.x + w / 2 + 2, top.y);
      ctx.closePath(); ctx.fill();
      if (base.depth < 1700) { // lit windows at dawn
        ctx.fillStyle = 'rgba(255,217,138,0.9)';
        const rows = Math.max(1, Math.floor(height / 15));
        const cols = Math.max(1, Math.floor(w / 8));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (seededHash(i * 11 + r, c * 7) > 0.45) {
              ctx.fillRect(base.x - w / 2 + (c + 0.5) * w / cols - 1,
                top.y + (r + 0.7) * (base.y - top.y) / rows, 2, 2.4);
            }
          }
        }
      }
    }
    void time;
  }

  function drawRunwayApproachLights(camera, time, state) {
    const half = RUNWAY.width / 2, halfLen = RUNWAY.length / 2;
    // Near-plane clipped in camera space: turning back over the
    // field keeps the visible part of the strip instead of the
    // whole runway vanishing when one corner passes behind.
    const fillQuad = (quad, style) => {
      const poly = camera.clipPolygon(quad);
      if (!poly) return;
      ctx.beginPath();
      poly.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.closePath(); ctx.fillStyle = style; ctx.fill();
    };
    const corners = camera.clipPolygon([
      { x: -half, y: 7, z: -halfLen }, { x: half, y: 7, z: -halfLen },
      { x: half, y: 7, z: halfLen }, { x: -half, y: 7, z: halfLen },
    ]);
    if (corners) {
      ctx.beginPath();
      corners.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.closePath();
      ctx.fillStyle = '#333d49'; ctx.fill();
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 2; ctx.stroke();
    }
    // Touchdown zone bars: the Mission 2 target, painted amber.
    for (const z of [RUNWAY.touchdownZone.zMax - 30, 60, -140]) {
      for (const side of [-1, 1]) {
        fillQuad([
          { x: side * 7 - 3, y: 7.5, z }, { x: side * 7 + 3, y: 7.5, z },
          { x: side * 7 + 3, y: 7.5, z: z - 52 }, { x: side * 7 - 3, y: 7.5, z: z - 52 },
        ], 'rgba(255,209,102,0.85)');
      }
    }
    for (let z = -halfLen + 60; z < halfLen - 40; z += 90) {
      fillQuad([
        { x: -1.6, y: 7.4, z }, { x: 1.6, y: 7.4, z },
        { x: 1.6, y: 7.4, z: z + 42 }, { x: -1.6, y: 7.4, z: z + 42 },
      ], '#f4f7fa');
    }
    for (let i = -3; i <= 3; i++) {
      fillQuad([
        { x: i * 6 - 1.8, y: 7.4, z: halfLen - 70 }, { x: i * 6 + 1.8, y: 7.4, z: halfLen - 70 },
        { x: i * 6 + 1.8, y: 7.4, z: halfLen - 14 }, { x: i * 6 - 1.8, y: 7.4, z: halfLen - 14 },
      ], '#f4f7fa');
    }
    // Runway designator painted past the threshold bars.
    const designator = camera.project({ x: 0, y: 7.6, z: halfLen - 150 });
    if (designator && designator.depth < 3200) {
      ctx.font = `900 ${Math.min(30, Math.max(11, 34 * designator.scale))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(244,247,250,0.92)';
      ctx.fillText('36', designator.x, designator.y);
    }
    // Blast-pad chevrons behind the threshold.
    ctx.strokeStyle = 'rgba(255,209,102,0.8)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const z = halfLen + 26 + i * 34;
      const leftW = { x: -half + 6, y: 7.5, z };
      const midW = { x: 0, y: 7.5, z: z - 20 };
      const rightW = { x: half - 6, y: 7.5, z };
      for (const seg of [camera.clipSegment(leftW, midW), camera.clipSegment(midW, rightW)]) {
        if (!seg) continue;
        ctx.beginPath();
        ctx.moveTo(seg[0].x, seg[0].y); ctx.lineTo(seg[1].x, seg[1].y);
        ctx.stroke();
      }
    }
    // Edge lights plus a sequenced approach-light rabbit running to threshold.
    for (let z = -halfLen; z <= halfLen + 560; z += 70) {
      for (const side of [-1, 1]) {
        const p = camera.project({ x: side * (half + 5), y: 9, z });
        if (!p || p.depth > 4600) continue;
        const pulse = 0.65 + 0.35 * Math.sin(time * 4 - z * 0.02);
        const lampR = Math.max(currentSunHeight < 0.18 ? 2.6 : 1.9, (currentSunHeight < 0.18 ? 4.6 : 3.2) * p.scale);
        // Fixture post, halo, then the lamp: green at the threshold
        // end, red at the far end, amber along the edges between.
        ctx.strokeStyle = 'rgba(30,40,52,0.8)';
        ctx.lineWidth = Math.max(1, lampR * 0.4);
        ctx.beginPath(); ctx.moveTo(p.x, p.y + lampR * 1.7); ctx.lineTo(p.x, p.y); ctx.stroke();
        const lampColour = z >= halfLen - 1 ? '80,255,160' : z <= -halfLen + 1 ? '255,80,80' : '255,209,102';
        const halo = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, lampR * 3.4);
        halo.addColorStop(0, `rgba(${lampColour},${0.5 * pulse})`);
        halo.addColorStop(1, `rgba(${lampColour},0)`);
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(p.x, p.y, lampR * 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(${lampColour},${pulse})`;
        if (currentSunHeight < 0.18) { ctx.shadowColor = `rgb(${lampColour})`; ctx.shadowBlur = 14; }
        ctx.beginPath(); ctx.arc(p.x, p.y, lampR, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      if (z > halfLen) {
        const p = camera.project({ x: 0, y: 9, z });
        if (p && p.depth < 4600) {
          const seq = (time * 2.4 - (z - halfLen) / 140) % 1;
          ctx.fillStyle = seq < 0.22 ? '#ffffff' : 'rgba(255,255,255,0.35)';
          ctx.shadowColor = '#ffffff'; ctx.shadowBlur = seq < 0.22 ? 16 : 0;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, 3.4 * p.scale), 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }
    // PAPI lights beside the touchdown zone: white/red by glidepath error.
    const glideError = state ? state.y - glidepathHeightAt(state.z) : 0;
    const whites = glideError > 26 ? 4 : glideError > 6 ? 3 : glideError > -14 ? 2 : glideError > -34 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const p = camera.project({ x: half + 16 + i * 7, y: 10, z: 190 });
      if (!p) continue;
      ctx.fillStyle = i < whites ? '#ffffff' : '#ff4040';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(currentSunHeight < 0.18 ? 5 : 3.2, (currentSunHeight < 0.18 ? 8 : 5.2) * p.scale), 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      if (i === 3) {
        ctx.font = '900 24px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('PAPI', p.x + 14, p.y + 8);
      }
    }
  }

  // Glidepath gates: a funnel of glowing frames from the aircraft's height
  // down to the threshold, drawn during Mission 2 so the approach reads.
  function drawApproachGlidepath(camera, state, time) {
    for (let i = 1; i <= 8; i++) {
      const z = RUNWAY.thresholdZ + i * 190;
      if (z > state.z - 170) continue;
      const y = glidepathHeightAt(z);
      const halfW = 13 + i * 5;
      const corners = camera.clipPolygon([
        { x: -halfW, y: y - 10, z }, { x: halfW, y: y - 10, z },
        { x: halfW, y: y + 10, z }, { x: -halfW, y: y + 10, z },
      ]);
      if (!corners) continue;
      const pulse = 0.5 + 0.3 * Math.sin(time * 3 - i * 0.9);
      ctx.beginPath();
      corners.forEach((p, index) => index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.strokeStyle = `rgba(123,241,168,${pulse})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    void state;
  }

  function drawSkyRings(camera, rings, nextIndex, time, burst) {
    const ordered = [...rings].sort((a, b) =>
      Math.hypot(b.x - camera.pos.x, b.z - camera.pos.z) - Math.hypot(a.x - camera.pos.x, a.z - camera.pos.z));
    for (const ring of ordered) {
      const centre = camera.project(ring);
      if (!centre || centre.depth > 6800) continue;
      const isNext = ring.index === nextIndex;
      // Only ONE gold ring exists: the live gate. Later gates are
      // faint deep-teal dashed previews, next two only, inside 3 km.
      if (!isNext && (ring.index > nextIndex + 2 || centre.depth > 3000)) continue;
      const colour = isNext ? PALETTE.ringNext : 'rgba(47,111,143,0.25)';
      const points = [];
      for (let i = 0; i <= 48; i++) {
        const angle = (i / 48) * Math.PI * 2 + ring.spin + time * (isNext ? 0.22 : 0.05);
        const p = camera.project({
          x: ring.x + Math.cos(angle) * ring.radius,
          y: ring.y + Math.sin(angle) * ring.radius,
          z: ring.z,
        });
        if (p) points.push(p);
      }
      if (points.length < 8) continue;
      ctx.beginPath();
      points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = isNext ? 'rgba(255,209,102,0.14)' : 'rgba(47,111,143,0.04)';
      ctx.fill();
      // Double halo stroke: outer glow, bright core.
      ctx.shadowColor = colour;
      ctx.shadowBlur = isNext ? 34 : 0;
      ctx.strokeStyle = colour;
      ctx.lineWidth = isNext ? Math.max(3, ring.radius * 0.075 * centre.scale)
        : Math.max(1, ring.radius * 0.02 * centre.scale);
      if (!isNext) ctx.setLineDash([7, 9]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      if (isNext) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = Math.max(1.2, ring.radius * 0.026 * centre.scale);
        ctx.stroke();
        // Bright beads flowing around the gold ring, sizes pulsing
        // in sequence so even a still frame reads as the live gate.
        for (let i = 0; i < 10; i++) {
          const angle = time * 1.9 + (i / 10) * Math.PI * 2;
          const p = camera.project({
            x: ring.x + Math.cos(angle) * ring.radius,
            y: ring.y + Math.sin(angle) * ring.radius,
            z: ring.z,
          });
          if (!p) continue;
          const pulse = 0.65 + 0.35 * Math.sin(time * 5 - i * 1.26);
          ctx.fillStyle = `rgba(255,244,200,${pulse})`;
          ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(2.4, 5.2 * p.scale * pulse), 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        // Green fuel pod slung 18 m outside the gold ring only:
        // cable, pod, label. No other gate carries a pickup.
        if (!ring.podTaken) {
          const pod = { x: ring.x + ring.radius + 18, y: ring.y - 14, z: ring.z };
          const anchor = camera.project({ x: ring.x + ring.radius * 0.92, y: ring.y + ring.radius * 0.39, z: ring.z });
          const pp = camera.project(pod);
          if (pp && anchor) {
            ctx.strokeStyle = 'rgba(220,240,255,0.75)'; ctx.lineWidth = Math.max(1, 1.6 * pp.scale);
            ctx.beginPath(); ctx.moveTo(anchor.x, anchor.y); ctx.lineTo(pp.x, pp.y); ctx.stroke();
            const r = Math.max(5, 11 * pp.scale);
            ctx.fillStyle = '#2fbf71'; ctx.shadowColor = '#2fbf71'; ctx.shadowBlur = 18;
            ctx.beginPath(); ctx.roundRect(pp.x - r, pp.y - r * 0.72, r * 2, r * 1.44, r * 0.4); ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#eafff2'; ctx.textAlign = 'center';
            ctx.font = `900 ${Math.max(11, r * 0.95)}px system-ui, sans-serif`;
            ctx.fillText('+18%', pp.x, pp.y + r * 0.34);
            ctx.font = `900 ${Math.max(10, height * 0.018)}px system-ui, sans-serif`;
            ctx.fillStyle = '#8ff0b8';
            ctx.fillText('FUEL', pp.x, pp.y - r - 6);
          }
        }
      }
      if (isNext) { // rotating chevron ticks make the live gate unmissable
        ctx.strokeStyle = 'rgba(255,233,176,0.95)';
        ctx.lineWidth = Math.max(2, 5 * centre.scale);
        ctx.lineCap = 'round';
        for (let i = 0; i < 12; i++) {
          const angle = -time * 0.55 + (i / 12) * Math.PI * 2;
          const inner = camera.project({
            x: ring.x + Math.cos(angle) * ring.radius * 1.07,
            y: ring.y + Math.sin(angle) * ring.radius * 1.07,
            z: ring.z,
          });
          const outer = camera.project({
            x: ring.x + Math.cos(angle) * ring.radius * 1.2,
            y: ring.y + Math.sin(angle) * ring.radius * 1.2,
            z: ring.z,
          });
          if (inner && outer) {
            ctx.beginPath(); ctx.moveTo(inner.x, inner.y); ctx.lineTo(outer.x, outer.y); ctx.stroke();
          }
        }
        ctx.lineCap = 'butt';
      }
      if (isNext && centre.depth < 3800) {
        ctx.font = `900 ${Math.max(20, height * 0.032)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        const label = `${ring.index + 1} · ${ring.label}`;
        const w = ctx.measureText(label).width + 26;
        ctx.fillStyle = 'rgba(10,24,40,0.62)';
        ctx.beginPath(); ctx.roundRect(centre.x - w / 2, centre.y - ring.radius * centre.scale - 44, w, 32, 16); ctx.fill();
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(label, centre.x, centre.y - ring.radius * centre.scale - 21);
      }
    }
    // Threaded gate bursts outward for 0.4 s while the next gate
    // is already gold — the handover reads in one glance.
    if (burst && burst.t < 0.4) {
      const ring = burst.ring, k = burst.t / 0.4;
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const angle = (i / 48) * Math.PI * 2;
        const p = camera.project({
          x: ring.x + Math.cos(angle) * ring.radius * (1 + k * 0.55),
          y: ring.y + Math.sin(angle) * ring.radius * (1 + k * 0.55),
          z: ring.z,
        });
        if (p) pts.push(p);
      }
      if (pts.length >= 8) {
        ctx.beginPath();
        pts.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
        ctx.closePath();
        ctx.strokeStyle = `rgba(255,209,102,${0.85 * (1 - k)})`;
        ctx.lineWidth = Math.max(2, 7 * (1 - k));
        ctx.stroke();
      }
    }
  }


  // Mission 2 set dressing: teal canyon gates, the offshore supply
  // platform with helipad target, the carried/falling cargo pod and the
  // honest predicted-impact reticle on the water.
  function drawCanyonCargoRun(camera, game, time) {
    const gates = game.mission?.stage === 'canyon' ? (game.canyonGates ?? []) : [];
    for (const gate of gates) {
      if (gate.passed) continue;
      const centre = camera.project(gate);
      if (!centre || centre.depth > 7000) continue;
      const isNext = gate.index === game.nextCanyonGateIndex;
      const points = [];
      for (let i = 0; i <= 40; i++) {
        const angle = (i / 40) * Math.PI * 2;
        const pt = camera.project({
          x: gate.x + Math.cos(angle) * gate.radius,
          y: gate.y + Math.sin(angle) * gate.radius,
          z: gate.z,
        });
        if (pt) points.push(pt);
      }
      if (points.length < 8) continue;
      ctx.beginPath();
      points.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.closePath();
      ctx.fillStyle = isNext ? 'rgba(64,224,208,0.13)' : 'rgba(64,224,208,0.05)';
      ctx.fill();
      ctx.shadowColor = '#40e0d0';
      ctx.shadowBlur = isNext ? 30 : 10;
      ctx.strokeStyle = isNext ? '#5ff2e2' : 'rgba(95,242,226,0.65)';
      ctx.lineWidth = Math.max(3, gate.radius * 0.07 * centre.scale);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Chevron teeth pointing inward: fly through the jaws.
      ctx.strokeStyle = 'rgba(220,255,250,0.9)';
      ctx.lineWidth = Math.max(2, 4.5 * centre.scale);
      ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const angle = time * 0.8 + (i / 10) * Math.PI * 2;
        const outer = camera.project({
          x: gate.x + Math.cos(angle) * gate.radius * 1.16,
          y: gate.y + Math.sin(angle) * gate.radius * 1.16, z: gate.z,
        });
        const inner = camera.project({
          x: gate.x + Math.cos(angle) * gate.radius * 0.98,
          y: gate.y + Math.sin(angle) * gate.radius * 0.98, z: gate.z,
        });
        if (outer && inner) {
          ctx.beginPath(); ctx.moveTo(outer.x, outer.y); ctx.lineTo(inner.x, inner.y); ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
      if (isNext && centre.depth < 4200) {
        ctx.font = `800 ${Math.max(14, height * 0.023)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        const label = `CARGO GATE ${gate.index + 1}/3`;
        const w = ctx.measureText(label).width + 26;
        ctx.fillStyle = 'rgba(8,30,34,0.66)';
        ctx.beginPath(); ctx.roundRect(centre.x - w / 2, centre.y - gate.radius * centre.scale - 44, w, 32, 16); ctx.fill();
        ctx.fillStyle = '#a8fff4';
        ctx.fillText(label, centre.x, centre.y - gate.radius * centre.scale - 21);
      }
    }

    // Offshore platform: legs in the swell, lit deck, helipad bullseye,
    // crane and containers — the Mission 2 target, readable from afar.
    const plat = CARGO_PLATFORM;
    const deckC = camera.project({ x: plat.x, y: plat.y, z: plat.z });
    if (deckC && deckC.depth < 8000) {
      const r = plat.deckRadius;
      const corners = [
        { x: plat.x - r, y: plat.y, z: plat.z - r }, { x: plat.x + r, y: plat.y, z: plat.z - r },
        { x: plat.x + r, y: plat.y, z: plat.z + r }, { x: plat.x - r, y: plat.y, z: plat.z + r },
      ].map((pt) => camera.project(pt));
      if (corners.every(Boolean)) {
        // Legs + cross braces down into the water.
        ctx.strokeStyle = 'rgba(30,44,60,0.95)';
        ctx.lineWidth = Math.max(2, 7 * deckC.scale);
        for (const corner of corners) {
          ctx.beginPath(); ctx.moveTo(corner.x, corner.y);
          ctx.lineTo(corner.x + (deckC.x - corner.x) * 0.18, corner.y + 46 * deckC.scale + 8);
          ctx.stroke();
        }
        ctx.beginPath();
        corners.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
        ctx.closePath();
        const deckGrad = ctx.createLinearGradient(deckC.x - r * deckC.scale, deckC.y, deckC.x + r * deckC.scale, deckC.y);
        deckGrad.addColorStop(0, '#5a6a78'); deckGrad.addColorStop(0.55, '#8b98a4'); deckGrad.addColorStop(1, '#46545f');
        ctx.fillStyle = deckGrad; ctx.fill();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = Math.max(2, 4 * deckC.scale); ctx.stroke();
        // Bullseye rings + H marking.
        for (const [frac, colour] of [[0.62, 'rgba(255,209,102,0.9)'], [0.34, 'rgba(255,107,107,0.95)'], [0.14, '#ffffff']]) {
          ctx.strokeStyle = colour;
          ctx.lineWidth = Math.max(1.6, 3.4 * deckC.scale);
          ctx.beginPath();
          ctx.ellipse(deckC.x, deckC.y, r * frac * deckC.scale, r * frac * deckC.scale * 0.42, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `900 ${Math.max(13, 44 * deckC.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('DZ', deckC.x, deckC.y + 15 * deckC.scale);
        // Deck edge lights + crane silhouette + container block.
        for (let i = 0; i < 14; i++) {
          const angle = (i / 14) * Math.PI * 2;
          const pt = camera.project({
            x: plat.x + Math.cos(angle) * r, y: plat.y + 3, z: plat.z + Math.sin(angle) * r,
          });
          if (!pt) continue;
          ctx.fillStyle = `rgba(255,209,102,${0.65 + 0.35 * Math.sin(time * 4 + i)})`;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(1.8, 3 * pt.scale), 0, Math.PI * 2); ctx.fill();
        }
        const craneBase = camera.project({ x: plat.x + r * 0.72, y: plat.y, z: plat.z - r * 0.6 });
        const craneTop = camera.project({ x: plat.x + r * 0.72, y: plat.y + 88, z: plat.z - r * 0.6 });
        const craneJib = camera.project({ x: plat.x + r * 0.1, y: plat.y + 88, z: plat.z - r * 0.6 });
        if (craneBase && craneTop && craneJib) {
          ctx.strokeStyle = 'rgba(24,38,54,0.95)';
          ctx.lineWidth = Math.max(2, 5 * deckC.scale);
          ctx.beginPath();
          ctx.moveTo(craneBase.x, craneBase.y); ctx.lineTo(craneTop.x, craneTop.y);
          ctx.lineTo(craneJib.x, craneJib.y);
          ctx.moveTo(craneTop.x, craneTop.y); ctx.lineTo(craneBase.x + 26 * deckC.scale, craneBase.y);
          ctx.stroke();
          ctx.fillStyle = '#ff5252';
          ctx.beginPath(); ctx.arc(craneTop.x, craneTop.y - 3, Math.max(2, 3.4 * deckC.scale), 0, Math.PI * 2); ctx.fill();
        }
        ctx.font = `900 ${Math.max(22, height * 0.034)}px system-ui, sans-serif`;
        const label = 'DZ · DROP ZONE';
        const w = ctx.measureText(label).width + 24;
        ctx.fillStyle = 'rgba(8,30,34,0.66)';
        ctx.beginPath(); ctx.roundRect(deckC.x - w / 2, deckC.y - r * deckC.scale * 0.42 - 40, w, 30, 15); ctx.fill();
        ctx.fillStyle = '#a8fff4';
        ctx.fillText(label, deckC.x, deckC.y - r * deckC.scale * 0.42 - 19);
      }
    }

    // Predicted-impact reticle while the pod is still aboard.
    const cargo = game.cargo;
    if (game.mission?.stage === 'canyon' && cargo?.phase === 'carried') {
      const impact = predictCargoImpact(game.state);
      const pt = camera.project({ x: impact.x, y: Math.max(3, impact.y), z: impact.z });
      if (pt && pt.depth < 7000) {
        const pulse = 1 + Math.sin(time * 6) * 0.16;
        ctx.strokeStyle = impact.onDeck ? '#7bf1a8' : '#ffb35c';
        ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 30 * pulse, 13 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pt.x - 44, pt.y); ctx.lineTo(pt.x - 16, pt.y);
        ctx.moveTo(pt.x + 16, pt.y); ctx.lineTo(pt.x + 44, pt.y);
        ctx.moveTo(pt.x, pt.y - 26); ctx.lineTo(pt.x, pt.y - 8);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = impact.onDeck ? '#7bf1a8' : '#ffd9ae';
        ctx.fillText(impact.onDeck ? 'DROP! ON DECK' : `impact ${Math.round(impact.distance)} m out`, pt.x, pt.y - 34);
      }
    }

    // The pod itself: slung under the fuselage, then falling under its
    // drogue chute, then sitting on deck / splashing alongside.
    if (cargo && cargo.phase !== 'carried') {
      const pt = camera.project({ x: cargo.x, y: cargo.y, z: cargo.z });
      if (pt && pt.depth < 7000) {
        const size = Math.max(5, 15 * pt.scale);
        if (cargo.phase === 'falling') {
          ctx.fillStyle = 'rgba(255,150,70,0.95)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y - size * 1.7, size * 1.25, Math.PI, Math.PI * 2);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(pt.x + side * size * 1.2, pt.y - size * 1.7);
            ctx.lineTo(pt.x, pt.y - size * 0.4);
            ctx.stroke();
          }
        }
        if (cargo.phase === 'missed' && cargo.splashAge < 2.4) {
          ctx.strokeStyle = `rgba(223,246,242,${0.8 - cargo.splashAge * 0.3})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, size * (1.6 + cargo.splashAge * 2.2), size * (0.7 + cargo.splashAge), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#d97b3f';
        ctx.beginPath(); ctx.roundRect(pt.x - size * 0.62, pt.y - size * 0.45, size * 1.24, size * 0.9, size * 0.22); ctx.fill();
        ctx.strokeStyle = 'rgba(60,30,10,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = '#fff3e0';
        ctx.font = `900 ${Math.max(9, size * 0.62)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('✚', pt.x, pt.y + size * 0.24);
      }
    }
  }

  // One pool, five looks: contrail vapour, tan skid dust, crash
  // fireball, black smoke, debris and embers. Sorted far-to-near so
  // smoke occludes flame the way it should.
  const PARTICLE_STYLE = {
    dust: (t) => `rgba(222,196,152,${t * 0.42})`,
    fire: (t) => `rgba(255,${Math.round(90 + t * 130)},40,${0.25 + t * 0.65})`,
    smoke: (t) => `rgba(28,26,30,${t * 0.55})`,
    debris: (t) => `rgba(40,36,34,${0.4 + t * 0.6})`,
    ember: (t) => `rgba(255,${Math.round(120 + t * 100)},50,${t * 0.9})`,
    vapor: (t) => `rgba(245,252,255,${t * 0.5})`,
  };
  function drawContrailParticles(camera, particles) {
    const projected = [];
    for (const particle of particles) {
      const p = camera.project(particle);
      if (p) projected.push({ particle, p });
    }
    projected.sort((a, b) => (b.p.depth ?? 0) - (a.p.depth ?? 0));
    for (const { particle, p } of projected) {
      const t = particle.maxLife ? Math.max(0, particle.life / particle.maxLife)
        : Math.max(0, particle.life);
      const style = PARTICLE_STYLE[particle.kind];
      ctx.fillStyle = style ? style(t) : `rgba(255,255,255,${t * 0.42})`;
      const grow = particle.kind === 'smoke' || particle.kind === 'dust' || particle.kind === 'vapor'
        ? 2.1 - t * 1.1 : 1.5 - Math.min(1, t);
      ctx.beginPath();
      const radius = Math.min(particle.kind === 'dust' ? 52 : 110,
        Math.max(1, particle.size * p.scale * grow));
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crash flash: white-out on impact decaying into a red vignette
  // that holds while the wreck burns, then releases for the debrief.
  function drawCrashFlash(game) {
    if (!game.crash) return;
    const t = game.crash.t;
    const white = Math.max(0, 0.8 - t * 2.4);
    if (white > 0) {
      ctx.fillStyle = `rgba(255,250,240,${white})`;
      ctx.fillRect(0, 0, width, height);
    }
    const red = Math.min(0.55, t * 1.4) * Math.max(0, 1 - Math.max(0, t - 1.2) * 0.8);
    if (red > 0) {
      const vignette = ctx.createRadialGradient(width / 2, height / 2,
        Math.min(width, height) * 0.3, width / 2, height / 2, Math.max(width, height) * 0.75);
      vignette.addColorStop(0, 'rgba(120,10,10,0)');
      vignette.addColorStop(1, `rgba(140,16,12,${red})`);
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // The Skimmer itself: swept wings with panel lines, lit canopy, tail fin,
  // nav lights and an afterburner flame while boosting.
  function drawSkimmerAircraft(state, time, framing) {
    if (framing === 'cockpit') return; // dashboard close-up replaces the airframe
    const cx = width * (framing === 'hero' ? 0.48 : 0.5);
    const cy = height * (framing === 'hero' ? 0.775 : 0.71) - state.pitch * height * 0.1;
    const size = Math.min(width, height)
      * (framing === 'hero' ? 0.42 : framing === 'close' ? 0.34 : 0.285);
    // Soft airframe shadow thrown onto the ground haze below.
    ctx.fillStyle = 'rgba(6,18,32,0.20)';
    ctx.beginPath();
    ctx.ellipse(cx + size * 0.16, cy + size * 0.86, size * 0.92, size * 0.13, state.roll * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(cx, cy);
    // The camera already rolled 55% of the bank, so the airframe
    // keeps only the residual screen tilt; the rest of the bank is
    // carried by wing geometry below, not a flat sprite rotation.
    const sinRoll = Math.sin(state.roll), cosRoll = Math.cos(state.roll);
    const pitchN = Math.max(-1, Math.min(1, state.pitch / 0.62));
    const tailShift = state.pitch * size * 0.34; // nose up: tail drops toward camera
    const bellyShow = Math.max(0, pitchN);       // nose up exposes the belly
    const topShow = Math.max(0, -pitchN);        // nose down shows the spine/canopy
    ctx.rotate(state.roll * 0.45);
    // Low chase view: foreshorten the planform so we see the airframe
    // from behind-below — tail, canopy dome and wing dihedral — not a
    // top-down diagram.
    ctx.scale(1, 0.66);

    const glow = ctx.createRadialGradient(0, size * 0.3, 2, 0, size * 0.3, size * (state.boosting ? 0.55 : 0.34));
    glow.addColorStop(0, state.boosting ? 'rgba(255,170,90,0.85)' : `rgba(140,220,255,${0.5 + state.throttle * 0.4})`);
    glow.addColorStop(1, 'rgba(140,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, size * 0.3, size * (state.boosting ? 0.55 : 0.34), 0, Math.PI * 2); ctx.fill();

    if (state.boosting) { // afterburner flame cone
      const flame = size * (1.02 + Math.sin(time * 47) * 0.11); // longer burner plume
      const grad = ctx.createLinearGradient(0, size * 0.5, 0, size * 0.5 + flame);
      grad.addColorStop(0, 'rgba(255,240,200,0.95)');
      grad.addColorStop(0.4, 'rgba(255,150,70,0.8)');
      grad.addColorStop(1, 'rgba(255,90,60,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-size * 0.075, size * 0.5);
      ctx.lineTo(0, size * 0.5 + flame);
      ctx.lineTo(size * 0.075, size * 0.5);
      ctx.closePath(); ctx.fill();
      // White-hot core inside the plume.
      const core = ctx.createLinearGradient(0, size * 0.5, 0, size * 0.5 + flame * 0.62);
      core.addColorStop(0, 'rgba(255,255,245,0.98)');
      core.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.moveTo(-size * 0.034, size * 0.5);
      ctx.lineTo(0, size * 0.5 + flame * 0.62);
      ctx.lineTo(size * 0.034, size * 0.5);
      ctx.closePath(); ctx.fill();
    }

    // Wing flex under load and ailerons deflecting against the bank:
    // tips ride up with speed and pitch, surfaces bite in a turn.
    const wingFlex = size * (0.028 + Math.max(0, state.speed - 55) * 0.00055
      + Math.max(0, state.pitch) * 0.05);
    // Ailerons differential +/-8 degrees with the bank; flaps droop
    // 8 degrees at landing speed; spoilers stand 30 degrees proud of
    // the upper surface when dumping lift. Sweep is the damped
    // 0..1 geometry state from the flight model.
    const aileronBite = Math.max(-1, Math.min(1, state.roll / 1.05)) * size * 0.05;
    const flapDroop = state.speed < 60 ? size * 0.05 : 0;
    const spoilerLift = (state.spoiler ?? 0) * size * 0.055;
    const sweep = Math.max(0, Math.min(1, state.wingSweep ?? (state.boosting ? 1 : 0)));
    const sweepBack = sweep * size * 0.52; // tip travels aft as it sweeps
    const wing = (side) => {
      // Perspective bank: projected span follows cos(roll) with a
      // sin(roll) asymmetry — the raised wing stretches and shows
      // its bright upper surface, the lowered wing foreshortens
      // into shadowed underside. Chord thickens on the raised side.
      const span = size * (0.90 + 0.10 * cosRoll - side * sinRoll * 0.13) * (1 - sweep * 0.22);
      const tipDrop = side * sinRoll * size * 0.30;
      const chord = 1 - side * sinRoll * 0.38 + bellyShow * 0.12;
      const rootY = -size * 0.02 + tailShift * 0.25;
      const tipY = size * 0.30 - wingFlex + tipDrop + sweepBack;
      const trailY = size * 0.40 - wingFlex + side * aileronBite + tipDrop + sweepBack * 0.82;
      const gradient = ctx.createLinearGradient(0, 0, side * span, 0);
      gradient.addColorStop(0, '#e6eff6');
      gradient.addColorStop(0.68, '#8fb4cc');
      gradient.addColorStop(1, '#e86a4e');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(side * size * 0.07, rootY);
      ctx.lineTo(side * span * 0.98, tipY);
      ctx.lineTo(side * span, tipY + size * 0.10 * chord + side * aileronBite);
      ctx.lineTo(side * size * 0.34, size * 0.34 - wingFlex * 0.25 + tipDrop * 0.35);
      ctx.lineTo(side * size * 0.10, size * 0.42 + tailShift * 0.3);
      ctx.closePath(); ctx.fill();
      // Surface light: upper face bright, underside in shade.
      const faceLight = -side * sinRoll; // +1 raised wing, -1 lowered
      ctx.fillStyle = faceLight >= 0
        ? `rgba(255,250,235,${faceLight * 0.30})`
        : `rgba(24,44,68,${-faceLight * 0.38})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,60,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = 'rgba(20,40,60,0.28)'; ctx.lineWidth = 1.1;
      for (const t of [0.38, 0.62, 0.84]) {
        ctx.beginPath();
        ctx.moveTo(side * (size * 0.07 + t * (span - size * 0.07)), rootY + t * (tipY - rootY));
        ctx.lineTo(side * (size * 0.10 + t * (span - size * 0.10)),
          size * 0.42 + tailShift * 0.3 + t * (trailY - size * 0.42));
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(20,40,60,0.45)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(side * span * 0.58, rootY + (tipY - rootY) * 0.58);
      ctx.lineTo(side * span * 0.62, trailY - size * 0.03);
      ctx.stroke();
      // Deflected aileron surface, shaded against the wing.
      ctx.fillStyle = side * aileronBite > 0 ? 'rgba(38,62,86,0.5)' : 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.moveTo(side * span * 0.58, trailY - size * 0.038);
      ctx.lineTo(side * span * 0.97, trailY);
      ctx.lineTo(side * span * 0.97, trailY + size * 0.03 + side * aileronBite * 0.5);
      ctx.lineTo(side * span * 0.58, trailY - size * 0.01);
      ctx.closePath(); ctx.fill();
      if (flapDroop > 0) { // drooped flap on the inner trailing edge
        ctx.fillStyle = 'rgba(38,62,86,0.55)';
        ctx.beginPath();
        ctx.moveTo(side * span * 0.14, size * 0.40 + tailShift * 0.3);
        ctx.lineTo(side * span * 0.55, trailY - size * 0.02);
        ctx.lineTo(side * span * 0.55, trailY + flapDroop);
        ctx.lineTo(side * span * 0.14, size * 0.42 + tailShift * 0.3 + flapDroop);
        ctx.closePath(); ctx.fill();
      }
      if (spoilerLift > 0.5) { // spoiler panels standing off the upper wing
        for (const t of [0.34, 0.5, 0.66]) {
          const bx = side * span * t;
          const by = rootY + (tipY - rootY) * t + size * 0.07;
          ctx.fillStyle = 'rgba(255,244,214,0.92)';
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + side * span * 0.11, by + (tipY - rootY) * 0.11);
          ctx.lineTo(bx + side * span * 0.11, by + (tipY - rootY) * 0.11 - spoilerLift);
          ctx.lineTo(bx, by - spoilerLift);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(20,40,60,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
        }
      }
      if (state.boosting) { // wing-root nozzle glow on the burner
        const nozzle = ctx.createRadialGradient(side * size * 0.16, size * 0.38, 1,
          side * size * 0.16, size * 0.38, size * 0.13);
        nozzle.addColorStop(0, 'rgba(255,214,150,0.95)');
        nozzle.addColorStop(1, 'rgba(255,140,70,0)');
        ctx.fillStyle = nozzle;
        ctx.beginPath(); ctx.arc(side * size * 0.16, size * 0.38, size * 0.13, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = side < 0 ? '#ff5252' : '#52ff8a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 17;
      ctx.beginPath(); ctx.arc(side * span * 0.99, tipY + size * 0.05, size * 0.027, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      if ((time * 1.4 + (side < 0 ? 0 : 0.5)) % 1 < 0.07) {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 22;
        ctx.beginPath(); ctx.arc(side * span * 0.99, tipY + size * 0.02, size * 0.02, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      return { span, tipY };
    };
    // Wingtip vortex ribbons streaming off the (possibly swept) tips;
    // on the burner they condense into bright white cores.
    if (state.speed > 58 || state.boosting) {
      for (const side of [-1, 1]) {
        const strength = Math.min(state.boosting ? 0.9 : 0.55,
          (state.speed - 52) / 90 + Math.abs(state.roll) * 0.35 + (state.boosting ? 0.35 : 0));
        ctx.strokeStyle = `rgba(240,250,255,${strength})`;
        ctx.lineCap = 'round';
        for (let strand = 0; strand < 3; strand++) {
          ctx.lineWidth = 2.6 - strand * 0.7;
          ctx.beginPath();
          ctx.moveTo(side * size * 0.99 * (1 - sweep * 0.22), size * 0.37 - wingFlex + sweepBack);
          ctx.bezierCurveTo(
            side * size * (1.02 + strand * 0.05), size * (0.62 + strand * 0.1) + sweepBack,
            side * size * (0.9 - strand * 0.07), size * (0.95 + strand * 0.16) + sweepBack * 0.6,
            side * size * (0.72 - strand * 0.1), size * (1.3 + strand * 0.22));
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
      }
    }
    const wingL = wing(-1); const wingR = wing(1); void wingL; void wingR;
    if (state.boosting) { // condensation sheet boiling off the swept wing
      for (const side of [-1, 1]) {
        const sheet = ctx.createLinearGradient(side * size * 0.1, 0, side * size * 0.9, 0);
        sheet.addColorStop(0, 'rgba(255,255,255,0)');
        sheet.addColorStop(0.55, 'rgba(245,252,255,0.34)');
        sheet.addColorStop(1, 'rgba(245,252,255,0.05)');
        ctx.fillStyle = sheet;
        ctx.beginPath();
        ctx.moveTo(side * size * 0.12, size * 0.06);
        ctx.lineTo(side * size * 0.88 * (1 - sweep * 0.22), size * 0.32 - wingFlex + sweepBack);
        ctx.lineTo(side * size * 0.8 * (1 - sweep * 0.22), size * 0.48 - wingFlex + sweepBack * 0.8);
        ctx.lineTo(side * size * 0.16, size * 0.34);
        ctx.closePath(); ctx.fill();
      }
    }
    // Dawn light on the wing: a soft gradient sheen that follows
    // the swept, flexed surface — no hard guide-line along the
    // leading edge. Only the fuselage spine keeps a firmer line.
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const sheen = ctx.createLinearGradient(side * size * 0.07, 0,
        side * size * 0.98 * (1 - sweep * 0.22), 0);
      sheen.addColorStop(0, 'rgba(255,214,150,0.18)');
      sheen.addColorStop(0.7, 'rgba(255,214,150,0.10)');
      sheen.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.strokeStyle = sheen;
      ctx.lineWidth = Math.max(1, size * 0.008);
      ctx.beginPath();
      ctx.moveTo(side * size * 0.07, -size * 0.02);
      ctx.quadraticCurveTo(side * size * 0.55 * (1 - sweep * 0.22),
        size * 0.12 - wingFlex * 0.6 + sweepBack * 0.55,
        side * size * 0.98 * (1 - sweep * 0.22), size * 0.30 - wingFlex + sweepBack);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,214,150,0.55)';
    ctx.lineWidth = Math.max(1.2, size * 0.008);
    ctx.beginPath();
    ctx.moveTo(-size * 0.045, -size * 0.30);
    ctx.quadraticCurveTo(-size * 0.075, size * 0.1, -size * 0.05, size * 0.5);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Horizontal tail rides the pitch: drops and widens nose-up
    // (closer to camera), tucks up and narrows nose-down.
    const tailSpan = size * (0.32 + bellyShow * 0.07 - topShow * 0.05) * (0.85 + 0.15 * cosRoll);
    const tailY = size * 0.44 + tailShift;
    ctx.fillStyle = bellyShow > 0.15 ? '#7e9db5' : '#a9c6da';
    ctx.beginPath();
    ctx.moveTo(-tailSpan, tailY - sinRoll * size * 0.1);
    ctx.lineTo(tailSpan, tailY + sinRoll * size * 0.1);
    ctx.lineTo(size * 0.20, tailY + size * 0.11);
    ctx.lineTo(-size * 0.20, tailY + size * 0.11);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e86a4e';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.10); ctx.lineTo(size * 0.055, size * 0.52);
    ctx.lineTo(-size * 0.055, size * 0.52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd166'; // tail-fin racing stripe
    ctx.beginPath();
    ctx.moveTo(0, size * 0.30); ctx.lineTo(size * 0.038, size * 0.50);
    ctx.lineTo(-size * 0.038, size * 0.50); ctx.closePath(); ctx.fill();

    const body = ctx.createLinearGradient(-size * 0.13, 0, size * 0.13, 0);
    body.addColorStop(0, '#7fa6bf'); body.addColorStop(0.5, '#f2f7fb'); body.addColorStop(1, '#6d93ad');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.12 + tailShift * 0.35, size * (0.125 + bellyShow * 0.02),
      size * (0.46 - topShow * 0.05 + bellyShow * 0.03), 0, 0, Math.PI * 2);
    ctx.fill();
    if (bellyShow > 0.04) { // pale belly panel swings into view nose-up
      ctx.fillStyle = `rgba(226,236,244,${0.35 + bellyShow * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(0, size * 0.30 + tailShift * 0.4, size * 0.085,
        size * (0.10 + bellyShow * 0.16), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,60,0.35)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, size * 0.16 + tailShift * 0.4);
      ctx.lineTo(0, size * (0.40 + bellyShow * 0.14) + tailShift * 0.4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(20,40,60,0.32)'; ctx.stroke();
    const canopy = ctx.createLinearGradient(0, -size * 0.3, 0, size * 0.05);
    canopy.addColorStop(0, '#cdefff'); canopy.addColorStop(1, '#1d4e6e');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    // Nose up: canopy sinks behind the spine; nose down it rises
    // and the whole top deck opens to the camera.
    ctx.ellipse(0, -size * 0.13 - pitchN * size * 0.07, size * (0.082 - bellyShow * 0.014),
      size * (0.20 - bellyShow * 0.05 + topShow * 0.03), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(-size * 0.03, -size * 0.20, size * 0.028, size * 0.09, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Canopy frame mullions and the pilot's helmet under the glass.
    ctx.strokeStyle = 'rgba(16,34,52,0.65)'; ctx.lineWidth = Math.max(1.4, size * 0.008);
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.13, size * 0.082, size * 0.20, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size * 0.078, -size * 0.16); ctx.lineTo(size * 0.078, -size * 0.16);
    ctx.moveTo(0, -size * 0.33); ctx.lineTo(0, size * 0.06);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,246,250,0.92)';
    ctx.beginPath(); ctx.arc(0, -size * 0.10, size * 0.034, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e86a4e';
    ctx.beginPath(); ctx.arc(0, -size * 0.115, size * 0.034, Math.PI, Math.PI * 2); ctx.fill();
    // Spine antenna, fuselage cheatline and registration on the wing.
    ctx.strokeStyle = 'rgba(20,40,60,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, size * 0.16); ctx.lineTo(0, size * 0.05); ctx.stroke();
    ctx.strokeStyle = 'rgba(232,106,78,0.85)'; ctx.lineWidth = Math.max(2, size * 0.014);
    ctx.beginPath();
    ctx.moveTo(-size * 0.115, size * 0.24);
    ctx.quadraticCurveTo(0, size * 0.34, size * 0.115, size * 0.24);
    ctx.stroke();
    // Vertical tail fin standing proud of the rear fuselage, with the
    // racing stripe — the silhouette cue that reads "aircraft" at once.
    const fin = ctx.createLinearGradient(0, size * 0.02, 0, size * 0.52);
    fin.addColorStop(0, '#f0f5f9'); fin.addColorStop(1, '#7fa6bf');
    ctx.fillStyle = fin;
    const finBaseY = size * 0.52 + tailShift;
    const rudderKick = -sinRoll * size * 0.075; // rudder counters the bank
    ctx.beginPath();
    ctx.moveTo(-size * 0.012, finBaseY);
    ctx.lineTo(-size * 0.02, size * 0.02 + tailShift * 0.4);
    ctx.quadraticCurveTo(0, -size * 0.10 + tailShift * 0.3, size * 0.035, tailShift * 0.35);
    ctx.lineTo(size * 0.055 + rudderKick, finBaseY);
    ctx.closePath(); ctx.fill();
    // Hinged rudder surface deflected against the roll, shaded.
    ctx.fillStyle = sinRoll >= 0 ? 'rgba(38,62,86,0.45)' : 'rgba(255,255,255,0.30)';
    ctx.beginPath();
    ctx.moveTo(size * 0.018, size * 0.16 + tailShift * 0.5);
    ctx.lineTo(size * 0.042 + rudderKick * 0.5, size * 0.16 + tailShift * 0.5);
    ctx.lineTo(size * 0.055 + rudderKick, finBaseY);
    ctx.lineTo(size * 0.018, finBaseY);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,60,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#e86a4e';
    ctx.beginPath();
    ctx.moveTo(-size * 0.012, size * 0.20);
    ctx.lineTo(size * 0.038, size * 0.20);
    ctx.lineTo(size * 0.042, size * 0.34);
    ctx.lineTo(-size * 0.012, size * 0.34);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = 'rgba(20,40,60,0.72)';
    ctx.font = `800 ${Math.max(10, size * 0.062)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(size * 0.52, size * 0.30);
    ctx.rotate(0.1);
    ctx.fillText('AS-01', 0, 0);
    ctx.restore();
    ctx.fillStyle = '#26313c';
    ctx.beginPath(); ctx.ellipse(0, size * 0.52, size * 0.062, size * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = state.boosting ? 'rgba(255,200,130,0.95)' : `rgba(150,225,255,${0.65 + Math.sin(time * 31) * 0.2})`;
    ctx.beginPath(); ctx.ellipse(0, size * 0.52, size * 0.036, size * 0.026, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190,210,224,0.8)'; ctx.lineWidth = 1.4; // nozzle petals
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * size * 0.04, size * 0.52 + Math.sin(angle) * size * 0.03);
      ctx.lineTo(Math.cos(angle) * size * 0.062, size * 0.52 + Math.sin(angle) * size * 0.045);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Radial speed lines + edge streaks: pure 2D line work, no blur,
  // no full-screen overlay, so instruments stay crisp at 60 fps.
  // Lines radiate from the vanishing point, dense at the frame edge
  // and empty in the centre — the ring ahead and the HUD (drawn
  // after the scene) are never covered. Hero framing stays clean.
  function speedIntensity(state, framing) {
    if (framing === 'hero' || state.crashed || state.grounded) return 0;
    const punch = Math.max(0, Math.min(1, state.focalPunch ?? 0));
    const fromSpeed = Math.max(0, Math.min(1, (state.speed - 86) / 50));
    return Math.min(1, fromSpeed * 0.55 + punch * 0.75);
  }

  function drawBoostSpeedLines(state, time, framing) {
    const intensity = speedIntensity(state, framing);
    if (intensity < 0.08) return;
    const cx = width / 2, cy = height * 0.47;
    const unit = Math.min(width, height);
    ctx.lineCap = 'round';
    // 28 radial streaks streaming outward; phase wraps so they
    // continuously rush past the canopy edges.
    for (let i = 0; i < 28; i++) {
      const angle = seededHash(i, 99) * Math.PI * 2;
      const phase = (seededHash(i, 7) + time * (0.55 + intensity * 1.5)) % 1;
      const r0 = unit * (0.36 + phase * 0.42);
      const len = unit * (0.05 + intensity * 0.13) * (0.6 + phase * 0.8);
      const fade = Math.sin(phase * Math.PI);
      const alpha = intensity * fade * (0.35 + seededHash(i, 8) * 0.45);
      ctx.strokeStyle = i % 3 === 0
        ? `rgba(170,240,255,${alpha})` : `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = 1.4 + intensity * 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
      ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len));
      ctx.stroke();
    }
    // Edge drag: 4 translucent streak layers confined to the outer
    // 12% band (even-odd clip), trailing along the frame perimeter.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(width * 0.12, height * 0.12, width * 0.76, height * 0.76);
    ctx.clip('evenodd');
    for (let layer = 0; layer < 4; layer++) {
      for (let i = 0; i < 22; i++) {
        const seed = i * 4 + layer;
        const angle = seededHash(seed, 41) * Math.PI * 2;
        const phase = (seededHash(seed, 43) + time * (0.8 + intensity * 1.8)
          + layer * 0.13) % 1;
        const r0 = unit * (0.52 + phase * 0.34);
        const len = unit * (0.10 + intensity * 0.16);
        ctx.strokeStyle = `rgba(190,235,255,${intensity * (0.16 - layer * 0.03)
          * Math.sin(phase * Math.PI)})`;
        ctx.lineWidth = 3.2 - layer * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
        ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  return {
    get size() { return { width, height }; },
    drawScene(game) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (game.crashShake > 0) { // camera locked on the wreck, light shake
        ctx.translate(Math.sin(game.time * 91) * game.crashShake,
          Math.cos(game.time * 113) * game.crashShake * 0.7);
      }
      // Burner micro-jitter: 0.3 px high-frequency tremor at full punch.
      const jitter = (game.cameraFraming === 'hero' ? 0
        : Math.max(0, Math.min(1, game.state.focalPunch ?? 0))) * 0.3;
      if (jitter > 0) {
        ctx.translate(Math.sin(game.time * 127) * jitter,
          Math.cos(game.time * 149) * jitter);
      }
      const framing = game.cameraFraming ?? 'chase';
      const camera = createChaseCamera(width, height, game.state, framing);
      currentSunHeight = game.sunHeight ?? 0.5;
      drawDawnSky(game.time, currentSunHeight);
      drawDistantRidges(camera);
      drawWorldClouds(camera, game.time, currentSunHeight);
      drawProceduralTerrain(camera, game.state, game.time);
      drawHarbourBoatsAndTurbines(camera, game.time);
      drawHarbourCityAndForest(camera, game.state, game.time);
      drawApproachCorridor(camera, game.time);
      drawCoastalMistBands(camera, game.state, game.time);
      drawRunwayApproachLights(camera, game.time, game.state);
      if (game.mission?.stage === 'approach') drawApproachGlidepath(camera, game.state, game.time);
      // Only unthreaded rings stay lit; passed gates go dark behind you.
      drawCanyonCargoRun(camera, game, game.time);
      drawSkyRings(camera, game.rings.filter((r) => !r.passed), game.nextRingIndex, game.time, game.ringBurst);
      drawContrailParticles(camera, game.particles);
      if (currentSunHeight < 0.18) { // night grade: ground falls dark, lights carry the scene
        ctx.fillStyle = 'rgba(6,14,38,0.50)';
        ctx.fillRect(0, 0, width, height);
      }
      drawSkimmerAircraft(game.state, game.time, framing);
      drawBoostSpeedLines(game.state, game.time, framing);
      const vignette = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.max(width, height) * 0.78);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(4,12,24,0.36)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
      drawCrashFlash(game);
    },
  };
}
