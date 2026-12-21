// HUD: room name, countdown, steps, clues, message, keypad and settlement.
import { fmt, remaining, elapsed } from '../state.js';
import { drawInventory } from '../inventory.js';
import { nextHint } from '../puzzles.js';
export const KEYPAD_BUTTONS = [];
export function drawHud(ctx, room, s) {
  ctx.save();
  ctx.fillStyle = 'rgba(6,8,14,0.88)'; ctx.fillRect(0, 0, 1280, 58);
  ctx.fillStyle = '#f2e7c8'; ctx.font = 'bold 21px Georgia'; ctx.textAlign = 'left';
  ctx.fillText(room.name, 22, 38);
  const rem = remaining(s);
  ctx.fillStyle = rem < 120000 ? '#ff7a6b' : '#ffd166'; ctx.textAlign = 'center';
  ctx.font = 'bold 27px Georgia'; ctx.fillText(`⏱ ${fmt(rem)}`, 640, 40);
  ctx.fillStyle = '#cfd8e8'; ctx.font = '18px Georgia'; ctx.textAlign = 'right';
  ctx.fillText(`步数 ${s.steps} · 线索 ${s.clues.size}/${s.totalClues} · [8/12/18分钟]`, 1256, 38);
  ctx.fillStyle = 'rgba(6,8,14,0.85)'; ctx.beginPath(); ctx.roundRect(190, 592, 900, 44, 10); ctx.fill();
  ctx.fillStyle = '#ffe9b0'; ctx.font = '19px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(s.message, 640, 620);
  ctx.fillStyle = 'rgba(200,215,235,0.75)'; ctx.font = '15px Georgia';
  ctx.fillText(nextHint(s), 640, 586);
  drawInventory(ctx, s);
  if (s.keypad) drawKeypad(ctx, s);
  if (s.ended) drawSettlement(ctx, s);
  ctx.restore();
}
function drawKeypad(ctx, s) {
  KEYPAD_BUTTONS.length = 0;
  ctx.fillStyle = 'rgba(3,5,10,0.72)'; ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = '#141a28'; ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(465, 130, 350, 470, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2e7c8'; ctx.font = 'bold 24px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(s.keypad.title, 640, 182);
  ctx.font = 'bold 44px Georgia'; ctx.fillStyle = '#ffd166';
  ctx.fillText('●'.repeat(s.keypad.entered.length) + '○'.repeat(Math.max(0, s.keypad.len - s.keypad.entered.length)), 640, 242);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'];
  keys.forEach((k, i) => {
    const x = 505 + (i % 3) * 96, y = 278 + Math.floor(i / 3) * 76;
    KEYPAD_BUTTONS.push({ key: k, x, y, w: 82, h: 62 });
    ctx.fillStyle = '#232d42'; ctx.strokeStyle = '#8a7a4d';
    ctx.beginPath(); ctx.roundRect(x, y, 82, 62, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 27px Georgia'; ctx.fillText(k, x + 41, y + 41);
  });
}
function drawSettlement(ctx, s) {
  const win = s.ended === 'win';
  ctx.fillStyle = win ? 'rgba(8,30,20,0.88)' : 'rgba(20,4,10,0.90)'; ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#8affc1' : '#ff8a7a'; ctx.font = 'bold 58px Georgia';
  ctx.fillText(win ? '逃出档案馆！' : '被黑暗吞没', 640, 190);
  ctx.font = '24px Georgia'; ctx.fillStyle = '#f2e7c8';
  ctx.fillText(win ? 'ESCAPED · 你在保安回来前溜出了地下层' : 'CAUGHT · 倒计时归零，脚步声停在门外', 640, 240);
  const rows = [
    ['用时 TIME', fmt(elapsed(s))], ['步数 STEPS', String(s.steps)],
    ['线索 CLUES', `${s.clues.size}/${s.totalClues}`],
    ['结局 ENDING', win ? '逃出' : '被黑暗吞没'],
    ['评分 SCORE', String(Math.max(0, (win ? 1000 : 200) + s.clues.size * 120 - s.steps * 8 + Math.floor(remaining(s) / 1000)))],
  ];
  rows.forEach(([k, v], i) => {
    const y = 320 + i * 58;
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.beginPath(); ctx.roundRect(440, y - 36, 400, 48, 9); ctx.fill();
    ctx.fillStyle = '#aebbd2'; ctx.font = '19px Georgia'; ctx.textAlign = 'left'; ctx.fillText(k, 468, y - 4);
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 25px Georgia'; ctx.textAlign = 'right'; ctx.fillText(v, 812, y - 3);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '21px Georgia';
  ctx.fillText('按 R 重新开始', 640, 660);
}
