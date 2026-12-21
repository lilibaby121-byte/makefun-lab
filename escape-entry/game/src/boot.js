// boot.js — main loop, flashlight aim smoothing, camera push, deterministic screenshot states
import { W, H } from './rooms.js';
import { newGame, tickState } from './state.js';
import { drawScene, drawLabels } from './render.js';
import { makeLightRenderer } from './light.js';
import { drawHud } from './hud.js';
import { createInput } from './input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const state = newGame();
const light = makeLightRenderer();
const shot = new URLSearchParams(location.search).get('shot');

const view = {
  now: 0,
  aim: { x: 640, y: 340 },
  target: { x: 640, y: 340 },
  hoverId: null,
  hoverSince: 0,
  hoverT: 0,
  pressed: null,
  pressedAt: -9,
  lightOn: true,
  dustOn: true,
  stretch: 1,
  seamGlow: 0,
  shot: Boolean(shot),
};

function setupShot(n) {
  view.now = 100;
  if (n === '1') {
    view.aim = { x: 1040, y: 350 };
    view.target = { ...view.aim };
    view.hoverId = 'ironDoor';
  } else if (n === '2') {
    Object.assign(state, {
      started: true, room: 1, steps: 14, elapsed: 312,
      items: ['plate19', 'bookmark63', 'brassKey', 'fuse', 'mark7'],
      flags: { paintingMoved: true, drawerOpen: true, cabinetOpen: true, fuseIn: true, powerOn: true },
      overlay: 'keypad', entry: '196',
      message: '四位密码。建馆的年份，你已经凑齐了。',
    });
    view.aim = { x: 1010, y: 380 };
    view.target = { ...view.aim };
    view.hoverId = 'keypadDoor';
    view.stretch = 1.12;
  } else if (n === '3') {
    Object.assign(state, {
      started: true, room: 2, steps: 19, elapsed: 430,
      items: ['plate19', 'bookmark63', 'brassKey', 'fuse', 'mark7', 'hour4'],
      flags: { paintingMoved: true, drawerOpen: true, cabinetOpen: true, fuseIn: true, powerOn: true, clockSeen: true },
      message: '1963，建馆之年。门开了，馆长室在等你。',
      card: { title: '线索 · 停钟', body: '挂钟停在 4 时整，秒针压着一道划痕。', born: 99.55, until: 101.55 },
    });
    view.aim = { x: 880, y: 370 };
    view.target = { ...view.aim };
    view.hoverId = 'dialDoor';
    view.seamGlow = 0.9;
  } else if (n === '4') {
    Object.assign(state, {
      started: true, room: 2, steps: 23, elapsed: 462, over: 'win',
      items: ['plate19', 'bookmark63', 'brassKey', 'fuse', 'mark7', 'hour4', 'seal2'],
      flags: { paintingMoved: true, drawerOpen: true, cabinetOpen: true, fuseIn: true, powerOn: true, clockSeen: true, archiveOpen: true },
      message: '742。拨盘咬合，晨光从门缝里涌进来。',
    });
    view.aim = { x: 1020, y: 390 };
    view.target = { ...view.aim };
    view.seamGlow = 0.65;
  }
  view.hoverSince = view.now - 1;
}

if (shot) setupShot(shot);

createInput(canvas, state, view, {
  restart() {
    Object.assign(state, newGame());
    state.started = true;
    view.hoverId = null;
  },
});

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

let last = performance.now();
let lastAim = { ...view.aim };

function frame(nowMs) {
  const dt = shot ? 0 : Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  if (!shot) {
    view.now += dt;
    if (state.started) tickState(state, dt, view.now);
    // Cone centre chases the pointer with a 0.15 lerp: weighty, never instant.
    view.aim.x += (view.target.x - view.aim.x) * 0.15;
    view.aim.y += (view.target.y - view.aim.y) * 0.15;
    const speed = Math.hypot(view.aim.x - lastAim.x, view.aim.y - lastAim.y) / Math.max(dt, 0.001);
    if (speed > 40) view.moveAngle = Math.atan2(view.aim.y - lastAim.y, view.aim.x - lastAim.x);
    const wanted = 1 + Math.min(0.15, Math.max(0, (speed - 260) / 2600)); // fast sweep elongates 1.15x
    view.stretch += (wanted - view.stretch) * 0.18;
    lastAim = { ...view.aim };
  }
  view.hoverT = Math.min(1, (view.now - view.hoverSince) / 0.15); // 120-180ms feedback

  ctx.save();
  const shake = state.fx.find((e) => e.kind === 'shake');
  if (shake && view.now - shake.born < 0.3) {
    const t = (view.now - shake.born) / 0.3;
    ctx.translate(Math.sin(t * Math.PI * 6) * 2 * (1 - t), 0); // 2px wrong-click shake
  }
  const push = state.fx.find((e) => e.kind === 'cameraPush');
  if (push && view.now - push.born < 0.9) {
    const t = (view.now - push.born) / 0.9;
    const scale = 1 + 0.02 * Math.sin(t * Math.PI); // unlock: camera pushes in 2%
    ctx.translate(W / 2, H / 2);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -H / 2);
  }
  drawScene(ctx, state, view);
  light.draw(ctx, state, view);
  drawLabels(ctx, state, view); // post-light: lit labels stay readable
  ctx.restore();
  drawHud(ctx, state, view);
  light.drawFlashlightBody(ctx, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
