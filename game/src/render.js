// Chase-camera renderer: projected procedural terrain, sea, coastal city,
// glowing sky-rings, the home runway and a detailed banked aircraft.
import { PALETTE, WORLD } from './config.js';
import { terrainHeight, terrainColour, cityBuildings, pineTreesAround, hash2, RUNWAY } from './world.js';

const BUILDINGS = cityBuildings();

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0, dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  // Camera sits behind and above the aircraft, looking along its nose.
  function makeCamera(state) {
    const pitch = state.pitch * 0.55;
    const forward = {
      x: Math.sin(state.heading) * Math.cos(pitch),
      y: Math.sin(pitch),
      z: -Math.cos(state.heading) * Math.cos(pitch),
    };
    const right = { x: Math.cos(state.heading), y: 0, z: Math.sin(state.heading) };
    const up = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };
    const pos = {
      x: state.x - forward.x * 42,
      y: state.y + 14 - forward.y * 42,
      z: state.z - forward.z * 42,
    };
    const focal = height * 0.92;
    return {
      pos, forward, right, up, focal,
      project(p) {
        const dx = p.x - pos.x, dy = p.y - pos.y, dz = p.z - pos.z;
        const zc = dx * forward.x + dy * forward.y + dz * forward.z;
        if (zc < 6) return null;
        const xc = dx * right.x + dy * right.y + dz * right.z;
        const yc = dx * up.x + dy * up.y + dz * up.z;
        return {
          x: width / 2 + (xc / zc) * focal,
          y: height * 0.52 - (yc / zc) * focal,
          depth: zc,
          scale: focal / zc,
        };
      },
    };
  }

  function drawSky(time, sunHeight) {
    const gradient = ctx.createLinearGradient(0, 0, 0, height * 0.72);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.55, PALETTE.skyMid);
    gradient.addColorStop(1, PALETTE.skyHorizon);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    // Low sun over the sea with a soft halo.
    const sunX = width * 0.78, sunY = height * (0.34 - sunHeight * 0.1);
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, height * 0.34);
    halo.addColorStop(0, 'rgba(255,226,160,0.95)');
    halo.addColorStop(0.18, 'rgba(255,190,110,0.45)');
    halo.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height * 0.75);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(sunX, sunY, height * 0.032, 0, Math.PI * 2); ctx.fill();

    // Aurora ribbons the Skimmer is named for.
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const y = height * (0.06 + band * 0.045)
          + Math.sin(x * 0.004 + time * 0.35 + band * 1.7) * height * 0.028;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${band === 1 ? '150,240,200' : '110,220,255'},${0.20 - band * 0.045})`;
      ctx.lineWidth = height * (0.035 - band * 0.007);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Drifting cloud banks.
    ctx.fillStyle = 'rgba(255,250,240,0.55)';
    for (let i = 0; i < 14; i++) {
      const cx = ((hash2(i, 41) * 1.4 + time * 0.004 * (1 + i % 3)) % 1.3 - 0.15) * width;
      const cy = height * (0.08 + hash2(i, 43) * 0.3);
      const r = height * (0.018 + hash2(i, 47) * 0.034);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 2.6, r * 0.62, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 1.1, cy + r * 0.18, r * 1.7, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTerrain(camera, state) {
    const step = WORLD.terrainStep;
    const radius = WORLD.terrainRadius;
    const centreX = Math.round((state.x + Math.sin(state.heading) * 1700) / step) * step;
    const centreZ = Math.round((state.z - Math.cos(state.heading) * 1700) / step) * step;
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
        const sunAmount = 0.82 + (heights[j][i + 1] - heights[j][i]) / step * 0.55
          + (heights[j][i] - heights[j + 1][i]) / step * 0.3;
        quads.push({ projected, depth, colour: terrainColour(avgHeight, slope, x0, z0, sunAmount), water: avgHeight < 3 });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const quad of quads) {
      const fog = Math.min(0.72, quad.depth / WORLD.viewDistance);
      ctx.beginPath();
      quad.projected.forEach((p, index) => index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = quad.colour;
      ctx.fill();
      if (fog > 0.04) {
        ctx.fillStyle = `rgba(190,214,232,${fog * 0.55})`;
        ctx.fill();
      }
      if (quad.water) { // sun glitter on the sea
        ctx.fillStyle = 'rgba(255,220,160,0.10)';
        ctx.fill();
      }
    }
  }

  function drawCityAndTrees(camera, state) {
    const sorted = BUILDINGS
      .map((b) => ({ b, base: camera.project({ x: b.x, y: 12, z: b.z }) }))
      .filter((item) => item.base && item.base.depth < 4600)
      .sort((a, b) => b.base.depth - a.base.depth);
    for (const { b, base } of sorted) {
      const top = camera.project({ x: b.x, y: 12 + b.height, z: b.z });
      if (!top) continue;
      const w = Math.max(2, b.width * base.scale);
      const shade = 0.35 + hash2(b.seed, 3) * 0.3;
      ctx.fillStyle = `rgb(${70 * shade + 40 | 0},${86 * shade + 44 | 0},${112 * shade + 52 | 0})`;
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      ctx.fillStyle = 'rgba(255,217,138,0.9)';
      const rows = Math.min(9, Math.max(2, Math.floor(b.height / 22)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 3; c++) {
          if (hash2(b.seed * 7 + r, c * 13) > 0.45) {
            ctx.fillRect(base.x - w / 2 + (c + 0.5) * w / 3 - 1, top.y + (r + 0.6) * (base.y - top.y) / rows, 2, 2.4);
          }
        }
      }
    }
    for (const tree of pineTreesAround(state.x, state.z, 90)) {
      const base = camera.project({ x: tree.x, y: tree.height, z: tree.z });
      if (!base || base.depth > 2600) continue;
      const size = tree.size * base.scale;
      if (size < 2) continue;
      ctx.fillStyle = '#1e4d33';
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - size * 2.1);
      ctx.lineTo(base.x - size * 0.55, base.y);
      ctx.lineTo(base.x + size * 0.55, base.y);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawRunway(camera, time) {
    const half = RUNWAY.width / 2, halfLen = RUNWAY.length / 2;
    const corners = [
      { x: -half, y: 7, z: -halfLen }, { x: half, y: 7, z: -halfLen },
      { x: half, y: 7, z: halfLen }, { x: -half, y: 7, z: halfLen },
    ].map((p) => camera.project(p));
    if (corners.some((p) => !p)) return;
    ctx.beginPath();
    corners.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = '#39424e'; ctx.fill();
    ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 2; ctx.stroke();
    // Centreline dashes and threshold piano keys.
    ctx.fillStyle = '#f4f7fa';
    for (let z = -halfLen + 60; z < halfLen - 40; z += 90) {
      const a = camera.project({ x: -1.6, y: 7.4, z });
      const b = camera.project({ x: 1.6, y: 7.4, z: z + 42 });
      if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(2, Math.abs(b.x - a.x)), Math.max(2, Math.abs(b.y - a.y)));
    }
    for (let i = -3; i <= 3; i++) {
      const a = camera.project({ x: i * 6 - 1.8, y: 7.4, z: halfLen - 70 });
      const b = camera.project({ x: i * 6 + 1.8, y: 7.4, z: halfLen - 14 });
      if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(2, Math.abs(b.x - a.x)), Math.max(2, Math.abs(b.y - a.y)));
    }
    // Pulsing edge and approach lights guide the landing.
    for (let z = -halfLen; z <= halfLen + 240; z += 80) {
      for (const side of [-1, 1]) {
        const p = camera.project({ x: side * (half + 5), y: 9, z });
        if (!p || p.depth > 4200) continue;
        const pulse = 0.65 + 0.35 * Math.sin(time * 4 - z * 0.02);
        ctx.fillStyle = `rgba(255,209,102,${pulse})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 2.6 * p.scale), 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawRings(camera, rings, nextIndex, time) {
    const ordered = [...rings].sort((a, b) =>
      Math.hypot(b.x - camera.pos.x, b.z - camera.pos.z) - Math.hypot(a.x - camera.pos.x, a.z - camera.pos.z));
    for (const ring of ordered) {
      const centre = camera.project(ring);
      if (!centre || centre.depth > 6500) continue;
      const isNext = ring.index === nextIndex;
      const colour = ring.passed ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringLater;
      const points = [];
      for (let i = 0; i <= 44; i++) {
        const angle = (i / 44) * Math.PI * 2 + ring.spin + time * (isNext ? 0.25 : 0.05);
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
      ctx.fillStyle = isNext ? 'rgba(255,209,102,0.13)' : 'rgba(159,216,255,0.06)';
      ctx.fill();
      ctx.shadowColor = colour;
      ctx.shadowBlur = isNext ? 26 : 10;
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(2.5, ring.radius * 0.055 * centre.scale);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Orbiting guide lights make the next ring unmissable.
      for (let i = 0; i < 8; i++) {
        const angle = time * 1.6 + (i / 8) * Math.PI * 2;
        const p = camera.project({
          x: ring.x + Math.cos(angle) * ring.radius,
          y: ring.y + Math.sin(angle) * ring.radius,
          z: ring.z,
        });
        if (!p) continue;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.8, 3.2 * p.scale), 0, Math.PI * 2); ctx.fill();
      }
      if (isNext && centre.depth < 3600) {
        ctx.font = `700 ${Math.max(13, height * 0.021)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(10,24,40,0.55)';
        const label = `${ring.index + 1} · ${ring.label}`;
        const w = ctx.measureText(label).width + 22;
        ctx.beginPath(); ctx.roundRect(centre.x - w / 2, centre.y - ring.radius * centre.scale - 38, w, 28, 14); ctx.fill();
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(label, centre.x, centre.y - ring.radius * centre.scale - 18);
      }
    }
  }

  function drawParticles(camera, particles) {
    for (const particle of particles) {
      const p = camera.project(particle);
      if (!p) continue;
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, particle.life) * 0.5})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, particle.size * p.scale * (1.6 - particle.life)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The Skimmer itself: swept wings, lit canopy, glowing exhaust, banked hard.
  function drawAircraft(state, time) {
    const cx = width / 2;
    const cy = height * 0.66 - state.pitch * height * 0.1;
    const size = Math.min(width, height) * 0.30;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.roll * 0.82);

    // Engine glow and heat shimmer.
    const glow = ctx.createRadialGradient(0, size * 0.30, 2, 0, size * 0.30, size * 0.34);
    glow.addColorStop(0, `rgba(140,220,255,${0.55 + state.throttle * 0.4})`);
    glow.addColorStop(1, 'rgba(140,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, size * 0.30, size * 0.34, 0, Math.PI * 2); ctx.fill();

    const wing = (side) => {
      const gradient = ctx.createLinearGradient(0, 0, side * size, 0);
      gradient.addColorStop(0, '#dfe9f2');
      gradient.addColorStop(0.7, '#8fb4cc');
      gradient.addColorStop(1, '#e86a4e');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(side * size * 0.07, -size * 0.02);
      ctx.lineTo(side * size * 0.98, size * 0.30);
      ctx.lineTo(side * size * 1.0, size * 0.40);
      ctx.lineTo(side * size * 0.34, size * 0.34);
      ctx.lineTo(side * size * 0.10, size * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,60,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
      // Wingtip navigation light: red left, green right.
      ctx.fillStyle = side < 0 ? '#ff5252' : '#52ff8a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(side * size * 0.99, size * 0.36, size * 0.022, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    };
    wing(-1); wing(1);

    // Tailplane and fin.
    ctx.fillStyle = '#a9c6da';
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, size * 0.44); ctx.lineTo(size * 0.34, size * 0.44);
    ctx.lineTo(size * 0.20, size * 0.55); ctx.lineTo(-size * 0.20, size * 0.55);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e86a4e';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.10); ctx.lineTo(size * 0.055, size * 0.52);
    ctx.lineTo(-size * 0.055, size * 0.52); ctx.closePath(); ctx.fill();

    // Fuselage with a lit canopy.
    const body = ctx.createLinearGradient(-size * 0.13, 0, size * 0.13, 0);
    body.addColorStop(0, '#7fa6bf'); body.addColorStop(0.5, '#f2f7fb'); body.addColorStop(1, '#6d93ad');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.12, size * 0.125, size * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,60,0.3)'; ctx.stroke();
    const canopy = ctx.createLinearGradient(0, -size * 0.3, 0, size * 0.05);
    canopy.addColorStop(0, '#bfe9ff'); canopy.addColorStop(1, '#1d4e6e');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.13, size * 0.082, size * 0.20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-size * 0.03, -size * 0.20, size * 0.028, size * 0.09, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Exhaust nozzle.
    ctx.fillStyle = '#26313c';
    ctx.beginPath(); ctx.ellipse(0, size * 0.52, size * 0.062, size * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(150,225,255,${0.65 + Math.sin(time * 31) * 0.2})`;
    ctx.beginPath(); ctx.ellipse(0, size * 0.52, size * 0.036, size * 0.026, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSpeedLines(state) {
    if (state.speed < 88) return;
    ctx.strokeStyle = `rgba(255,255,255,${(state.speed - 88) / 90})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const angle = hash2(i, 99) * Math.PI * 2;
      const r0 = Math.min(width, height) * (0.34 + hash2(i, 7) * 0.3);
      const r1 = r0 + 40 + hash2(i, 8) * 70;
      ctx.beginPath();
      ctx.moveTo(width / 2 + Math.cos(angle) * r0, height / 2 + Math.sin(angle) * r0);
      ctx.lineTo(width / 2 + Math.cos(angle) * r1, height / 2 + Math.sin(angle) * r1);
      ctx.stroke();
    }
  }

  return {
    get size() { return { width, height }; },
    drawScene(game) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const camera = makeCamera(game.state);
      drawSky(game.time, game.sunHeight ?? 0.5);
      drawTerrain(camera, game.state);
      drawCityAndTrees(camera, game.state);
      drawRunway(camera, game.time);
      drawRings(camera, game.rings, game.nextRingIndex, game.time);
      drawParticles(camera, game.particles);
      drawAircraft(game.state, game.time);
      drawSpeedLines(game.state);
      // Gentle vignette focuses the eye on the flight path.
      const vignette = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.max(width, height) * 0.78);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(4,12,24,0.38)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    },
  };
}
