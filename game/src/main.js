// Aurora Skimmer game shell: mission flow, scoring, particles and the loop.
// Fly the ring course over Ember Coast, manage fuel and hull, then land.
import { SCORING } from './config.js';
import { makeRingCourse, RUNWAY } from './world.js';
import { createAircraftState, stepFlightModel, checkRingPass, bearingTo } from './physics.js';
import { createInput } from './input.js';
import { createAudioEngine } from './audio.js';
import { createRenderer } from './render.js';
import { drawHud, drawTitleScreen, drawEndScreen } from './hud.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudioEngine();
const params = new URLSearchParams(location.search);
const demoMode = params.get('demo');

const game = {
  phase: 'title', // title | flying | paused | ended
  state: createAircraftState(),
  rings: makeRingCourse(),
  nextRingIndex: 0,
  ringsPassed: 0,
  score: 0,
  elapsed: 0,
  time: 0,
  sunHeight: 0.5,
  particles: [],
  banner: '',
  bannerTime: 0,
  objectiveText: 'Take off and find Ring 1',
  currentTarget: null,
  won: false,
  endMessage: '',
  takeoffButton: null,
  warningCooldown: 0,
};

function announce(text) {
  statusLine.textContent = text;
}

function showBanner(text) {
  game.banner = text;
  game.bannerTime = 2.6;
  announce(text);
}

function resetMission() {
  game.state = createAircraftState();
  game.rings = makeRingCourse();
  game.nextRingIndex = 0;
  game.ringsPassed = 0;
  game.score = 0;
  game.elapsed = 0;
  game.particles = [];
  game.won = false;
  game.endMessage = '';
  updateObjective();
}

function updateObjective() {
  if (game.nextRingIndex < game.rings.length) {
    const ring = game.rings[game.nextRingIndex];
    game.objectiveText = `Next: ${ring.label}`;
    game.currentTarget = ring;
  } else {
    game.objectiveText = 'All rings clear — land on the runway';
    game.currentTarget = { x: RUNWAY.x, y: 40, z: 120 };
  }
}

function startFlying() {
  audio.unlock();
  audio.playButtonClick();
  resetMission();
  game.phase = 'flying';
  showBanner('Ring 1 · Harbour Gate');
}

function endMission(won, message) {
  game.phase = 'ended';
  game.won = won;
  game.endMessage = message;
  if (won) {
    game.score += SCORING.landingBonus
      + Math.round(game.state.fuel) * SCORING.fuelLeftPerUnit
      + Math.round(game.state.hull) * SCORING.hullLeftPerUnit;
    audio.playMissionFanfare();
  }
  game.score = Math.max(0, game.score - Math.round(game.elapsed) * SCORING.timePenaltyPerSecond);
  announce(`${won ? 'Mission complete' : 'Mission over'}. ${message} Score ${game.score}.`);
}

const input = createInput(canvas, (action) => {
  if (action === 'throttleup') game.state.throttle = Math.min(1, game.state.throttle + 0.08);
  if (action === 'throttledown') game.state.throttle = Math.max(0, game.state.throttle - 0.08);
  if (game.phase === 'title' && (action === 'enter' || action === ' ' || action === 'pointerdown')) startFlying();
  else if (game.phase === 'ended' && (action === 'r' || action === 'enter' || action === 'pointerdown')) startFlying();
  else if (action === 'r' && game.phase !== 'title') startFlying();
  else if (action === 'p' && game.phase === 'flying') { game.phase = 'paused'; showBanner('Paused'); }
  else if (action === 'p' && game.phase === 'paused') game.phase = 'flying';
});

function spawnContrail() {
  const s = game.state;
  for (const side of [-1, 1]) {
    game.particles.push({
      x: s.x + Math.cos(s.heading) * side * 9 - Math.sin(s.heading) * 6,
      y: s.y - 1,
      z: s.z + Math.sin(s.heading) * side * 9 + Math.cos(s.heading) * 6,
      life: 0.9,
      size: 2.4,
    });
  }
  if (game.particles.length > 260) game.particles.splice(0, game.particles.length - 260);
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event === 'stall' && game.warningCooldown <= 0) {
      audio.playStallWarning();
      game.warningCooldown = 0.9;
    } else if (event === 'fuel-empty') {
      showBanner('Fuel empty — glide her home');
    } else if (event === 'terrain-strike') {
      audio.playCrashNoise();
      showBanner(`Terrain strike! Hull ${Math.round(game.state.hull)}%`);
    } else if (event === 'crashed') {
      audio.playCrashNoise();
      endMission(false, 'The Skimmer broke up on the Ember Coast hills.');
    } else if (event === 'landed-gentle' || event === 'landed-hard') {
      const gentle = event === 'landed-gentle';
      audio.playTouchdownThump(gentle);
      if (game.nextRingIndex >= game.rings.length) {
        if (gentle) game.score += SCORING.gentleLandingBonus;
        endMission(true, gentle ? 'A feather-soft landing on the home runway.' : 'Down safe, if a little firmly.');
      } else {
        showBanner('Touchdown — but rings remain. Take off again!');
        game.state.y += 60;
        game.state.speed = Math.max(game.state.speed, 52);
        game.state.grounded = false;
      }
    }
  }
}

function updateFlying(dt) {
  const previous = { ...game.state };
  const controls = demoMode ? autopilotControls() : input.readControls();
  const events = stepFlightModel(game.state, controls, dt);
  game.elapsed += dt;
  game.warningCooldown = Math.max(0, game.warningCooldown - dt);
  handleFlightEvents(events);
  if (game.phase !== 'flying') return;

  const ring = game.rings[game.nextRingIndex];
  if (ring) {
    const pass = checkRingPass(game.state, previous, ring);
    if (pass) {
      ring.passed = true;
      game.ringsPassed += 1;
      game.nextRingIndex += 1;
      game.score += SCORING.perRing + (pass.clean ? SCORING.cleanRingBonus : 0);
      audio.playRingChime(pass.clean);
      showBanner(pass.clean ? `Clean through ${ring.label}! +${SCORING.perRing + SCORING.cleanRingBonus}` : `${ring.label} clear!`);
      updateObjective();
    }
  }
  if (game.state.fuel <= 0 && game.state.y < 30) {
    endMission(false, 'Out of fuel and out of sky.');
  }
  spawnContrail();
  audio.updateEngineSound(game.state.throttle, game.state.speed, true);
}

// Demo autopilot steers for the current target; also used for screenshots so
// every capture is the real game rendering a real flight state.
function autopilotControls() {
  const target = game.currentTarget || { x: 0, y: 300, z: -1400 };
  const { relative } = bearingTo(game.state, target);
  const desiredPitch = Math.max(-0.4, Math.min(0.4, (target.y - game.state.y) / 420));
  return {
    pitch: Math.max(-1, Math.min(1, (desiredPitch - game.state.pitch) * 2.4)),
    roll: Math.max(-1, Math.min(1, relative * 1.7)),
    throttleDelta: game.state.speed < 74 ? 0.6 : -0.2,
  };
}

// Screenshot/demo staging: place the Skimmer mid-course in golden light.
function stageDemoScene(mode) {
  resetMission();
  game.phase = 'flying';
  const s = game.state;
  if (mode === '2') {          // Ember Ridge, rings behind, city ahead
    s.x = 180; s.y = 560; s.z = -5600; game.state.fuel = 72; s.heading = -0.16; s.roll = -0.42; s.speed = 86; s.throttle = 0.78;
    game.rings.slice(0, 3).forEach((ring) => { ring.passed = true; });
    game.nextRingIndex = 3; game.ringsPassed = 3; game.score = 3650; game.elapsed = 96;
    game.sunHeight = 0.34;
  } else if (mode === '3') {   // Final approach over the harbour to the runway
    s.x = 40; s.y = 170; s.z = 1350; s.heading = 0.03; s.roll = 0.14; s.pitch = -0.06; s.speed = 76; s.throttle = 0.45;
    game.rings.forEach((ring) => { ring.passed = true; });
    game.nextRingIndex = game.rings.length; game.ringsPassed = game.rings.length;
    game.score = 7300; game.elapsed = 188; game.state.fuel = 46;
    game.sunHeight = 0.62;
  } else if (mode === '4') {   // City Lights ring at dusk
    s.x = -260; s.y = 520; s.z = -7050; s.heading = 0.38; s.roll = 0.48; s.speed = 92; s.throttle = 0.85;
    game.rings.slice(0, 4).forEach((ring) => { ring.passed = true; });
    game.nextRingIndex = 4; game.ringsPassed = 4; game.score = 4900; game.elapsed = 132;
    game.state.fuel = 63;
    game.sunHeight = 0.18;
  } else {                     // Cover shot: Harbour Gate dead ahead
    s.x = -420; s.y = 350; s.z = -260; s.heading = 0.30; s.roll = -0.30; s.pitch = 0.06;
    s.speed = 78; s.throttle = 0.72;
    game.sunHeight = 0.5;
  }
  updateObjective();
  game.banner = '';
  game.bannerTime = 0;
}

if (demoMode) stageDemoScene(demoMode);
updateObjective();

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  game.time += dt;
  game.bannerTime = Math.max(0, game.bannerTime - dt);
  for (const particle of game.particles) particle.life -= dt * 0.55;
  game.particles = game.particles.filter((particle) => particle.life > 0);

  if (game.phase === 'flying') updateFlying(dt);
  else if (game.phase === 'title') {
    // Attract mode: the Skimmer cruises the coast behind the title.
    game.state.heading = Math.sin(game.time * 0.07) * 0.22;
    game.state.roll = Math.sin(game.time * 0.07 + 0.6) * 0.34;
    game.state.y = 340 + Math.sin(game.time * 0.23) * 26;
    game.state.z -= dt * 46;
    if (game.state.z < -2600) game.state.z = 900;
    spawnContrail();
  }

  renderer.drawScene(game);
  const { width, height } = renderer.size;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(Math.min(2, window.devicePixelRatio || 1), 0, 0, Math.min(2, window.devicePixelRatio || 1), 0, 0);
  if (game.phase === 'title') { drawHud(ctx, width, height, game); drawTitleScreen(ctx, width, height, game); }
  else if (game.phase === 'ended') { drawHud(ctx, width, height, game); drawEndScreen(ctx, width, height, game); }
  else drawHud(ctx, width, height, game);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
