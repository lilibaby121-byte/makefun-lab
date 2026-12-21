// render.js — gothic silhouette rooms: pointed arches, clustered columns, iron grilles, book spines
import { INK, SLATE, FLOOR, STEEL, COPPER, LAMP, DANGER, PARCHMENT, BLACK, hexToRgba, makeRng } from './palette.js';
import { W, H, FLOOR_Y, ROOMS } from './rooms.js';

function archPath(ctx, x, y, w, h) {
  // Pointed arch, width:height = 1:3 on the decorative arcade.
  const spring = y + h * 0.34;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, spring);
  ctx.quadraticCurveTo(x, y + h * 0.1, x + w / 2, y);
  ctx.quadraticCurveTo(x + w, y + h * 0.1, x + w, spring);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function clusteredColumn(ctx, x, y, h) {
  ctx.fillStyle = BLACK;
  for (const dx of [-16, 0, 16]) ctx.fillRect(x + dx - 6, y, 12, h);
  ctx.fillRect(x - 30, y - 14, 60, 16);        // capital
  ctx.fillRect(x - 30, y + h - 4, 60, 18);     // base
  ctx.strokeStyle = hexToRgba(STEEL, 0.5);
  ctx.lineWidth = 1.5;
  for (const dx of [-16, 0, 16]) {
    ctx.beginPath();
    ctx.moveTo(x + dx + 6, y);
    ctx.lineTo(x + dx + 6, y + h);
    ctx.stroke();
  }
}

function bookSpines(ctx, x, y, w, seed, view) {
  const shelfH = 92;
  // Shelf frame: a black case slightly larger than the row, lit top edge.
  ctx.fillStyle = BLACK;
  ctx.fillRect(x - 12, y - shelfH - 14, w + 24, shelfH + 24);
  const frameLit = view && view.lightOn
    && Math.hypot(view.aim.x - (x + w / 2), view.aim.y - (y - shelfH / 2)) < 300;
  if (frameLit) {
    ctx.fillStyle = hexToRgba(COPPER, 0.85);
    ctx.fillRect(x - 12, y - shelfH - 14, w + 24, 1.5);
  }
  const rng = makeRng(seed);
  let cx = x;
  while (cx < x + w - 10) {
    const bw = 10 + Math.floor(rng() * 9);            // width 10-18px
    const bh = shelfH * (0.6 + rng() * 0.4);          // height 60-100% of shelf
    // Vertical spines: slate/steel steps against the black case, never
    // black-on-black (that left only the warm top edge: horizontal dashes).
    ctx.fillStyle = [SLATE, '#232D42', '#2A3650', STEEL][Math.floor(rng() * 4)];
    ctx.fillRect(cx, y - bh, bw, bh);
    ctx.fillStyle = BLACK; // 1px vertical seam between spines
    ctx.fillRect(cx + bw - 1, y - bh, 1, bh);
    const lit = view && view.lightOn
      && Math.hypot(view.aim.x - (cx + bw / 2), view.aim.y - (y - bh)) < 260;
    if (lit) { // 1px warm edge only on spines the spot actually reaches
      ctx.fillStyle = hexToRgba(COPPER, 0.9);
      ctx.fillRect(cx, y - bh, bw, 1);
    }
    cx += bw + 2 + Math.floor(rng() * 4);
  }
  ctx.fillStyle = BLACK;
  ctx.fillRect(x - 12, y, w + 24, 10);
}

function ironGrille(ctx, x, y, w, h, bars) {
  ctx.fillStyle = BLACK;
  for (let i = 0; i <= bars; i++) {
    const bx = x + (w / bars) * i;
    ctx.fillRect(bx - 3, y, 6, h);
    ctx.beginPath();
    ctx.moveTo(bx - 6, y);
    ctx.lineTo(bx, y - 16);
    ctx.lineTo(bx + 6, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(x - 6, y + h * 0.32, w + 12, 8);
  ctx.fillRect(x - 6, y + h * 0.72, w + 12, 8);
}

const HORIZON_Y = 472; // wall/floor boundary: objects stand on something

function wallAndFloor(ctx, roomIndex) {
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = SLATE; // back wall #1C2333 down to the horizon
  ctx.fillRect(0, 44, W, HORIZON_Y - 44);
  ctx.fillStyle = FLOOR; // floor #151B28, one lightness step below the wall
  ctx.fillRect(0, HORIZON_Y, W, H - HORIZON_Y);
  // Skirting shadow band where wall meets floor.
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, HORIZON_Y - 32, W, 32);
  // Perspective tile lines converging to the vanishing point, very dark.
  ctx.strokeStyle = hexToRgba(STEEL, 0.15);
  ctx.lineWidth = 2;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 70, HORIZON_Y);
    ctx.lineTo(W / 2 + i * 210, H);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, HORIZON_Y - 2, W, 3); // the horizon line itself
  // Stepped wall panels, five lightness steps, no smooth shading.
  const rng = makeRng(1000 + roomIndex * 77);
  for (let i = 0; i < 26; i++) {
    const px = Math.floor(rng() * 24) * 54;
    const py = 60 + Math.floor(rng() * 9) * 62;
    ctx.fillStyle = hexToRgba(STEEL, [0.08, 0.18, 0.35][Math.floor(rng() * 3)]);
    ctx.fillRect(px, py, 52, 60);
  }
  // Decorative pointed arcade, each arch 90 wide and 270 tall (1:3).
  for (let i = 0; i < 6; i++) {
    const ax = 70 + i * 205;
    archPath(ctx, ax, 120, 90, 270);
    ctx.fillStyle = hexToRgba(INK, 0.55);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(STEEL, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  clusteredColumn(ctx, 44, 150, FLOOR_Y - 150);
  clusteredColumn(ctx, W - 44, 150, FLOOR_Y - 150);
  // Floor depth bands below the horizon, flat steps only.
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = hexToRgba(STEEL, [0.08, 0.18, 0.08, 0.18][i]);
    ctx.fillRect(0, HORIZON_Y + 34 + i * 52, W, 3);
  }
}

function scenery(ctx, roomIndex, view) {
  if (roomIndex === 0) {
    bookSpines(ctx, 96, 470, 300, 11, view);
    bookSpines(ctx, 96, 560, 300, 23, view);
    bookSpines(ctx, 820, 470, 240, 37, view);
    // Ladder leaning on the shelves.
    ctx.strokeStyle = BLACK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(452, FLOOR_Y);
    ctx.lineTo(512, 300);
    ctx.moveTo(492, FLOOR_Y);
    ctx.lineTo(548, 300);
    ctx.stroke();
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      ctx.beginPath();
      ctx.moveTo(452 + 60 * t, FLOOR_Y - 312 * t);
      ctx.lineTo(492 + 56 * t, FLOOR_Y - 312 * t);
      ctx.stroke();
    }
    // Reading desk and globe, pure silhouettes.
    ctx.fillStyle = BLACK;
    ctx.fillRect(700, 520, 210, 16);
    ctx.fillRect(716, 536, 14, 76);
    ctx.fillRect(880, 536, 14, 76);
    ctx.beginPath();
    ctx.arc(805, 468, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(STEEL, 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(805, 468, 44, 16, 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = BLACK;
    ctx.fillRect(796, 508, 18, 14);
  } else if (roomIndex === 1) {
    // Pipes and cable trays along the ceiling.
    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 84, W, 22);
    ctx.fillRect(0, 122, W, 12);
    for (let i = 0; i < 9; i++) ctx.fillRect(90 + i * 140, 78, 16, 62);
    ctx.strokeStyle = BLACK;
    ctx.lineWidth = 7;
    for (const x of [330, 470, 850]) {
      ctx.beginPath();
      ctx.moveTo(x, 106);
      ctx.quadraticCurveTo(x + 26, 240, x - 8, 330);
      ctx.stroke();
    }
    // Generator boxes and a danger sign (the one red accent).
    ctx.fillStyle = BLACK;
    ctx.fillRect(420, 486, 150, 126);
    ctx.fillRect(760, 516, 130, 96);
    ctx.strokeStyle = hexToRgba(STEEL, 0.4);
    ctx.lineWidth = 2;
    ctx.strokeRect(420, 486, 150, 126);
    ctx.strokeRect(760, 516, 130, 96);
    ctx.fillStyle = DANGER;
    ctx.beginPath();
    ctx.moveTo(495, 400);
    ctx.lineTo(535, 468);
    ctx.lineTo(455, 468);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = LAMP;
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 495, 460);
    ironGrille(ctx, 96, 150, 150, 210, 5);
  } else {
    bookSpines(ctx, 92, 470, 260, 51, view);
    bookSpines(ctx, 92, 560, 260, 67, view);
    // Archivist desk, chair, stacked files.
    ctx.fillStyle = BLACK;
    ctx.fillRect(430, 528, 300, 16);
    ctx.fillRect(448, 544, 16, 68);
    ctx.fillRect(696, 544, 16, 68);
    ctx.fillRect(560, 452, 90, 76);
    ctx.fillRect(572, 428, 66, 24);
    ctx.fillRect(806, 470, 18, 142);
    ctx.fillRect(780, 470, 70, 16);
    // Grilled window, dark: the flashlight stays the only light.
    archPath(ctx, 806, 130, 110, 330);
    ctx.fillStyle = hexToRgba(INK, 0.8);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(STEEL, 0.6);
    ctx.lineWidth = 3;
    ctx.stroke();
    ironGrille(ctx, 822, 210, 78, 240, 3);
    // Stepped rug border.
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = hexToRgba(i === 1 ? DANGER : STEEL, 0.5);
      ctx.lineWidth = 3;
      ctx.strokeRect(430 + i * 18, 632 + i * 8, 420 - i * 36, 52 - i * 16);
    }
  }
}

function rim(ctx, spot, view) {
  const swept = view.aim.x > spot.x - 30 && view.aim.x < spot.x + spot.w + 30
    && view.aim.y > spot.y - 30 && view.aim.y < spot.y + spot.h + 30;
  const hovered = view.hoverId === spot.id;
  let alpha = 0.38;
  if (swept) alpha = 0.62 + 0.38 * Math.sin(view.now * Math.PI * 2 / 1.5); // 1.5s breathing
  if (hovered) alpha = 0.55 + 0.45 * view.hoverT;                            // 150ms answer
  ctx.strokeStyle = hexToRgba(COPPER, Math.max(0.15, alpha));
  ctx.lineWidth = hovered ? 3.5 : 2.2;
  ctx.strokeRect(spot.x, spot.y, spot.w, spot.h);
}

// Labels draw AFTER the lighting layer (boot calls this post-light), so a
// lit label is genuinely readable: parchment chip, ink text. Only spots
// within 300px of the pointer light up; the rest stay near-invisible.
export function drawLabels(ctx, state, view) {
  for (const spot of ROOMS[state.room].spots) {
    const cx = spot.x + spot.w / 2;
    const cy = spot.y + spot.h / 2;
    const lit = view.lightOn && Math.hypot(view.aim.x - cx, view.aim.y - cy) <= 300;
    const hovered = view.hoverId === spot.id;
    ctx.font = hovered && lit ? 'bold 26px sans-serif' : 'bold 21px sans-serif';
    const tw = ctx.measureText(spot.label).width + 22;
    const lx = cx - tw / 2;
    const ly = spot.y - 40;
    if (lit) {
      ctx.fillStyle = PARCHMENT;
      ctx.fillRect(lx, ly, tw, 32);
      ctx.strokeStyle = COPPER;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lx, ly, tw, 32);
      ctx.fillStyle = INK;
    } else {
      ctx.fillStyle = hexToRgba(INK, 0.35);
      ctx.fillRect(lx, ly, tw, 32);
      ctx.fillStyle = hexToRgba(PARCHMENT, 0.16);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spot.label, cx, ly + 17);
    ctx.textBaseline = 'alphabetic';
  }
}

function drawPainting(ctx, s, state) {
  const moved = state.flags.paintingMoved;
  if (moved) {
    ctx.fillStyle = COPPER;
    ctx.fillRect(s.x + 58, s.y + 84, 80, 54);
    ctx.fillStyle = INK;
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('19', s.x + 98, s.y + 124);
  }
  ctx.save();
  ctx.translate(s.x + s.w / 2, s.y + 8);
  ctx.rotate(moved ? -0.07 : 0);
  ctx.translate(-s.w / 2, -8);
  ctx.fillStyle = BLACK;
  ctx.fillRect(0, 0, s.w, s.h);
  ctx.strokeStyle = hexToRgba(COPPER, 0.8);
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, s.w - 20, s.h - 20);
  ctx.fillStyle = hexToRgba(SLATE, 1);
  ctx.fillRect(24, 24, s.w - 48, s.h - 48);
  // Founder portrait: head and shoulders silhouette, no texture.
  ctx.fillStyle = BLACK;
  ctx.beginPath();
  ctx.arc(s.w / 2, 104, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(s.w / 2 - 58, s.h - 24);
  ctx.quadraticCurveTo(s.w / 2, 128, s.w / 2 + 58, s.h - 24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDrawer(ctx, s, state) {
  const open = state.flags.drawerOpen;
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x - 26, s.y - 18, s.w + 52, 20);       // desk top
  ctx.fillRect(s.x - 14, s.y + s.h - 6, 16, 40);
  ctx.fillRect(s.x + s.w - 2, s.y + s.h - 6, 16, 40);
  ctx.fillRect(s.x, s.y, s.w, s.h);
  const pull = open ? 34 : 0;
  ctx.fillStyle = hexToRgba(SLATE, 1);
  ctx.fillRect(s.x + 16, s.y + 22 + pull, s.w - 32, 56);
  ctx.strokeStyle = hexToRgba(STEEL, 0.7);
  ctx.lineWidth = 2;
  ctx.strokeRect(s.x + 16, s.y + 22 + pull, s.w - 32, 56);
  ctx.fillStyle = COPPER;
  ctx.fillRect(s.x + s.w / 2 - 26, s.y + 44 + pull, 52, 9);
  if (open) {
    ctx.fillStyle = PARCHMENT;
    ctx.fillRect(s.x + 66, s.y + 6, 80, 44);
    ctx.fillStyle = INK;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('63', s.x + 106, s.y + 39);
  }
  ctx.strokeStyle = hexToRgba(STEEL, 0.45);
  ctx.strokeRect(s.x + 16, s.y + 96, s.w - 32, 40);
}

function drawDoorBase(ctx, s, seamGlow) {
  archPath(ctx, s.x - 14, s.y - 34, s.w + 28, s.h + 34);
  ctx.fillStyle = hexToRgba(STEEL, 0.35);
  ctx.fill();
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = hexToRgba(STEEL, 0.65);
  ctx.lineWidth = 3;
  ctx.strokeRect(s.x, s.y, s.w, s.h);
  ctx.beginPath();
  ctx.moveTo(s.x + s.w / 2, s.y);
  ctx.lineTo(s.x + s.w / 2, s.y + s.h);
  ctx.stroke();
  if (seamGlow > 0) {
    ctx.fillStyle = hexToRgba('#FFFFFF', Math.min(1, seamGlow));
    ctx.fillRect(s.x + s.w / 2 - 3, s.y, 6, s.h);
    ctx.fillStyle = hexToRgba(LAMP, seamGlow * 0.35);
    ctx.fillRect(s.x + s.w / 2 - 16, s.y, 32, s.h);
  }
}

function drawIronDoor(ctx, s, state, seamGlow) {
  drawDoorBase(ctx, s, seamGlow);
  ironGrille(ctx, s.x + 26, s.y + 44, s.w - 52, 120, 4);
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(s.x + s.w - 38, s.y + 250, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = COPPER;
  ctx.beginPath();
  ctx.arc(s.x + s.w - 38, s.y + 300, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(s.x + s.w - 41, s.y + 300, 6, 22);
}

function drawCabinet(ctx, s, state) {
  const open = state.flags.cabinetOpen;
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = hexToRgba(STEEL, 0.6);
  ctx.lineWidth = 3;
  ctx.strokeRect(s.x, s.y, s.w, s.h);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = hexToRgba(STEEL, 0.35);
    ctx.fillRect(s.x + 24, s.y + 34 + i * 20, s.w - 48, 7);
  }
  if (open) {
    ctx.fillStyle = hexToRgba(SLATE, 1);
    ctx.fillRect(s.x + 18, s.y + 160, s.w - 36, 150);
    ctx.fillStyle = BLACK;
    ctx.beginPath();
    ctx.moveTo(s.x + s.w, s.y + 120);
    ctx.lineTo(s.x + s.w + 52, s.y + 150);
    ctx.lineTo(s.x + s.w + 52, s.y + s.h - 30);
    ctx.lineTo(s.x + s.w, s.y + s.h);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = COPPER;
    ctx.fillRect(s.x + s.w - 30, s.y + 180, 10, 56);
  }
}

function drawKnifeSwitch(ctx, s, state) {
  const on = state.flags.powerOn;
  const fuseIn = state.flags.fuseIn;
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = hexToRgba(STEEL, 0.6);
  ctx.lineWidth = 3;
  ctx.strokeRect(s.x, s.y, s.w, s.h);
  // Copper blades and jaw contacts.
  ctx.fillStyle = COPPER;
  ctx.fillRect(s.x + 34, s.y + 52, 18, 44);
  ctx.fillRect(s.x + s.w - 52, s.y + 52, 18, 44);
  ctx.save();
  ctx.translate(s.x + 43, s.y + 96);
  ctx.rotate(on ? 0 : -0.85);
  ctx.fillStyle = COPPER;
  ctx.fillRect(0, -7, s.w - 86, 14);
  ctx.fillStyle = DANGER;
  ctx.fillRect(s.w - 92, -16, 34, 32);
  ctx.restore();
  ctx.fillStyle = COPPER;
  ctx.beginPath();
  ctx.arc(s.x + 43, s.y + 96, 13, 0, Math.PI * 2);
  ctx.fill();
  // Fuse slot below the blades.
  ctx.strokeStyle = hexToRgba(STEEL, 0.8);
  ctx.lineWidth = 2;
  ctx.strokeRect(s.x + 34, s.y + 168, s.w - 68, 34);
  if (fuseIn) {
    ctx.fillStyle = LAMP;
    ctx.fillRect(s.x + 52, s.y + 178, s.w - 104, 14);
    ctx.fillStyle = COPPER;
    ctx.fillRect(s.x + 40, s.y + 175, 12, 20);
    ctx.fillRect(s.x + s.w - 52, s.y + 175, 12, 20);
  }
  if (on) {
    ctx.fillStyle = hexToRgba(LAMP, 0.9);
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('7', s.x + s.w + 74, s.y + 130);
  }
  ctx.fillStyle = hexToRgba(PARCHMENT, 0.85);
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(on ? '已合闸' : '未合闸', s.x + s.w / 2, s.y + s.h - 24);
}

function drawKeypadDoor(ctx, s, state, seamGlow) {
  drawDoorBase(ctx, s, seamGlow);
  ironGrille(ctx, s.x + 30, s.y + 40, s.w - 60, 96, 4);
  const px = s.x + 42;
  const py = s.y + 190;
  ctx.fillStyle = hexToRgba(SLATE, 1);
  ctx.fillRect(px, py, 108, 168);
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(px, py, 108, 168);
  ctx.fillStyle = state.flags.powerOn ? LAMP : hexToRgba(STEEL, 0.4);
  ctx.fillRect(px + 14, py + 14, 80, 30);
  ctx.fillStyle = INK;
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  if (state.flags.powerOn) ctx.fillText('年份', px + 54, py + 37);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = state.flags.powerOn ? COPPER : hexToRgba(STEEL, 0.5);
      ctx.beginPath();
      ctx.arc(px + 26 + c * 28, py + 72 + r * 26, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawClock(ctx, s, state) {
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x + 18, s.y + 120, s.w - 36, s.h - 120);
  archPath(ctx, s.x, s.y, s.w, 210);
  ctx.fill();
  ctx.fillStyle = PARCHMENT;
  ctx.beginPath();
  ctx.arc(s.x + s.w / 2, s.y + 104, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(s.x + s.w / 2, s.y + 104, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('12', s.x + s.w / 2, s.y + 66);
  ctx.fillText('4', s.x + s.w / 2 + 44, s.y + 132);
  // Hands stopped at 4:00.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(s.x + s.w / 2, s.y + 104);
  ctx.lineTo(s.x + s.w / 2, s.y + 58);
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(s.x + s.w / 2, s.y + 104);
  ctx.lineTo(s.x + s.w / 2 + 34, s.y + 124);
  ctx.stroke();
  // Pendulum, frozen mid-swing.
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s.x + s.w / 2, s.y + 190);
  ctx.lineTo(s.x + s.w / 2 + 26, s.y + 262);
  ctx.stroke();
  ctx.fillStyle = COPPER;
  ctx.beginPath();
  ctx.arc(s.x + s.w / 2 + 28, s.y + 270, 17, 0, Math.PI * 2);
  ctx.fill();
}

function drawArchive(ctx, s, state) {
  const open = state.flags.archiveOpen;
  ctx.fillStyle = BLACK;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = hexToRgba(STEEL, 0.6);
  ctx.lineWidth = 3;
  ctx.strokeRect(s.x, s.y, s.w, s.h);
  for (let row = 0; row < 3; row++) {
    const y = s.y + 26 + row * 98;
    ctx.fillStyle = hexToRgba(STEEL, 0.3);
    ctx.fillRect(s.x + 14, y + 74, s.w - 28, 8);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = BLACK;
      ctx.fillRect(s.x + 24 + i * 32, y + 8, 24, 66);
      ctx.strokeStyle = hexToRgba(STEEL, 0.55);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(s.x + 24 + i * 32, y + 8, 24, 66);
    }
  }
  if (open) {
    ctx.fillStyle = PARCHMENT;
    ctx.fillRect(s.x + 62, s.y + 118, 96, 64);
    ctx.fillStyle = DANGER;
    ctx.beginPath();
    ctx.arc(s.x + 110, s.y + 150, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PARCHMENT;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('2', s.x + 110, s.y + 161);
  }
}

function drawDialDoor(ctx, s, state, seamGlow) {
  drawDoorBase(ctx, s, seamGlow);
  ironGrille(ctx, s.x + 30, s.y + 40, s.w - 60, 96, 4);
  for (let i = 0; i < 3; i++) {
    const cx = s.x + 44 + i * 52;
    const cy = s.y + 238;
    ctx.fillStyle = hexToRgba(SLATE, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COPPER;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = LAMP;
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.over === 'win' ? ['7', '4', '2'][i] : '·', cx, cy + 8);
    for (let t = 0; t < 10; t++) {
      const a = t / 10 * Math.PI * 2;
      ctx.strokeStyle = hexToRgba(STEEL, 0.7);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
      ctx.lineTo(cx + Math.cos(a) * 23, cy + Math.sin(a) * 23);
      ctx.stroke();
    }
  }
  ctx.fillStyle = COPPER;
  ctx.beginPath();
  ctx.arc(s.x + s.w / 2, s.y + 330, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(s.x + s.w / 2, s.y + 330, 10, 0, Math.PI * 2);
  ctx.fill();
}

const PAINTERS = {
  painting: drawPainting,
  drawer: drawDrawer,
  ironDoor: drawIronDoor,
  cabinet: drawCabinet,
  knifeSwitch: drawKnifeSwitch,
  keypadDoor: drawKeypadDoor,
  clock: drawClock,
  archive: drawArchive,
  dialDoor: drawDialDoor,
};

export function drawScene(ctx, state, view) {
  wallAndFloor(ctx, state.room);
  scenery(ctx, state.room, view);
  const doorFx = state.fx.find((e) => e.kind === 'doorLight');
  const seamGlow = doorFx ? Math.max(0, 1 - (view.now - doorFx.born) / 1.4) : (view.seamGlow || 0);
  for (const spot of ROOMS[state.room].spots) {
    PAINTERS[spot.id](ctx, spot, state, seamGlow);
    rim(ctx, spot, view);
  }
  // Hanging lamp, unlit: silhouette only, the flashlight is the single source.
  ctx.strokeStyle = BLACK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(W / 2, 44);
  ctx.lineTo(W / 2, 118);
  ctx.stroke();
  ctx.fillStyle = BLACK;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 52, 158);
  ctx.lineTo(W / 2, 112);
  ctx.lineTo(W / 2 + 52, 158);
  ctx.closePath();
  ctx.fill();
}
