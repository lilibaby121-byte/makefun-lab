// Main: boot, game loop, scene switching and all interaction rules.
import { createState, say, clue, remaining } from './state.js';
import { readingRoom } from './rooms/reading-room.js';
import { powerRoom } from './rooms/power-room.js';
import { office } from './rooms/office.js';
import { drawRoom } from './render/room-renderer.js';
import { drawFlashlight } from './render/flashlight.js';
import { drawHud, KEYPAD_BUTTONS } from './render/hud.js';
import { hoverObject, objectAt, litBy } from './input.js';
import { has, give } from './inventory.js';
import { checkCode } from './puzzles.js';
import { sndClick, sndUnlock, sndFail } from './audio.js';

export const ROOMS = { reading: readingRoom, power: powerRoom, office };
export function interact(s, id) {
  if (s.ended || s.keypad) return;
  s.steps++;
  const f = s.flags;
  switch (id) {
    case 'bookshelf':
      if (!has(s, 'brassKey')) { give(s, 'brassKey'); clue(s, 'key', '书架第三层藏着铜钥匙，已拾取。'); sndUnlock(); }
      else say(s, '书架上只剩档案盒，铜钥匙已经拿了。'); break;
    case 'clock': clue(s, 'clock', '挂钟停在 7:42 —— 也许是某个三位锁。'); break;
    case 'display': clue(s, 'display', '展柜铭牌：本馆档案编号以年份开头。'); break;
    case 'lamp': say(s, '台灯没电，整层都停电了。'); break;
    case 'window': say(s, '高窗外是雨夜，铁栏封死。'); break;
    case 'plant': say(s, '盆栽土里什么都没有。'); break;
    case 'desk':
      if (f.drawer) say(s, '抽屉已空。');
      else if (!has(s, 'brassKey')) { say(s, '抽屉锁着，需要钥匙。书架那边看看。'); sndFail(); }
      else { f.drawer = true; give(s, 'frag19'); give(s, 'fuse');
        clue(s, 'frag19', '抽屉里：密码碎片「19」+ 一根保险丝。'); sndUnlock(); } break;
    case 'doorPower': s.room = 'power'; say(s, '配电间。保险丝也许能让一盏灯亮起来。'); sndClick(); break;
    case 'doorReading': s.room = 'reading'; say(s, '回到阅读室。'); break;
    case 'panel':
      if (f.power) say(s, '配电箱嗡嗡作响，一盏应急灯亮着。');
      else if (!has(s, 'fuse')) { say(s, '配电箱缺一根保险丝。阅读室抽屉里找找。'); sndFail(); }
      else { f.power = true; clue(s, 'power', '装上保险丝，应急灯亮了——墙上涂鸦显形！'); sndUnlock(); } break;
    case 'graffiti':
      if (!f.power) say(s, '太暗了，看不清墙上的字。先恢复一盏灯。');
      else if (!has(s, 'frag63')) { give(s, 'frag63'); clue(s, 'frag63', '涂鸦是密码碎片「63」。19 + 63 = 1963？'); sndUnlock(); }
      else say(s, '涂鸦「63」，已记下。'); break;
    case 'toolCabinet':
      if (has(s, 'screwdriver')) say(s, '工具柜已空。');
      else s.keypad = { kind: 'toolCabinet', title: '工具柜 · 三位码', len: 3, entered: '' }; break;
    case 'vent':
      if (f.vent) { s.room = 'office'; say(s, '爬过通风管，进了馆长办公室。'); }
      else if (!has(s, 'screwdriver')) { say(s, '通风口螺丝拧得很紧，需要螺丝刀。'); sndFail(); }
      else { f.vent = true; s.room = 'office'; clue(s, 'vent', '拆开通风口，爬进馆长办公室。'); sndUnlock(); } break;
    case 'breaker':
      f.breakerOff = !f.breakerOff;
      clue(s, 'breaker', f.breakerOff ? '总闸拉下，出口电子锁断电了。' : '总闸合上，电子锁重新带电。');
      sndClick(); break;
    case 'pipes': say(s, '管道滴水，墙后有空腔声——通风口通向办公室。'); break;
    case 'crate': say(s, '木箱里是旧报纸，日期是 1963 年。'); clue(s, 'crate', '旧报纸年份 1963，和碎片对上了。'); break;
    case 'safe':
      if (has(s, 'exitKey')) say(s, '保险柜已空。');
      else s.keypad = { kind: 'safe', title: '保险柜 · 四位码', len: 4, entered: '' }; break;
    case 'portrait': say(s, '馆长画像眼神盯着保险柜。'); break;
    case 'officeDesk': clue(s, 'deskNote', '桌上便签：出口锁带电时打不开，先拉闸。'); break;
    case 'officeShelf': say(s, '档案架全是人事档案，没有钥匙。'); break;
    case 'officeWindow': say(s, '铁栏窗外能看见街道，但栏杆焊死了。'); break;
    case 'globe': say(s, '地球仪转了一圈，停在太平洋。'); break;
    case 'doorPowerBack': s.room = 'power'; say(s, '回到配电间。'); break;
    case 'exitDoor':
      if (!has(s, 'exitKey')) { say(s, '出口锁着，需要出口钥匙——保险柜里也许有。'); sndFail(); }
      else if (!f.breakerOff) { say(s, '电子锁带电，钥匙转不动。回配电间拉闸。'); sndFail(); }
      else { s.ended = 'win'; sndUnlock(); } break;
    default: say(s, '没什么特别的。');
  }
}
export function pressKey(s, key) {
  if (!s.keypad) return;
  if (key === '⌫') s.keypad.entered = s.keypad.entered.slice(0, -1);
  else if (key === '✓') submitCode(s);
  else if (s.keypad.entered.length < s.keypad.len) {
    s.keypad.entered += key;
    if (s.keypad.entered.length === s.keypad.len) submitCode(s);
  }
}
function submitCode(s) {
  const { kind, entered } = s.keypad; s.keypad = null; s.steps++;
  if (!checkCode(kind, entered)) { say(s, '密码错误，锁发出闷响。线索都在房内，再看看。'); sndFail(); return; }
  if (kind === 'toolCabinet') { give(s, 'screwdriver'); clue(s, 'screwdriver', '工具柜打开，拿到螺丝刀。'); }
  if (kind === 'safe') { give(s, 'exitKey'); clue(s, 'exitKey', '保险柜打开，拿到出口钥匙！'); }
  sndUnlock();
}
export function render(ctx, s) {
  const room = ROOMS[s.room];
  s.hover = s.keypad || s.ended ? null : hoverObject(s, room.objects);
  drawRoom(ctx, room, s);
  if (!s.ended) drawFlashlight(ctx, s);
  drawHud(ctx, room, s);
}
if (typeof document !== 'undefined') {
  const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  let s = createState(12);
  const pos = e => { const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * 1280 / r.width, y: (e.clientY - r.top) * 720 / r.height }; };
  canvas.addEventListener('mousemove', e => { s.mouse = pos(e); });
  canvas.addEventListener('touchmove', e => { s.mouse = pos(e.touches[0]); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('click', e => {
    const p = pos(e); s.mouse = p;
    if (s.ended) return;
    if (s.keypad) { const b = KEYPAD_BUTTONS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (b) pressKey(s, b.key); return; }
    if (p.y < 58 && p.x > 1000) { const m = p.x < 1090 ? 8 : p.x < 1170 ? 12 : 18;
      s = createState(m); say(s, `倒计时设为 ${m} 分钟。手电扫过物体再点击。`); return; }
    const o = objectAt(s, ROOMS[s.room].objects, p.x, p.y);
    if (!o) return;
    if (!litBy(s, o)) { say(s, '太暗了——先把手电光扫到物体上，出现提示再点。'); return; }
    interact(s, o.id);
  });
  addEventListener('keydown', e => { if (e.key === 'r' || e.key === 'R') s = createState(s.minutes); });
  (function loop() {
    if (!s.ended && remaining(s) <= 0) s.ended = 'lose';
    render(ctx, s); requestAnimationFrame(loop);
  })();
}
