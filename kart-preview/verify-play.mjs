// verify-play.mjs — headless Chrome + CDP self-check for Snowfield Ice GP.
// Real keyboard events (Input.dispatchKeyEvent) drive a full 3-lap race;
// steering reads the live state like a driver reading the road.
// Prints: partsPerKart / drawCalls / fps / hudRegions / tutorialShown /
// inputLatencyFrames, plus frame times, phase log and grid geometry.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
const SHELL = join(homedir(), '.cache/puppeteer/chrome-headless-shell',
  'linux-160.0.8195.19/chrome-headless-shell-linux64/chrome-headless-shell');
const CHROME = process.env.CHROME || (existsSync(SHELL) ? SHELL : '/opt/meta-chromium/chrome');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };

const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const file = join(here, 'game', path === '/' ? 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'text/plain' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--window-size=1280,720', '--remote-debugging-port=0',
  '--user-data-dir=/tmp/kart-verify-profile', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', () => reject(new Error('chrome exited: ' + buf)));
  setTimeout(() => reject(new Error('no DevTools line: ' + buf)), 20000);
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
function cdp(method, params = {}, sessionId) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((r) => pending.set(id, r));
}
const { result: { targetId } } = await cdp('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await cdp('Target.attachToTarget', { targetId, flatten: true });
const send = (m, p) => cdp(m, p, sessionId);
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',
  { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });

async function evaluate(expression) {
  const msg = await send('Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true });
  if (msg.result.exceptionDetails) {
    throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 400));
  }
  return msg.result.result.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function key(type, k, code, vk) {
  await send('Input.dispatchKeyEvent',
    { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}
const KEYS = {
  up: ['ArrowUp', 'ArrowUp', 38], left: ['ArrowLeft', 'ArrowLeft', 37],
  right: ['ArrowRight', 'ArrowRight', 39], down: ['ArrowDown', 'ArrowDown', 40],
  e: ['e', 'KeyE', 69], shift: ['Shift', 'ShiftLeft', 16],
};
const held = new Set();
async function setKey(name, down) {
  if (down === held.has(name)) return;
  if (down) held.add(name); else held.delete(name);
  const [k, code, vk] = KEYS[name];
  await key(down ? 'keyDown' : 'keyUp', k, code, vk);
}

// Wait for boot, snapshot the grid, then press a real key to start.
for (let i = 0; i < 100; i++) {
  if (await evaluate('!!(window.__kart && window.__kart.state)')) break;
  await sleep(100);
}
await sleep(900); // grid tutorial holds >=0.7s before accepting the press
const grid = await evaluate(`(() => {
  const s = window.__kart.state();
  return { phase: s.phase, tutorialShown: window.__kart.stats.tutorialShown,
    canvasWidth: window.__kart.canvas.width, canvasHeight: window.__kart.canvas.height,
    karts: s.karts.map(k => ({ name: k.name, side: Math.round(window.NeonKart.Track.nearest(k.x, k.y, k.nearIndex).side),
      x: Math.round(k.x), y: Math.round(k.y), speed: k.speed || 0 })) };
})()`);
await setKey('up', true);

// Drive the full race: throttle held, steer toward a point ahead on the
// centreline, tap E when an item is held, drift on sharp headings.
const deadline = Date.now() + 180000;
let phase = '';
while (Date.now() < deadline) {
  const view = await evaluate(`(() => {
    const s = window.__kart.state(); const p = s.karts[0];
    const NK = window.NeonKart;
    const look = 26 + Math.abs(p.speed || 0) * 0.075;
    const ahead = NK.Track.sampleAt(p.nearIndex + Math.round(look));
    let diff = Math.atan2(ahead.y - p.y, ahead.x - p.x) - p.angle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const far = NK.Track.sampleAt(p.nearIndex + 64);
    let bend = Math.atan2(far.hy, far.hx) - p.angle;
    while (bend > Math.PI) bend -= 2 * Math.PI;
    while (bend < -Math.PI) bend += 2 * Math.PI;
    return { phase: s.phase, diff, bend: Math.abs(bend), speed: p.speed || 0, lap: p.lap,
      place: p.place, item: p.item, surface: p.surface };
  })()`);
  phase = view.phase;
  if (phase === 'results') break;
  await setKey('left', view.diff < -0.06);
  await setKey('right', view.diff > 0.06);
  await setKey('shift', Math.abs(view.diff) > 0.62 && view.speed > 300);
  const targetSpeed = view.bend > 0.85 ? 272 : view.bend > 0.5 ? 357 : view.bend > 0.3 ? 423 : 470;
  await setKey('up', view.speed < targetSpeed);
  await setKey('down', view.speed >= targetSpeed + 30);
  if (view.item) { await setKey('e', true); await sleep(60); await setKey('e', false); }
  await sleep(50);
}
for (const name of [...held]) await setKey(name, false);
await sleep(400);

const out = await evaluate(`(() => {
  const s = window.__kart.state(); const st = window.__kart.stats;
  const regions = window.__kart.hud.regions;
  let area = 0, overlaps = 0;
  regions.forEach(r => { area += r.w * r.h; });
  for (let i = 0; i < regions.length; i++)
    for (let j = i + 1; j < regions.length; j++) {
      const a = regions[i], b = regions[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps++;
    }
  const log = s.phaseLog;
  const durations = log.map((e, i) => ({ phase: e.phase,
    seconds: +(((log[i + 1] ? log[i + 1].at : s.time) - e.at)).toFixed(2) }));
  return {
    partsPerKart: st.partsPerKart, partsByKart: st.partsByKart,
    drawCalls: st.drawCalls, fps: +st.fps.toFixed(1),
    avgFrameMs: +st.avgFrameMs.toFixed(2), minFrameMs: +st.minFrameMs.toFixed(2),
    frameSamples: st.frameTimes.length,
    hudRegions: regions.length, hudAreaPct: +(area / (1280 * 720) * 100).toFixed(2),
    hudOverlaps: overlaps, hudRegionNames: regions.map(r => r.name),
    tutorialShown: st.tutorialShown, inputLatencyFrames: st.inputLatencyFrames,
    finalPhase: s.phase, playerPlace: s.karts[0].place,
    playerLap: s.karts[0].lap, raceTime: +s.raceTime.toFixed(1),
    phaseDurations: durations,
  };
})()`);
console.log(JSON.stringify({ grid, ...out }, null, 2));
ws.close();
chrome.kill();
server.close();
process.exit(out.finalPhase === 'results' ? 0 : 1);
