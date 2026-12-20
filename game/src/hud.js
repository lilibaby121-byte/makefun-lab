// Flight instruments and mission overlays: altitude, airspeed and heading
// tapes, compass, fuel and hull gauges, target arrow and end screens.
import { PALETTE } from './config.js';
import { altitudeFeet, headingDegrees, speedKnots, heightAboveGround, bearingTo } from './physics.js';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(8,22,38,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function gaugeBar(ctx, x, y, w, label, fraction, colour) {
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(label, x, y - 5);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 10, 5); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(6, w * Math.max(0, Math.min(1, fraction))), 10, 5); ctx.fill();
}

function instrumentTape(ctx, x, y, w, h, value, step, format, label) {
  panel(ctx, x, y, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const pixelsPerUnit = h / (step * 4);
  const first = Math.floor((value - step * 2.4) / step) * step;
  for (let v = first; v < value + step * 2.6; v += step) {
    const ty = y + h / 2 - (v - value) * pixelsPerUnit;
    ctx.fillStyle = 'rgba(234,246,255,0.75)';
    ctx.fillRect(x + w - 14, ty, 9, 1.6);
    if (v >= 0) ctx.fillText(format(v), x + w / 2 - 4, ty + 4);
  }
  ctx.restore();
  // Current-value window in the middle of the tape.
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath(); ctx.roundRect(x + 4, y + h / 2 - 15, w - 8, 30, 8); ctx.fill();
  ctx.fillStyle = '#14263c';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(format(Math.round(value)), x + w / 2, y + h / 2 + 6);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(label, x + w / 2, y + h + 16);
}

function drawCompass(ctx, width, state) {
  const w = Math.min(430, width * 0.44), h = 44;
  const x = width / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, h, 12);
  const heading = headingDegrees(state);
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let deg = -90; deg <= 90; deg += 15) {
    const absolute = ((Math.round((heading + deg) / 15) * 15) % 360 + 360) % 360;
    const offset = ((absolute - heading + 540) % 360) - 180;
    const tx = width / 2 + offset * (w / 150);
    if (tx < x + 8 || tx > x + w - 8) continue;
    const label = absolute % 45 === 0 ? points[absolute / 45] : String(Math.round(absolute / 10) % 36).padStart(2, '0');
    ctx.fillStyle = absolute % 90 === 0 ? PALETTE.hudAccent : PALETTE.hudInk;
    ctx.fillText(label, tx, y + 28);
    ctx.fillRect(tx - 0.8, y + h - 10, 1.6, 7);
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudDanger;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, y + h + 2); ctx.lineTo(width / 2 + 7, y + h + 2); ctx.lineTo(width / 2, y + h + 12);
  ctx.closePath(); ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`HDG ${String(Math.round(heading)).padStart(3, '0')}°`, width / 2, y + h + 30);
}

function drawTargetArrow(ctx, width, height, state, target) {
  if (!target) return;
  const { relative, distance } = bearingTo(state, target);
  const cx = width / 2, cy = height * 0.40;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(relative);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.shadowColor = PALETTE.hudAccent; ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, -height * 0.085);
  ctx.lineTo(13, -height * 0.055);
  ctx.lineTo(4, -height * 0.058);
  ctx.lineTo(4, -height * 0.038);
  ctx.lineTo(-4, -height * 0.038);
  ctx.lineTo(-4, -height * 0.058);
  ctx.lineTo(-13, -height * 0.055);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`${(distance / 1000).toFixed(1)} km`, cx, cy - height * 0.105);
}

export function drawHud(ctx, width, height, game) {
  const { state } = game;
  drawCompass(ctx, width, state);

  // Airspeed tape left, altitude tape right: the classic flight pairing.
  instrumentTape(ctx, 22, height * 0.30, 86, height * 0.36, speedKnots(state), 20,
    (v) => String(v), 'KNOTS');
  instrumentTape(ctx, width - 108, height * 0.30, 86, height * 0.36, altitudeFeet(state), 200,
    (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v), 'ALT FT');

  // Mission card, top left.
  panel(ctx, 22, 16, 252, 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('AURORA SKIMMER', 38, 42);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(game.objectiveText, 38, 66);
  ctx.fillText(`Rings ${game.ringsPassed}/${game.rings.length}   Score ${game.score}`, 38, 90);
  ctx.fillText(`Time ${game.elapsed.toFixed(0)}s`, 38, 110);

  // Fuel, hull and throttle, bottom left.
  panel(ctx, 22, height - 128, 236, 106);
  gaugeBar(ctx, 38, height - 92, 204, `FUEL ${Math.round(state.fuel)}%`, state.fuel / 100,
    state.fuel < 22 ? PALETTE.hudDanger : '#ffb35c');
  gaugeBar(ctx, 38, height - 58, 204, `HULL ${Math.round(state.hull)}%`, state.hull / 100,
    state.hull < 35 ? PALETTE.hudDanger : PALETTE.ringDone);
  gaugeBar(ctx, 38, height - 24, 204, `THROTTLE ${Math.round(state.throttle * 100)}%`, state.throttle, '#7cc7ff');

  // Vertical speed and ground clearance, bottom right.
  panel(ctx, width - 258, height - 128, 236, 106);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '700 14px system-ui, sans-serif';
  const vs = Math.round(state.verticalSpeed * 196.85);
  ctx.fillText(`VERT SPEED  ${vs > 0 ? '+' : ''}${vs} ft/min`, width - 242, height - 92);
  ctx.fillText(`ABOVE GROUND  ${Math.round(heightAboveGround(state) * 3.281)} ft`, width - 242, height - 62);
  ctx.fillStyle = state.stalled ? PALETTE.hudDanger : PALETTE.ringDone;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(state.stalled ? '⚠ STALL — NOSE DOWN' : '● AIRSPEED OK', width - 242, height - 30);

  drawTargetArrow(ctx, width, height, state, game.currentTarget);

  if (game.banner && game.bannerTime > 0) {
    ctx.globalAlpha = Math.min(1, game.bannerTime);
    ctx.font = `900 ${Math.min(44, width * 0.042)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,22,38,0.55)';
    const w = ctx.measureText(game.banner).width + 56;
    ctx.beginPath(); ctx.roundRect(width / 2 - w / 2, height * 0.17, w, 62, 18); ctx.fill();
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.fillText(game.banner, width / 2, height * 0.17 + 43);
    ctx.globalAlpha = 1;
  }
}

export function drawTitleScreen(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(5,16,30,0.42)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = `900 ${Math.min(76, width * 0.07)}px system-ui, sans-serif`;
  ctx.fillText('AURORA SKIMMER', width / 2, height * 0.24);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = `700 ${Math.min(25, width * 0.026)}px system-ui, sans-serif`;
  ctx.fillText('Ring Runner over Ember Coast', width / 2, height * 0.24 + 44);
  ctx.font = '600 17px system-ui, sans-serif';
  const lines = [
    'Thread six sky-rings along the coast, then land back on the home runway.',
    'Full throttle is fast but thirsty — glide the descents and save fuel for the landing.',
    '',
    '↑ ↓ pitch      ← → bank & turn      W / S throttle      hold mouse to steer',
    'P pause      R restart      Enter / click to take off',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height * 0.40 + i * 30));
  const bw = 280, bh = 58, bx = width / 2 - bw / 2, by = height * 0.40 + lines.length * 30 + 26;
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 29); ctx.fill();
  ctx.fillStyle = '#14263c';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('▶  TAKE OFF', width / 2, by + 38);
  game.takeoffButton = { x: bx, y: by, w: bw, h: bh };
}

export function drawEndScreen(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(5,16,30,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = game.won ? PALETTE.ringDone : PALETTE.hudDanger;
  ctx.font = `900 ${Math.min(58, width * 0.055)}px system-ui, sans-serif`;
  ctx.fillText(game.won ? 'MISSION COMPLETE' : 'MISSION OVER', width / 2, height * 0.30);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText(game.endMessage, width / 2, height * 0.30 + 46);
  ctx.font = '600 18px system-ui, sans-serif';
  const rows = [
    `Rings threaded   ${game.ringsPassed} / ${game.rings.length}`,
    `Fuel remaining   ${Math.round(game.state.fuel)}%`,
    `Hull remaining   ${Math.round(game.state.hull)}%`,
    `Flight time      ${game.elapsed.toFixed(0)} seconds`,
    `FINAL SCORE      ${game.score}`,
  ];
  rows.forEach((row, i) => ctx.fillText(row, width / 2, height * 0.44 + i * 34));
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Press R or click to fly again', width / 2, height * 0.44 + rows.length * 34 + 34);
}
