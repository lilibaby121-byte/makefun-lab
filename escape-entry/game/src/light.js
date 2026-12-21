// light.js — flashlight as hole-punch + warm lift: radial spot, narrow tail, dust, noise, vignette
import { INK, COPPER, LAMP, BLACK, hexToRgba, makeRng, makeGrainTile } from './palette.js';
import { W, H } from './rooms.js';

export const LENS = { x: 640, y: 650 };
const SPOT_R = 240; // 220-260px radial spot, never a triangle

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
  const noise = makeGrainTile(W, H, 20261221); // native 1px grain, drawn 1:1
  const rng = makeRng(7421963);
  const dust = [];
  for (let i = 0; i < 26; i++) { // 20-30 motes inside the spot only
    dust.push({
      a: rng() * Math.PI * 2,
      d: Math.sqrt(rng()) * 0.92,
      r: 1 + rng() * 0.5, // 1-1.5px, not snow
      alpha: 0.2 + rng() * 0.1,
      drift: 3 + rng() * 8,
      phase: rng() * Math.PI * 2,
    });
  }

  function draw(ctx, state, view) {
    const flicker = state.fx.find((e) => e.kind === 'powerFlicker');
    let dark = 0.9; // outside the spot only 10% outline survives (8-12% band)
    if (flicker && view.now - flicker.born < 0.7) {
      dark = 0.9 - 0.3 * Math.abs(Math.sin((view.now - flicker.born) * 40));
    }
    // 1) Lighting layer: near-black at 0.90 over the fully-coloured room.
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, W, H);
    sctx.globalAlpha = dark;
    sctx.fillStyle = INK;
    sctx.fillRect(0, 0, W, H);
    sctx.globalAlpha = 1;

    const stretch = Math.min(1.15, view.stretch || 1); // fast sweep elongates 1.15x
    const moveAngle = view.moveAngle || 0;
    if (view.lightOn) {
      sctx.globalCompositeOperation = 'destination-out';
      // Faint beam hint first: gradient sector fading to nothing at the lens,
      // so it can never read as a flat vertical band. The round pool is the
      // bright area; its bounding box stays ~1:1 (stretch caps at 1.15).
      const toLens = Math.atan2(LENS.y - view.aim.y, LENS.x - view.aim.x);
      const tailLen = Math.hypot(LENS.x - view.aim.x, LENS.y - view.aim.y);
      const tail = sctx.createRadialGradient(
        view.aim.x, view.aim.y, SPOT_R * 0.55,
        view.aim.x, view.aim.y, Math.max(tailLen, SPOT_R),
      );
      tail.addColorStop(0, 'rgba(0,0,0,0.14)');
      tail.addColorStop(0.6, 'rgba(0,0,0,0.07)');
      tail.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = tail;
      sector(sctx, view.aim.x, view.aim.y, tailLen, toLens, 13 * Math.PI / 180);
      sctx.fill();
      // 2) Punch the hole: destination-out radial gradient, 5 stops, soft tail.
      // Equal x/y radius: a true circle centred on the pointer, no clip rect.
      sctx.save();
      sctx.translate(view.aim.x, view.aim.y);
      sctx.rotate(moveAngle);
      sctx.scale(stretch, 1);
      const hole = sctx.createRadialGradient(0, 0, 0, 0, 0, SPOT_R);
      hole.addColorStop(0, 'rgba(0,0,0,1)');
      hole.addColorStop(0.45, 'rgba(0,0,0,0.85)');
      hole.addColorStop(0.72, 'rgba(0,0,0,0.5)');
      hole.addColorStop(0.9, 'rgba(0,0,0,0.18)');
      hole.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = hole;
      sctx.beginPath();
      sctx.arc(0, 0, SPOT_R, 0, Math.PI * 2);
      sctx.fill();
      sctx.restore();
      sctx.globalCompositeOperation = 'source-over';
    }
    // 3) One drawImage of the lighting layer onto the room.
    ctx.drawImage(shade, 0, 0);

    if (view.lightOn) {
      // 4) Warm colour of the light itself: 'lighter', 0.35 at centre to 0.
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(view.aim.x, view.aim.y);
      ctx.rotate(moveAngle);
      ctx.scale(stretch, 1);
      const warm = ctx.createRadialGradient(0, 0, 0, 0, 0, SPOT_R);
      warm.addColorStop(0, hexToRgba(COPPER, 0.35));
      warm.addColorStop(0.45, hexToRgba(COPPER, 0.2));
      warm.addColorStop(0.75, hexToRgba(COPPER, 0.07));
      warm.addColorStop(1, hexToRgba(COPPER, 0));
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(0, 0, SPOT_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';

      if (view.dustOn) {
        for (const p of dust) {
          const wob = Math.sin(view.now * 0.35 + p.phase) * 7;
          const px = view.aim.x + Math.cos(p.a) * p.d * SPOT_R * 0.9 + wob;
          const py = view.aim.y + Math.sin(p.a) * p.d * SPOT_R * 0.9
            + ((view.now * p.drift + p.phase * 20) % 40) - 20;
          ctx.fillStyle = hexToRgba(LAMP, p.alpha * (1 - p.d * 0.6));
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Full-frame 1px grain (not just in the spot), alpha baked at 0.04, 1:1.
    ctx.drawImage(noise, 0, 0);
    // Vignette on the very top: transparent centre, corners black 0.55.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.65, 'rgba(0,0,0,0.18)');
    vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  function drawFlashlightBody(ctx, view) {
    const angle = Math.atan2(view.aim.y - LENS.y, view.aim.x - LENS.x);
    ctx.save();
    ctx.translate(LENS.x, LENS.y); // y=650, inside the canvas, above the bottom bar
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
