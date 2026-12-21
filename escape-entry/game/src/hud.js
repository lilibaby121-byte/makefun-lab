// hud.js — top room counter, bottom message bar, inventory, clue card, keypad and settlement
import { INK, SLATE, STEEL, COPPER, LAMP, DANGER, PARCHMENT, BLACK, hexToRgba } from './palette.js';
import { W, H, ROOMS, CLUE_TOTAL, ITEM_NAMES } from './rooms.js';
import { TIME_LIMIT, clueCount, settlement, roomHint } from './state.js';

export const HINT_RECT = { x: W - 132, y: 58, w: 108, h: 40 };
export const RESTART_RECT = { x: W / 2 - 110, y: 512, w: 220, h: 56 };

export function overlayButtons(state) {
  if (!state.overlay) return [];
  const buttons = [];
  const px = W / 2 - 150;
  const py = 196;
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清', '0', '关'];
  digits.forEach((d, i) => {
    buttons.push({
      value: d,
      x: px + 24 + (i % 3) * 88,
      y: py + 118 + Math.floor(i / 3) * 72,
      w: 76,
      h: 60,
    });
  });
  return buttons;
}

function chip(ctx, x, y, w, h, text, fg, border) {
  ctx.fillStyle = hexToRgba(INK, 0.88);
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = fg;
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function itemGlyph(ctx, item, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  if (item === 'brassKey') {
    ctx.strokeStyle = COPPER;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(-9, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(17, 0);
    ctx.moveTo(11, 0);
    ctx.lineTo(11, 8);
    ctx.moveTo(17, 0);
    ctx.lineTo(17, 10);
    ctx.stroke();
  } else if (item === 'fuse') {
    ctx.fillStyle = LAMP;
    ctx.fillRect(-14, -5, 28, 10);
    ctx.fillStyle = COPPER;
    ctx.fillRect(-19, -8, 6, 16);
    ctx.fillRect(13, -8, 6, 16);
  } else {
    const digits = { plate19: '19', bookmark63: '63', mark7: '7', hour4: '4', seal2: '2' }[item] || '?';
    ctx.fillStyle = PARCHMENT;
    ctx.fillRect(-15, -13, 30, 26);
    ctx.fillStyle = INK;
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(digits, 0, 6);
  }
  ctx.restore();
}

export function inventorySlotX(index) {
  return W - 24 - (CLUE_TOTAL - index) * 52;
}

function drawInventory(ctx, state, view) {
  const flash = state.fx.find((e) => e.kind === 'slotFlash');
  const flashT = flash ? 1 - (view.now - flash.born) / 0.5 : 0;
  for (let i = 0; i < CLUE_TOTAL; i++) {
    const x = inventorySlotX(i);
    const y = H - 68;
    ctx.fillStyle = hexToRgba(SLATE, 0.92);
    ctx.fillRect(x, y, 46, 56);
    ctx.strokeStyle = hexToRgba(STEEL, 0.8);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 46, 56);
    if (state.items[i]) {
      itemGlyph(ctx, state.items[i], x + 23, y + 21);
      ctx.fillStyle = PARCHMENT;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ITEM_NAMES[state.items[i]], x + 23, y + 50);
      if (i === state.items.length - 1 && flashT > 0) {
        ctx.fillStyle = `rgba(255,255,255,${Math.max(0, flashT) * 0.85})`;
        ctx.fillRect(x, y, 46, 56);
      }
    }
  }
  // Pickup: the found object shrinks and floats into its slot.
  const pickup = state.fx.find((e) => e.kind === 'pickup' && e.x !== undefined);
  if (pickup) {
    const t = Math.min(1, (view.now - pickup.born) / 0.55);
    const slot = state.items.indexOf(pickup.item);
    const tx = inventorySlotX(Math.max(0, slot)) + 23;
    const ty = H - 39;
    const x = pickup.x + (tx - pickup.x) * t;
    const y = pickup.y - Math.sin(t * Math.PI) * 70 + (ty - pickup.y) * t;
    const scale = 1.6 - t * 0.9;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    itemGlyph(ctx, pickup.item, x, y);
    ctx.restore();
  }
}

function drawClueCard(ctx, state, view) {
  if (!state.card) return;
  const age = view.now - state.card.born;
  const slide = Math.min(1, age / 0.28);
  const y = -118 + slide * 176; // slides down from the top, rests, leaves at 2s
  const x = W / 2 - 260;
  ctx.fillStyle = PARCHMENT;
  ctx.fillRect(x, y, 520, 104);
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, 520, 104);
  ctx.fillStyle = DANGER;
  ctx.fillRect(x, y, 10, 104);
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.font = 'bold 27px sans-serif';
  ctx.fillText(state.card.title, x + 34, y + 42);
  ctx.font = '22px sans-serif';
  ctx.fillText(state.card.body, x + 34, y + 80);
}

function drawOverlay(ctx, state, view) {
  if (!state.overlay) return;
  ctx.fillStyle = 'rgba(3,5,9,0.62)';
  ctx.fillRect(0, 0, W, H);
  const px = W / 2 - 150;
  const py = 150;
  ctx.fillStyle = SLATE;
  ctx.fillRect(px, py, 300, 446);
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 3;
  ctx.strokeRect(px, py, 300, 446);
  ctx.fillStyle = LAMP;
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.overlay === 'keypad' ? '密码盘' : '三位拨盘', W / 2, py + 48);
  const need = state.overlay === 'keypad' ? 4 : 3;
  ctx.fillStyle = INK;
  ctx.fillRect(px + 40, py + 66, 220, 44);
  ctx.strokeStyle = STEEL;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 40, py + 66, 220, 44);
  ctx.fillStyle = LAMP;
  ctx.font = 'bold 34px monospace';
  const shown = state.entry.padEnd(need, '·').split('').join(' ');
  ctx.fillText(shown, W / 2, py + 100);
  for (const b of overlayButtons(state)) {
    const pressed = view.pressed === b.value && view.now - view.pressedAt < 0.16;
    ctx.fillStyle = pressed ? COPPER : BLACK;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = hexToRgba(COPPER, 0.85);
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = pressed ? INK : LAMP;
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(b.value, b.x + b.w / 2, b.y + b.h / 2 + 10);
  }
}

function drawSettlement(ctx, state) {
  if (!state.over) return;
  ctx.fillStyle = 'rgba(3,5,9,0.66)';
  ctx.fillRect(0, 0, W, H);
  const s = settlement(state);
  const x = W / 2 - 300;
  const y = 128;
  ctx.fillStyle = SLATE;
  ctx.fillRect(x, y, 600, 440);
  ctx.strokeStyle = state.over === 'win' ? COPPER : DANGER;
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, 600, 440);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.over === 'win' ? LAMP : PARCHMENT;
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText(s.ending, W / 2, y + 92);
  ctx.font = '24px sans-serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(state.over === 'win'
    ? '三道锁，一条线索链。档案馆在身后重新暗下去。'
    : '线索还在黑暗里，等下一只手电。', W / 2, y + 140);
  const rows = [
    ['用时', s.time],
    ['步数', String(s.steps)],
    ['线索', s.clues],
    ['结局', s.ending],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 196 + i * 52;
    ctx.fillStyle = hexToRgba(STEEL, 0.35);
    ctx.fillRect(x + 90, ry - 34, 420, 44);
    ctx.fillStyle = PARCHMENT;
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 120, ry);
    ctx.fillStyle = LAMP;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, x + 480, ry + 2);
    ctx.textAlign = 'center';
  });
  chip(ctx, RESTART_RECT.x, RESTART_RECT.y, RESTART_RECT.w, RESTART_RECT.h, '再来一局', LAMP, COPPER);
}

function drawTitle(ctx, state) {
  if (state.started || state.over) return;
  ctx.fillStyle = 'rgba(3,5,9,0.34)';
  ctx.fillRect(0, 44, W, H - 44);
  ctx.textAlign = 'left';
  ctx.fillStyle = LAMP;
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('停电档案馆', 72, 176);
  ctx.fillStyle = COPPER;
  ctx.fillRect(76, 196, 420, 5);
  ctx.fillStyle = PARCHMENT;
  ctx.font = '27px sans-serif';
  ctx.fillText('三间房 · 三道锁 · 七条线索', 76, 248);
  ctx.font = '23px sans-serif';
  ctx.fillText('移动鼠标照亮， 点击调查暖光标记', 76, 292);
  ctx.fillText('F 手电 · D 尘埃 · 数字键输密码', 76, 330);
  chip(ctx, 76, 366, 210, 54, '点击开始', LAMP, COPPER);
}

export function drawHud(ctx, state, view) {
  // Top bar: room counter first, then the blackout clock.
  ctx.fillStyle = hexToRgba(INK, 0.94);
  ctx.fillRect(0, 0, W, 44);
  ctx.fillStyle = hexToRgba(STEEL, 0.6);
  ctx.fillRect(0, 44, W, 2);
  const room = ROOMS[state.room];
  chip(ctx, 18, 6, 150, 32, `房 ${state.room + 1}/3`, LAMP, COPPER);
  ctx.fillStyle = PARCHMENT;
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(room.name, 186, 30);
  const left = Math.max(0, TIME_LIMIT - state.elapsed);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(Math.floor(left % 60)).padStart(2, '0');
  const urgent = left <= 180 && !state.over;
  const pulse = urgent ? 0.55 + 0.45 * Math.sin(view.now * Math.PI * 2 / 0.9) : 1;
  ctx.fillStyle = urgent ? hexToRgba(DANGER, pulse) : LAMP;
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${mm}:${ss}`, W / 2, 32);
  ctx.fillStyle = PARCHMENT;
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`步数 ${state.steps}   线索 ${clueCount(state)}/${CLUE_TOTAL}`, W - 24, 30);

  // A hint only once the room has stalled.
  if (state.started && !state.over && !state.overlay && state.stall > 40) {
    chip(ctx, HINT_RECT.x, HINT_RECT.y, HINT_RECT.w, HINT_RECT.h,
      state.hintShown ? '已提示' : '提示', LAMP, COPPER);
    if (state.hintShown) {
      ctx.fillStyle = hexToRgba(INK, 0.9);
      ctx.fillRect(W - 472, 106, 448, 44);
      ctx.strokeStyle = COPPER;
      ctx.strokeRect(W - 472, 106, 448, 44);
      ctx.fillStyle = PARCHMENT;
      ctx.font = '21px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(roomHint(state), W - 248, 135);
    }
  }

  // Bottom single bar: one long sentence, inventory at the right.
  ctx.fillStyle = hexToRgba(INK, 0.94);
  ctx.fillRect(0, H - 76, W, 76);
  ctx.fillStyle = hexToRgba(STEEL, 0.6);
  ctx.fillRect(0, H - 78, W, 2);
  ctx.fillStyle = PARCHMENT;
  ctx.font = '23px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.message, 26, H - 30);
  drawInventory(ctx, state, view);

  drawTitle(ctx, state);
  drawOverlay(ctx, state, view);
  drawClueCard(ctx, state, view);
  drawSettlement(ctx, state);

  const red = state.fx.find((e) => e.kind === 'redEdge');
  if (red) {
    const t = 1 - (view.now - red.born) / 0.45;
    if (t > 0) {
      ctx.strokeStyle = hexToRgba(DANGER, t * 0.95);
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, W - 10, H - 10);
    }
  }
}
