// Flight instruments and mission overlays: airspeed and altitude tapes,
// compass, mission card with sprint clock, fuel/hull/boost gauges, velocity
// vector, glidepath deviation diamond and a cockpit dashboard close-up.
import { PALETTE, AIRCRAFT } from '../config.js';
import {
  altitudeFeet, headingDegrees, speedKnots, heightAboveGround, bearingTo,
} from '../flight-model.js';
import { glidepathHeightAt } from '../terrain/ember-coast.js';
import {
  missionName, missionObjective, missionTrackerText, sprintClockText, MISSION_STAKES,
} from '../missions/sortie-flow.js';
import { formatWindReadout } from '../weather.js';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(8,22,38,0.64)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.48)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function gaugeBar(ctx, x, y, w, label, fraction, colour) {
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(label, x, y - 6);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(6, w * Math.max(0, Math.min(1, fraction))), 13, 6); ctx.fill();
}

function instrumentTape(ctx, x, y, w, h, value, step, format, label, rollFactor = 1) {
  panel(ctx, x, y, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const pixelsPerUnit = (h / (step * 4)) * rollFactor; // burner: numbers stream faster
  const first = Math.floor((value - step * 2.4) / step) * step;
  for (let v = first; v < value + step * 2.6; v += step) {
    const ty = y + h / 2 - (v - value) * pixelsPerUnit;
    if (ty < y + 12 || ty > y + h - 12 || Math.abs(ty - (y + h / 2)) < 27) continue; // off frame + value box
    ctx.fillStyle = 'rgba(234,246,255,0.75)';
    ctx.fillRect(x + w - 18, ty, 9, 1.6);
    if (v >= 0) ctx.fillText(format(v), x + w / 2 - 8, ty + 4);
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath(); ctx.roundRect(x + 3, y + h / 2 - 20, w - 6, 40, 9); ctx.fill();
  ctx.fillStyle = '#14263c';
  ctx.font = '900 31px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(format(Math.round(value)), x + w / 2, y + h / 2 + 11);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '900 18px system-ui, sans-serif';
  ctx.fillText(label, x + w / 2, y + h + 24);
}

function drawCompassStrip(ctx, width, state) {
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
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`HDG ${String(Math.round(heading) % 360).padStart(3, '0')}°`, width / 2, y + h + 34);
  if (state.wind) { // wind arrow on the compass: where the breeze comes from
    const offset = ((state.wind.fromDegrees - heading + 540) % 360) - 180;
    if (Math.abs(offset) < 72) {
      const tx = width / 2 + offset * (w / 150);
      ctx.fillStyle = '#9fd8ff';
      ctx.beginPath();
      ctx.moveTo(tx, y + 6); ctx.lineTo(tx - 5, y + 15); ctx.lineTo(tx + 5, y + 15);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawTargetArrow(ctx, width, height, state, target) {
  if (!target) return;
  const { relative, distance } = bearingTo(state, target);
  const cx = width / 2, cy = height * 0.345;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(relative);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.shadowColor = PALETTE.hudAccent; ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, -height * 0.08);
  ctx.lineTo(12, -height * 0.052);
  ctx.lineTo(4, -height * 0.055);
  ctx.lineTo(4, -height * 0.036);
  ctx.lineTo(-4, -height * 0.036);
  ctx.lineTo(-4, -height * 0.055);
  ctx.lineTo(-12, -height * 0.052);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`${(distance / 1000).toFixed(1)} km`, cx + 44, cy - height * 0.055);
}

// Velocity vector: where the aircraft is actually going, vs where it points.
function drawVelocityVector(ctx, width, height, state) {
  const cx = width / 2 + Math.sin(state.roll) * 26;
  const cy = height * 0.47 - state.verticalSpeed * 7 - state.pitch * 60;
  ctx.strokeStyle = '#7bf1a8';
  ctx.lineWidth = 3.4;
  ctx.shadowColor = '#7bf1a8'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 40, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 40, cy);
  ctx.moveTo(cx, cy - 17); ctx.lineTo(cx, cy - 31);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = '900 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7bf1a8';
  ctx.fillText('VEL', cx, cy + 38);
}

// Glidepath deviation diamond for Mission 2, right of the velocity vector.
function drawGlidepathDiamond(ctx, width, height, state) {
  const error = state.y - glidepathHeightAt(state.z);   // metres above path
  const cx = width * 0.665, cy = height * 0.47;
  const range = height * 0.16;
  panel(ctx, cx - 26, cy - range - 26, 52, range * 2 + 52, 12);
  ctx.strokeStyle = 'rgba(234,246,255,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(cx, cy - range); ctx.lineTo(cx, cy + range); ctx.stroke();
  for (const t of [-1, -0.5, 0.5, 1]) {
    ctx.beginPath(); ctx.arc(cx, cy + t * range, 3.4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(234,246,255,0.85)'; ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(cx - 13, cy); ctx.lineTo(cx + 13, cy);
  ctx.strokeStyle = PALETTE.hudAccent; ctx.lineWidth = 2; ctx.stroke();
  const dy = Math.max(-range, Math.min(range, -error * 1.15));
  ctx.save();
  ctx.translate(cx, cy + dy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = Math.abs(error) < 16 ? '#7bf1a8' : PALETTE.hudAccent;
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
  ctx.fillRect(-8, -8, 16, 16);
  ctx.restore();
  ctx.font = '800 11.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText('GLIDE', cx, cy - range - 9);
  ctx.fillText(error >= 0 ? `+${Math.round(error * 3.281)}ft` : `${Math.round(error * 3.281)}ft`, cx, cy + range + 22);
}

// Persistent key hints along the bottom edge: a new pilot never has to
// guess the controls mid-flight (cockpit framing carries them in the
// dashboard footer instead, where the lower frame is already panel).
function drawKeyHints(ctx, width, height) {
  const label = '↑↓ PITCH   ←→ BANK   W/S THROTTLE   SHIFT BOOST   X DROP';
  ctx.font = '800 18px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 36;
  ctx.fillStyle = 'rgba(8,22,38,0.62)';
  ctx.beginPath(); ctx.roundRect(width / 2 - w / 2, height - 38, w, 32, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(234,246,255,0.92)';
  ctx.fillText(label, width / 2, height - 16);
}

export function drawHud(ctx, width, height, game) {
  const { state, mission } = game;
  drawCompassStrip(ctx, width, state);

  const cockpit = game.cameraFraming === 'cockpit';
  if (!cockpit) {
    const punch = game.cameraFraming === 'hero' ? 0
      : Math.max(0, Math.min(1, state.focalPunch ?? 0));
    instrumentTape(ctx, 38, height * 0.30, 80, height * 0.36, speedKnots(state), 20,
      (v) => String(v), 'SPD KT', 1 + punch * 0.45);
    instrumentTape(ctx, width - 118, height * 0.30, 80, height * 0.36, altitudeFeet(state), 200,
      (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v), 'ALT FT');
  }

  // Mission card, top left: big short lines only — mission, objective,
  // progress/score and the three-mission tracker, readable at thumbnail.
  panel(ctx, 22, 16, 404, mission.stage === 'sprint' ? 170 : 138);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText(missionName(mission), 38, 48);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(missionObjective(mission, game), 38, 80);
  ctx.font = '800 19px system-ui, sans-serif';
  if (mission.stage === 'sprint') ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(mission.stage === 'canyon'
    ? `GATES ${mission.canyonGatesPassed}/3 · POD ${String(game.cargo?.phase ?? 'carried').toUpperCase()}`
    : mission.stage === 'sprint'
      ? `RINGS ${game.ringsPassed}/${game.rings.length} · ${sprintClockText(mission)} · FUEL ${Math.round(state.fuel)}% · BINGO ${Math.max(1, Math.round(state.fuel * 0.129))}m`
      : `SCORE ${game.score} · LAND SOFT`, 38, 110);
  if (mission.stage === 'sprint' && game.rings[game.nextRingIndex]) {
    const next = game.rings[game.nextRingIndex];
    const dist = Math.hypot(state.x - next.x, state.y - next.y, state.z - next.z);
    const near = dist < 500;
    ctx.fillStyle = near && Math.floor(game.time * 3) % 2 === 0 ? '#ffd166' : PALETTE.hudInk;
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(`NEXT GATE: ${next.label} · ${(dist / 1000).toFixed(1)}km`, 38, 140);
  }
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(missionTrackerText(mission), 38, mission.stage === 'sprint' ? 168 : 140);
  // Fuel, hull, throttle and boost state, bottom left.
  if (!cockpit) panel(ctx, 22, game.decision ? height - 106 : height - 138, 244, game.decision ? 84 : 116);
  if (!cockpit) gaugeBar(ctx, 38, game.decision ? height - 72 : height - 104, 212, `FUEL ${Math.round(state.fuel)}%`, state.fuel / 100,
    state.fuel < 22 ? PALETTE.hudDanger : '#ffb35c');
  if (!cockpit) gaugeBar(ctx, 38, game.decision ? height - 40 : height - 72, 212, `HULL ${Math.round(state.hull)}%`, state.hull / 100,
    state.hull < 35 ? PALETTE.hudDanger : PALETTE.ringDone);
  if (!cockpit && !game.decision) gaugeBar(ctx, 38, height - 40, 212,
    state.boosting ? 'BOOST 🔥 BURNING' : `THROTTLE ${Math.round(state.throttle * 100)}%`,
    state.boosting ? 1 : state.throttle,
    state.boosting ? '#ff9a5c' : '#7cc7ff');

  // Vertical speed, ground clearance and coastal wind, bottom right.
  if (!cockpit && !game.decision) {
  panel(ctx, width - 266, height - 158, 244, 136);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '800 18px system-ui, sans-serif';
  const vs = Math.round(state.verticalSpeed * 196.85);
  ctx.fillText(`VERT ${vs > 0 ? '+' : ''}${vs} FT/MIN`, width - 250, height - 122);
  ctx.fillText(`AGL ${Math.round(heightAboveGround(state) * 3.281)} FT`, width - 250, height - 92);
  ctx.fillStyle = state.windshear === 'warning' ? PALETTE.hudDanger : '#9fd8ff';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(state.wind ? formatWindReadout(state.wind) : 'WIND —', width - 250, height - 68);
  ctx.fillStyle = state.stalled || state.windshear === 'warning' ? PALETTE.hudDanger : PALETTE.ringDone;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText(state.stalled ? '⚠ STALL — NOSE DOWN'
    : state.windshear === 'warning' ? '⚠ WINDSHEAR — GO AROUND'
    : state.boosting ? '🔥 BOOST!' : '● AIRSPEED OK', width - 250, height - 40);
  }

  if (state.boosting && game.cameraFraming !== 'hero') {
    // Burner time left before the 25% fuel cutoff spends the reserve.
    const baseBurn = 0.12 + (AIRCRAFT.fuelBurnFull - 0.12)
      * state.throttle * state.throttle;
    const secondsLeft = Math.max(0, state.fuel - AIRCRAFT.boostMinFuel)
      / (baseBurn * AIRCRAFT.boostFuelMultiplier);
    ctx.fillStyle = 'rgba(90,32,8,0.78)';
    ctx.beginPath(); ctx.roundRect(22, 198, 208, 40, 12); ctx.fill();
    ctx.strokeStyle = '#ff9a5c'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9b0';
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText(`BOOST ${secondsLeft.toFixed(1)}s`, 126, 226);
  }

  drawVelocityVector(ctx, width, height, state);
  if (mission.stage === 'approach') drawGlidepathDiamond(ctx, width, height, state);
  drawTargetArrow(ctx, width, height, state, game.currentTarget);

  // Ember Tower radio subtitle, bottom centre above the gauges.
  if (game.radio?.text && game.radio.timeLeft > 0) {
    ctx.font = '700 15.5px system-ui, sans-serif';
    const label = `📻 ${game.radio.speaker}: “${game.radio.text}”`;
    const w = Math.min(width - 560, ctx.measureText(label).width + 44);
    ctx.fillStyle = 'rgba(8,22,38,0.72)';
    const radioY = game.cameraFraming === 'cockpit' ? height * 0.545 : height - 88;
    ctx.beginPath(); ctx.roundRect(width / 2 - w / 2, radioY, w, 40, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(159,216,255,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cfeaff';
    ctx.fillText(label, width / 2, radioY + 26, w - 24);
  }

  if (game.banner && game.bannerTime > 0) {
    ctx.globalAlpha = Math.min(1, game.bannerTime);
    let bannerSize = Math.min(48, width * 0.042);
    ctx.font = `900 ${bannerSize}px system-ui, sans-serif`;
    while (ctx.measureText(game.banner).width > width * 0.9 && bannerSize > 20) {
      bannerSize -= 2;
      ctx.font = `900 ${bannerSize}px system-ui, sans-serif`;
    }
    ctx.textAlign = 'center';
    const w = ctx.measureText(game.banner).width + 52;
    ctx.fillStyle = 'rgba(8,22,38,0.68)';
    ctx.beginPath(); ctx.roundRect(width / 2 - w / 2, Math.max(162, height * 0.21), w, bannerSize + 30, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.65)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.fillText(game.banner, width / 2, Math.max(162, height * 0.21) + bannerSize + 8);
    ctx.globalAlpha = 1;
  }
  if (game.decision) drawFuelDecisionPrompt(ctx, width, height, game.decision);
  if (!cockpit && !game.decision) drawKeyHints(ctx, width, height);
}

// The decision moment, big enough to read at thumbnail size: two
// options, each with its price tag, either side of the nose.
function drawFuelDecisionPrompt(ctx, width, height, decision) {
  const y = height * 0.615, boxW = Math.min(420, width * 0.345), boxH = 74;
  const options = [
    { text: `◀ ${decision.turnHome}`, x: width * 0.035, colour: '#7cc7ff' },
    { text: `${decision.pushOn} ▶`, x: width * 0.965 - boxW, colour: '#ffd166' },
  ];
  ctx.textAlign = 'center';
  for (const option of options) {
    ctx.fillStyle = 'rgba(8,22,38,0.82)';
    ctx.beginPath(); ctx.roundRect(option.x, y, boxW, boxH, 16); ctx.fill();
    ctx.strokeStyle = option.colour; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = option.colour;
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText(option.text, option.x + boxW / 2, y + 49);
  }
}

// Cockpit dashboard close-up: five big round gauges and an artificial
// horizon, drawn over the lower frame for the instrument screenshot.
export function drawCockpitDashboard(ctx, width, height, game) {
  const { state } = game;
  const dashY = height * 0.685;
  const grad = ctx.createLinearGradient(0, dashY, 0, height);
  grad.addColorStop(0, 'rgba(16,30,48,0.88)');
  grad.addColorStop(1, 'rgba(7,15,26,0.97)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, dashY + 46);
  ctx.quadraticCurveTo(width / 2, dashY - 58, width, dashY + 46);
  ctx.lineTo(width, height);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.5)';
  ctx.lineWidth = 2; ctx.stroke();

  const gauges = [
    { label: 'SPEED', value: `${Math.round(speedKnots(state))}`, unit: 'kt', frac: speedKnots(state) / 280, colour: '#7cc7ff' },
    { label: 'ALTITUDE', value: `${Math.round(altitudeFeet(state))}`, unit: 'ft', frac: altitudeFeet(state) / 4000, colour: '#ffd166' },
    { label: 'HEADING', value: `${String(Math.round(headingDegrees(state)) % 360).padStart(3, '0')}°`, unit: 'hdg', frac: headingDegrees(state) / 360, colour: '#eaf6ff' },
    { label: 'FUEL', value: `${Math.round(state.fuel)}%`, unit: 'tank', frac: state.fuel / 100, colour: '#ffb35c' },
    { label: 'HULL', value: `${Math.round(state.hull)}%`, unit: 'frame', frac: state.hull / 100, colour: '#7bf1a8' },
  ];
  const cy = height * 0.848;
  const radius = Math.min(width * 0.064, height * 0.112);
  gauges.forEach((gauge, i) => {
    const cx = width * (0.14 + i * 0.18);
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,24,40,0.92)'; ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,250,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * Math.max(0.02, Math.min(1, gauge.frac)));
    ctx.strokeStyle = gauge.colour; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${radius * 0.56}px system-ui, sans-serif`;
    ctx.fillText(gauge.value, cx, cy + radius * 0.14);
    ctx.fillStyle = gauge.colour;
    ctx.font = `900 ${radius * 0.24}px system-ui, sans-serif`;
    ctx.fillText(gauge.label, cx, cy + radius * 0.50);
    ctx.fillStyle = 'rgba(234,246,255,0.7)';
    ctx.font = `600 ${radius * 0.22}px system-ui, sans-serif`;
    ctx.fillText(gauge.unit, cx, cy - radius * 0.42);
  });

  // Artificial horizon strip above the gauges, banked with the aircraft.
  const hx = width / 2, hy = height * 0.678, hw = width * 0.26, hh = height * 0.052;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(hx - hw / 2, hy - hh / 2, hw, hh, 14); ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate(-state.roll * 0.8);
  ctx.fillStyle = '#3d7ea6'; ctx.fillRect(-hw, -hh, hw * 2, hh);
  ctx.fillStyle = '#8a6a4a'; ctx.fillRect(-hw, state.pitch * 90, hw * 2, hh);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-hw, state.pitch * 90 - 1.5, hw * 2, 3);
  ctx.restore();
  ctx.strokeStyle = PALETTE.hudAccent; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 54, hy); ctx.lineTo(hx - 16, hy); ctx.lineTo(hx, hy + 10);
  ctx.lineTo(hx + 16, hy); ctx.lineTo(hx + 54, hy);
  ctx.stroke();
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`AURORA SKIMMER · ${missionName(game.mission)} · SCORE ${game.score}   ·   ↑↓ pitch  ←→ bank  W/S throttle  Shift boost  X drop  C view`, hx, height - 14);
}

// Mission-select title screen: the three different objectives of one
// sortie as three big cards — rings vs clock, cargo drop, precision
// landing — plus the controls, all readable at thumbnail size.
export function drawTitleScreen(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(5,16,30,0.46)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = `900 ${Math.min(84, width * 0.072)}px system-ui, sans-serif`;
  ctx.fillText('AURORA SKIMMER', width / 2, height * 0.155);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.min(40, width * 0.036)}px system-ui, sans-serif`;
  ctx.fillText('ONE SORTIE · THREE RISKS', width / 2, height * 0.155 + 52);

  const cards = MISSION_STAKES;
  const cardW = Math.min(380, width * 0.305), cardH = 196;
  const gap = 26, totalW = cardW * 3 + gap * 2;
  const startX = width / 2 - totalW / 2, cardY = height * 0.30;
  // Card text auto-fits: shrink the font until the line fits inside the
  // card padding, so long heads (NIGHT LANDING) never clip at the border.
  const fitFont = (text, basePx, maxW) => {
    let px = basePx;
    ctx.font = `900 ${px}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width;
    if (w > maxW) px = Math.max(13, Math.floor(basePx * maxW / w));
    ctx.font = `900 ${px}px system-ui, sans-serif`;
  };
  cards.forEach((card, i) => {
    const x = startX + i * (cardW + gap);
    ctx.fillStyle = 'rgba(8,22,38,0.82)';
    ctx.beginPath(); ctx.roundRect(x, cardY, cardW, cardH, 20); ctx.fill();
    ctx.strokeStyle = card.colour; ctx.lineWidth = 4; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x + 3, cardY + 3, cardW - 6, cardH - 6, 17); ctx.clip();
    const innerW = cardW - 36;
    ctx.fillStyle = card.colour;
    fitFont(card.head, 37, innerW);
    ctx.fillText(card.head, x + cardW / 2, cardY + 58);
    ctx.fillStyle = '#ffffff';
    fitFont(card.goal, 30, innerW);
    ctx.fillText(card.goal, x + cardW / 2, cardY + 116);
    ctx.fillStyle = '#ff9a8a';
    fitFont(card.risk, 24, innerW);
    ctx.fillText(card.risk, x + cardW / 2, cardY + 162);
    ctx.restore();
  });

  ctx.fillStyle = '#ffd166';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('ONE FUEL TANK · ONE HULL — SPEND BOTH WISELY', width / 2, cardY + cardH + 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText('↑↓ PITCH   ←→ BANK   W/S THROTTLE   SHIFT BOOST   X DROP', width / 2, cardY + cardH + 94);
  const bw = 320, bh = 62, bx = width / 2 - bw / 2, by = cardY + cardH + 112;
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 33); ctx.fill();
  ctx.fillStyle = '#14263c';
  ctx.font = '900 28px system-ui, sans-serif';
  ctx.fillText('▶  TAKE OFF', width / 2, by + 44);
  game.takeoffButton = { x: bx, y: by, w: bw, h: bh };
}

export function drawEndScreen(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(5,16,30,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = game.won ? PALETTE.ringDone : PALETTE.hudDanger;
  ctx.font = `900 ${Math.min(58, width * 0.055)}px system-ui, sans-serif`;
  ctx.fillText(game.won ? 'MISSION COMPLETE' : 'MISSION OVER', width / 2, height * 0.28);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText(game.endMessage, width / 2, height * 0.28 + 46);
  drawSortieDebrief(ctx, width, height, game);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Press R or click to fly again', width / 2, height * 0.36 + 398);
}

// Pause / help overlay: controls and scoring rules over a dimmed scene,
// toggled with H or P so a new pilot never guesses the keys.
export function drawPauseHelpOverlay(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(5,16,30,0.62)';
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(620, width * 0.62), h = Math.min(470, height * 0.72);
  const x = width / 2 - w / 2, y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(game.phase === 'paused' ? 'PAUSED — PILOT NOTES' : 'PILOT NOTES', width / 2, y + 52);
  ctx.fillStyle = PALETTE.hudInk;
  ctx.font = '600 16.5px system-ui, sans-serif';
  const lines = [
    '↑ ↓  pitch          ← →  bank & turn          hold mouse to steer',
    'W / S  throttle          Shift  boost (+300/ring, triple fuel)',
    'C  cockpit view          P  pause          H  help          R  restart',
    '',
    'Mission 1 · Ring Sprint — six rings out and back inside par.',
    'Clean threads, low passes and boost finishes earn bonuses;',
    'grazing a ring bends the frame. Watch the fuel gauge.',
    '',
    'Mission 2 · Canyon Cargo Drop — thread the three low teal',
    'gates, watch the impact reticle, press X to drop the pod',
    'on the harbour platform bullseye. Low and slow pays.',
    '',
    'Mission 3 · Precision Approach — ride the glidepath gates,',
    'keep the PAPI two-white two-red, land centreline, in the',
    'amber touchdown zone, softer than 120 ft/min for Feather.',
    '',
    'Ember Tower calls the coastal wind on the radio —',
    'crosswind drift and harbour gusts are real. Fly the numbers.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, y + 96 + i * 27));
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(game.phase === 'paused' ? 'Press P to resume' : 'Press H to close', width / 2, y + h - 26);
}

// Sortie debrief: the scored breakdown panel behind the end screen —
// rings, sprint clock, landing grade and what the frame brought home.
export function drawSortieDebrief(ctx, width, height, game) {
  const w = Math.min(560, width * 0.56), h = 356;
  const x = width / 2 - w / 2, y = height * 0.36;
  panel(ctx, x, y, w, h, 18);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('SORTIE DEBRIEF · EMBER COAST', x + 30, y + 38);
  const rows = [
    ['RINGS', `${game.ringsPassed} / ${game.rings.length}`],
    ['Sprint', `${game.mission.sprintSeconds.toFixed(0)}s${game.mission.sprintParBonus ? ' · inside par +' + game.mission.sprintParBonus : ''}`],
    ['Boost burned', `${game.mission.boostSeconds.toFixed(0)}s on the burner`],
    ['Cargo drop', game.mission.cargoNote || '—'],
    ['Landing grade', game.mission.landingGrade || '—'],
    ['FUEL%', `${Math.round(game.state.fuel)}%`],
    ['HULL%', `${Math.round(game.state.hull)}%`],
  ];
  ctx.font = '600 16.5px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = 'rgba(234,246,255,0.78)';
    ctx.fillText(label, x + 30, y + 78 + i * 34);
    ctx.fillStyle = PALETTE.hudInk;
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 30, y + 78 + i * 34);
    ctx.textAlign = 'left';
  });
  ctx.strokeStyle = 'rgba(159,216,255,0.4)';
  ctx.beginPath(); ctx.moveTo(x + 30, y + h - 58); ctx.lineTo(x + w - 30, y + h - 58); ctx.stroke();
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', x + 30, y + h - 22);
  ctx.textAlign = 'right';
  ctx.fillText(String(game.score), x + w - 30, y + h - 22);
  ctx.textAlign = 'left';
}
