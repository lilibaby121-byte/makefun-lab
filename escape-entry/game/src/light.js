// light.js — one visible flashlight: near-black composite, stepped cone, dust, grain, vignette
import { INK, COPPER, LAMP, BLACK, STEPS, hexToRgba, makeRng, makeGrainTile } from './palette.js';
import { W, H } from './rooms.js';

export const LENS = { x: 640, y: 668 };

function sector(ctx, x, y, radius, angle, half) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, radius, angle - half, angle + half);
  ctx.closePath();
}

export function makeLightRenderer() {
  const shade = document.createElement('canvas');
  shade.width = W;
  shade.height = H;
  const sctx = shade.getContext('2d');
  const grain = makeGrainTile(20261221);
  const rng = makeRng(7421963);
  const dust = [];
  for (let i = 0; i < 240; i++) {
    dust.push({
      x: rng() * W,
      y: 60 + rng() * 560,
      r: 0.8 + rng() * 1.9,
      drift: 4 + rng() * 14,
      phase: rng() * Math.PI * 2,
    });
  }

  function draw(ctx, state, view) {
    const flicker = state.fx.find((e) => e.kind === 'powerFlicker');
    let dark = 0.88; // cone outside keeps 12% of the outline, inside the 8-12% band
    if (flicker && view.now - flicker.born < 0.7) {
      dark = 0.88 - 0.35 * Math.abs(Math.sin((view.now - flicker.born) * 40));
    }
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = `rgba(3,5,9,${dark})`;
    sctx.fillRect(0, 0, W, H);

    const dx = view.aim.x - LENS.x;
    const dy = view.aim.y - LENS.y;
    const angle = Math.atan2(dy, dx);
    const dist = Math.hypot(dx, dy);
    const stretch = view.stretch || 1; // fast sweep stretches the cone 20-30%
    const length = Math.min(940, (dist + 380) * stretch);
    const half = 0.56 / Math.sqrt(stretch);

    if (view.lightOn) {
      // Feathered cone in discrete bands: outer bands cut less darkness.
      sctx.globalCompositeOperation = 'destination-out';
      for (let band = 0; band < 8; band++) {
        const t = band / 8;
        sctx.fillStyle = `rgba(0,0,0,${STEPS[Math.min(4, band)] * 0.62})`;
        sector(sctx, LENS.x, LENS.y, length * (1 - t * 0.55), angle, half * (1 - t * 0.45));
        sctx.fill();
      }
      // Bright core where the beam lands.
      sctx.fillStyle = 'rgba(0,0,0,0.55)';
      sctx.beginPath();
      sctx.ellipse(view.aim.x, view.aim.y, 150 * stretch, 104, angle, 0, Math.PI * 2);
      sctx.fill();
    }
    ctx.drawImage(shade, 0, 0);

    if (view.lightOn) {
      // Warm tint, near bright and far dark, still stepped: bands stack at the lens.
      ctx.globalCompositeOperation = 'screen';
      for (let band = 0; band < 5; band++) {
        ctx.fillStyle = hexToRgba(COPPER, 0.055);
        sector(ctx, LENS.x, LENS.y, length * (1 - band * 0.18), angle, half * (1 - band * 0.12));
        ctx.fill();
      }
      ctx.fillStyle = hexToRgba(LAMP, 0.1);
      ctx.beginPath();
      ctx.ellipse(view.aim.x, view.aim.y, 128 * stretch, 88, angle, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      if (view.dustOn) {
        for (const p of dust) {
          const px = p.x + Math.sin(view.now * 0.4 + p.phase) * 9;
          const py = p.y + ((view.now * p.drift + p.phase * 30) % 560) * 0.12;
          const pdx = px - LENS.x;
          const pdy = py - LENS.y;
          const pd = Math.hypot(pdx, pdy);
          if (pd > length) continue;
          let da = Math.atan2(pdy, pdx) - angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          if (Math.abs(da) > half) continue;
          const near = 1 - pd / length;
          ctx.fillStyle = hexToRgba(LAMP, STEPS[Math.floor(near * 4.99)] * 0.75);
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Stepped vignette: five hard rings, never a smooth gradient.
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = `rgba(0,0,0,${STEPS[i] * 0.34})`;
      ctx.lineWidth = 30;
      ctx.strokeRect(i * 26 - 12, i * 20 - 8, W - i * 52 + 24, H - i * 40 + 16);
    }
    // Grain, offset by whole tiles so it crawls without blending.
    const ox = view.shot ? 0 : Math.floor(view.now * 12) % 256;
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (let x = -256; x < W; x += 256) {
      for (let y = 0; y < H; y += 256) ctx.drawImage(grain, x + ox, y);
    }
    ctx.restore();
  }

  function drawFlashlightBody(ctx, view) {
    const angle = Math.atan2(view.aim.y - LENS.y, view.aim.x - LENS.x);
    ctx.save();
    ctx.translate(LENS.x, LENS.y);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = BLACK;
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.lineTo(17, 0);
    ctx.lineTo(11, 58);
    ctx.lineTo(-11, 58);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hexToRgba(COPPER, 0.85);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = view.lightOn ? LAMP : hexToRgba(COPPER, 0.4);
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    if (view.lightOn) {
      ctx.fillStyle = hexToRgba(LAMP, 0.35);
      ctx.beginPath();
      ctx.arc(0, -4, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return { draw, drawFlashlightBody };
}
