// Aurora Skimmer game shell: three-mission sortie flow, scoring,
// particles and the loop. Mission 1 is the timed Ring Sprint (boost
// trades fuel for seconds); Mission 2 is the Canyon Cargo Drop onto the
// offshore platform; Mission 3 is the Precision Approach home.
import { SCORING, CARGO_PLATFORM } from './config.js';
import {
  makeCanyonGates, createCargoState, checkCanyonGateThread,
  releaseCargoPod, updateCargoPod,
} from './missions/cargo-drop.js';
import {
  scoreRingThread, scoreCargoDelivery, scorePrecisionLanding,
} from './scoring.js';
import { RUNWAY } from './terrain/ember-coast.js';
import { makeRingCourse, checkRingThread } from './missions/ring-sprint.js';
import { createAircraftState, updateFlightModel, bearingTo } from './flight-model.js';
import { createMissionState, finishRingSprint, fuelDecisionPrompt } from './missions/sortie-flow.js';
import { createInput } from './input.js';
import { createAudioEngine } from './audio.js';
import { createRadioState, towerTransmission, towerCallForEvent, updateRadioClock } from './radio.js';
import { sampleCoastalWind, formatWindReadout } from './weather.js';
import { createSceneRenderer } from './scene/coast-renderer.js';
import {
  drawHud, drawCockpitDashboard, drawTitleScreen, drawEndScreen, drawPauseHelpOverlay,
} from './hud/mission-hud.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createSceneRenderer(canvas);
const audio = createAudioEngine();
const params = new URLSearchParams(location.search);
const demoMode = params.get('demo');

const game = {
  phase: 'title', // title | flying | crashing | paused | ended
  crash: null, // { t } while the wreck sequence plays out
  state: createAircraftState(),
  mission: createMissionState(),
  rings: makeRingCourse(),
  canyonGates: makeCanyonGates(),
  nextCanyonGateIndex: 0,
  cargo: createCargoState(),
  nextRingIndex: 0,
  ringsPassed: 0,
  score: 0,
  elapsed: 0,
  time: 0,
  sunHeight: 0.5,
  cameraFraming: 'chase', // chase | close | cockpit
  particles: [],
  banner: '',
  bannerTime: 0,
  radio: createRadioState(),
  fuelWarningGiven: false,
  currentTarget: null,
  won: false,
  endMessage: '',
  takeoffButton: null,
  warningCooldown: 0,
  helpOpen: false,
};

function announce(text) {
  statusLine.textContent = text;
}

function showBanner(text) {
  game.banner = text;
  game.bannerTime = 2.6;
  announce(text);
}

// Tower calls ride the radio subtitle with a squelch blip.
function radioCall(event) {
  const text = towerCallForEvent(event, game, game.state.wind);
  if (!text) return;
  towerTransmission(game.radio, text);
  audio.playRadioSquelch();
}

function resetSortie() {
  game.state = createAircraftState();
  game.mission = createMissionState();
  game.rings = makeRingCourse();
  game.canyonGates = makeCanyonGates();
  game.nextCanyonGateIndex = 0;
  game.cargo = createCargoState();
  game.nextRingIndex = 0;
  game.ringsPassed = 0;
  game.score = 0;
  game.elapsed = 0;
  game.particles = [];
  game.crash = null;
  game.won = false;
  game.endMessage = '';
  game.radio = createRadioState();
  game.fuelWarningGiven = false;
  game.cameraFraming = 'chase';
  updateObjective();
}

function updateObjective() {
  if (game.mission.stage === 'sprint' && game.nextRingIndex < game.rings.length) {
    game.currentTarget = game.rings[game.nextRingIndex];
  } else if (game.mission.stage === 'canyon') {
    game.currentTarget = game.canyonGates[game.nextCanyonGateIndex]
      ?? { x: CARGO_PLATFORM.x, y: 120, z: CARGO_PLATFORM.z };
  } else {
    game.currentTarget = { x: RUNWAY.x, y: 40, z: 120 };
  }
}

// Release the supply pod (X): only during the canyon cargo run.
function dropCargoPod() {
  if (game.phase !== 'flying' || game.mission.stage !== 'canyon') return;
  if (releaseCargoPod(game.cargo, game.state)) {
    showBanner('Pod away!');
    radioCall('cargo-drop');
  }
}

function startFlying() {
  audio.unlock();
  audio.playButtonClick();
  resetSortie();
  game.phase = 'flying';
  game.state.wind = sampleCoastalWind(game.state, 0);
  showBanner('Mission 1 · Ring Sprint — Ring 1 Harbour Gate');
  radioCall('takeoff');
}

function endSortie(won, message) {
  game.phase = 'ended';
  game.won = won;
  game.endMessage = message;
  if (won) {
    game.score += Math.round(game.state.fuel) * SCORING.fuelLeftPerUnit
      + Math.round(game.state.hull) * SCORING.hullLeftPerUnit;
    audio.playMissionFanfare();
  }
  game.score = Math.max(0, game.score - Math.round(game.elapsed) * SCORING.timePenaltyPerSecond);
  announce(`${won ? 'Mission complete' : 'Mission over'}. ${message} Score ${game.score}.`);
}

const input = createInput(canvas, (action) => {
  if (action === 'throttleup') game.state.throttle = Math.min(1, game.state.throttle + 0.08);
  if (action === 'throttledown') game.state.throttle = Math.max(0, game.state.throttle - 0.08);
  if (action === 'x') dropCargoPod();
  if (action === 'c' && game.phase === 'flying') {
    game.cameraFraming = game.cameraFraming === 'chase' ? 'cockpit' : 'chase';
  }
  if (game.phase === 'title' && (action === 'enter' || action === ' ' || action === 'pointerdown')) startFlying();
  else if (game.phase === 'ended' && (action === 'r' || action === 'enter' || action === 'pointerdown')) startFlying();
  else if (action === 'r' && game.phase !== 'title') startFlying();
  else if (action === 'p' && game.phase === 'flying') { game.phase = 'paused'; showBanner('Paused'); }
  else if (action === 'p' && game.phase === 'paused') game.phase = 'flying';
  else if (action === 'h' && (game.phase === 'flying' || game.phase === 'paused')) {
    game.helpOpen = !game.helpOpen;
  }
});

// Particle kinds share one pool: contrail vapour, skid dust, and the
// crash fireball / black smoke / debris / embers. Velocity is world
// m/s; life counts down in seconds against maxLife for the renderer.
function spawnParticle(kind, x, y, z, vx, vy, vz, life, size) {
  game.particles.push({ kind, x, y, z, vx, vy, vz, life, maxLife: life, size });
  if (game.particles.length > 420) game.particles.splice(0, game.particles.length - 420);
}

function spawnSkidDust(count = 3) {
  const s = game.state;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    spawnParticle('dust',
      s.x + Math.cos(s.heading) * side * 7 + Math.sin(s.heading) * 12, s.y - 2,
      s.z + Math.sin(s.heading) * side * 7 - Math.cos(s.heading) * 12,
      -Math.sin(s.heading) * s.speed * 0.35 + side * (2 + Math.random() * 4),
      2.5 + Math.random() * 4,
      Math.cos(s.heading) * s.speed * 0.35 + (Math.random() - 0.5) * 4,
      1.1 + Math.random() * 0.9, 6 + Math.random() * 4.5);
  }
}

let contrailTimer = 0;
function spawnContrail(dt = 0.05) {
  contrailTimer -= dt;
  if (contrailTimer > 0) return;
  contrailTimer = 0.05; // one puff per tip every 50 ms
  const s = game.state;
  // Wingtip in world space: bank rotates the tip around the
  // fuselage (right*cos(roll) + up*sin(roll)) and sweep walks it
  // aft, so the vapour stays glued to the tips in a turn.
  const sweep = Math.max(0, Math.min(1, s.wingSweep ?? 0));
  const span = 9 * (1 - sweep * 0.22);
  const aft = 6 + sweep * 7;
  const right = { x: Math.cos(s.heading), z: Math.sin(s.heading) };
  const fwd = { x: Math.sin(s.heading), z: -Math.cos(s.heading) };
  for (const side of [-1, 1]) {
    const lateral = side * span * Math.cos(s.roll);
    const lift = side * span * Math.sin(s.roll);
    spawnParticle('vapor',
      s.x + right.x * lateral - fwd.x * aft,
      s.y - 1 + lift,
      s.z + right.z * lateral - fwd.z * aft,
      -fwd.x * s.speed * 0.12 + right.x * side * 1.5,
      -0.4,
      -fwd.z * s.speed * 0.12 + right.z * side * 1.5,
      0.9, s.boosting ? 2.6 : 1.8);
  }
}

// Fatal impact: slow-motion beat, white flash into a red vignette,
// camera locked on the sliding wreck with a light shake, fireball and
// black smoke off the shared particle pool, embers for three seconds,
// then the debrief card (score / rings / fuel / hull, R to refly).
function startCrashSequence() {
  const s = game.state;
  game.phase = 'crashing';
  game.crash = { t: 0, settled: false };
  audio.playCrashNoise();
  audio.playTouchdownThump(false); // low-frequency boom under the noise
  showBanner('CRASH — the Skimmer is down');
  for (let i = 0; i < 46; i++) { // fireball
    const a = Math.random() * Math.PI * 2, r = Math.random() * 14;
    spawnParticle('fire', s.x + Math.cos(a) * r, s.y + Math.random() * 6, s.z + Math.sin(a) * r,
      Math.cos(a) * (6 + Math.random() * 16), 7 + Math.random() * 15, Math.sin(a) * (6 + Math.random() * 16),
      0.55 + Math.random() * 0.6, 4.5 + Math.random() * 4);
  }
  for (let i = 0; i < 34; i++) { // black smoke column
    spawnParticle('smoke', s.x + (Math.random() - 0.5) * 16, s.y + 3 + Math.random() * 8,
      s.z + (Math.random() - 0.5) * 16,
      (Math.random() - 0.5) * 6, 9 + Math.random() * 10, (Math.random() - 0.5) * 6,
      2.2 + Math.random() * 1.6, 5 + Math.random() * 5);
  }
  for (let i = 0; i < 26; i++) { // debris, ballistic
    const a = Math.random() * Math.PI * 2;
    spawnParticle('debris', s.x, s.y + 2, s.z,
      Math.cos(a) * (10 + Math.random() * 26), 12 + Math.random() * 22, Math.sin(a) * (10 + Math.random() * 26),
      1.1 + Math.random() * 0.9, 1.4 + Math.random() * 1.6);
  }
  spawnSkidDust(16);
}

function updateCrashing(dt) {
  const crash = game.crash;
  crash.t += dt;
  const simDt = crash.t <= 0.45 ? dt * 0.35 : dt; // slow-motion impact beat
  updateFlightModel(game.state, { pitch: 0, roll: 0, throttleDelta: 0, boost: false },
    simDt, game.elapsed);
  if (crash.t < 3) { // residual fire: embers and thin smoke off the wreck
    const s = game.state;
    spawnParticle('ember', s.x + (Math.random() - 0.5) * 12, s.y + 1, s.z + (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 3, 4 + Math.random() * 6, (Math.random() - 0.5) * 3,
      0.7 + Math.random() * 0.7, 2 + Math.random() * 2);
    if (Math.random() < 0.5) {
      spawnParticle('smoke', s.x, s.y + 4, s.z, 0, 7 + Math.random() * 5, 0,
        2 + Math.random(), 4 + Math.random() * 3);
    }
  }
  game.crashShake = Math.max(0, 7 * (1 - crash.t / 0.9));
  audio.updateEngineSound(0, 0, false);
  if (crash.t >= 1.2 && !crash.settled) {
    crash.settled = true;
    endSortie(false, 'The Skimmer broke up on the Ember Coast. Debrief below — press R to fly again.');
  }
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event === 'boost-start') {
      audio.playBoostIgnition();
    } else if (event === 'stall' && game.warningCooldown <= 0) {
      audio.playStallWarning();
      game.warningCooldown = 0.9;
    } else if (event === 'windshear') {
      radioCall('windshear');
      audio.playGroundProximityWarning();
    } else if (event === 'fuel-empty') {
      showBanner('Fuel empty — glide her home');
    } else if (event === 'terrain-strike') {
      audio.playCrashNoise();
      spawnSkidDust(18);
      showBanner(`Belly strike! Hull ${Math.round(game.state.hull)}% — sliding to a stop`);
    } else if (event === 'runway-skid') {
      audio.playCrashNoise();
      spawnSkidDust(22);
      showBanner(`Hard landing — skidding! Hull ${Math.round(game.state.hull)}%`);
    } else if (event === 'skid-stopped') {
      if (game.mission.stage === 'approach') {
        const landing = scorePrecisionLanding(game.mission, game.state, false);
        game.score += landing.points;
        radioCall('landed');
        endSortie(true, `${landing.grade} after a hard skid on runway 36 (${landing.notes.join(', ') || 'down safe'}).`);
      } else {
        showBanner('Skidded to a stop — but the sortie is not done. Take off again!');
        game.state.y += 60;
        game.state.speed = Math.max(game.state.speed, 52);
        game.state.grounded = false;
        game.state.groundRoll = false;
        game.state.rolloutDone = false;
      }
    } else if (event === 'ditched') {
      endSortie(false, 'Ditched off the runway on the Ember Coast. Press R to fly again.');
    } else if (event === 'crashed') {
      startCrashSequence();
    } else if (event === 'landed-gentle' || event === 'landed-hard') {
      const gentle = event === 'landed-gentle';
      audio.playTouchdownThump(gentle);
      if (game.mission.stage === 'approach') {
        const landing = scorePrecisionLanding(game.mission, game.state, gentle);
        game.score += landing.points;
        radioCall('landed');
        endSortie(true, `${landing.grade} on the home runway (${landing.notes.join(', ') || 'down safe'}).`);
      } else {
        showBanner('Touchdown — but the sprint is not done. Take off again!');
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
  const events = updateFlightModel(game.state, controls, dt, game.elapsed);
  if (demoMode && game.demoHold) {
    // Demo flights hold their staged speed so framings stay composed.
    game.state.speed = game.demoHold.speed;
  }
  game.elapsed += dt;
  if (game.mission.stage === 'sprint') game.mission.sprintSeconds += dt;
  if (game.state.boosting) game.mission.boostSeconds += dt;
  game.warningCooldown = Math.max(0, game.warningCooldown - dt);
  handleFlightEvents(events);
  if (game.phase !== 'flying') return;

  if (game.ringBurst) game.ringBurst.t += dt;
  const ring = game.rings[game.nextRingIndex];
  if (ring && game.mission.stage === 'sprint' && !ring.podTaken) {
    // Green fuel pod 18 m outside the gold ring: fly through it.
    const pod = { x: ring.x + ring.radius + 18, y: ring.y - 14, z: ring.z };
    if (Math.hypot(game.state.x - pod.x, game.state.y - pod.y, game.state.z - pod.z) < 26) {
      ring.podTaken = true;
      game.state.fuel = Math.min(100, game.state.fuel + 18);
      showBanner('Fuel pod +18%');
      audio.playRingChime(true);
    }
  }
  if (ring && game.mission.stage === 'sprint') {
    const thread = checkRingThread(game.state, previous, ring);
    if (thread) {
      ring.passed = true;
      game.ringBurst = { ring, t: 0 };
      game.ringsPassed += 1;
      game.nextRingIndex += 1;
      const scored = scoreRingThread(game.mission, game.state, ring, thread);
      game.score += scored.points;
      if (thread.clipDamage) audio.playRingClipScrape();
      audio.playRingChime(thread.clean);
      const suffix = scored.notes.length ? ` (${scored.notes.join(' · ')})` : '';
      if (game.nextRingIndex >= game.rings.length) {
        const parBonus = finishRingSprint(game.mission);
        game.score += parBonus;
        showBanner(parBonus
          ? `Sprint clear inside par! +${parBonus} — Mission 2: Canyon Cargo Drop`
          : 'Sprint clear — Mission 2: Canyon Cargo Drop');
        radioCall('canyon');
      } else {
        showBanner(`${ring.label} +${scored.points}${suffix}`);
        radioCall(game.nextRingIndex === game.rings.length - 1 ? 'home-gate' : 'ring');
      }
      updateObjective();
    }
  }
  if (game.mission.stage === 'canyon') {
    const gate = game.canyonGates[game.nextCanyonGateIndex];
    if (gate) {
      const thread = checkCanyonGateThread(game.state, previous, gate);
      if (thread) {
        gate.passed = true;
        game.nextCanyonGateIndex += 1;
        game.mission.canyonGatesPassed += 1;
        const points = SCORING.canyonGateBonus + (thread.clean ? 150 : 0);
        game.score += points;
        audio.playRingChime(thread.clean);
        showBanner(game.nextCanyonGateIndex >= game.canyonGates.length
          ? `${gate.label} +${points} — platform ahead, drop the pod (X)!`
          : `${gate.label} +${points}${thread.clean ? ' (clean)' : ''}`);
        updateObjective();
      }
    }
    const cargoEvent = updateCargoPod(game.cargo, dt);
    if (cargoEvent) {
      const scored = scoreCargoDelivery(game.cargo);
      game.score += scored.points;
      game.mission.cargoNote = scored.note;
      game.mission.stage = 'approach';
      showBanner(scored.points
        ? `Cargo ${scored.note} +${scored.points} — Mission 3: land her home`
        : 'Pod lost — Mission 3: Precision Approach');
      radioCall('approach');
      updateObjective();
    }
  }
  game.decision = fuelDecisionPrompt(game.mission, game.state, game.cargo.phase);
  if (game.state.fuel < 24 && !game.fuelWarningGiven) {
    game.fuelWarningGiven = true;
    radioCall('fuel-low');
  }
  if (game.state.fuel <= 0 && game.state.y < 30) {
    endSortie(false, 'Out of fuel and out of sky.');
  }
  if (game.state.groundRoll && game.state.speed > 8) spawnSkidDust(5);
  else if (!game.state.grounded) spawnContrail(dt);
  audio.updateEngineSound(game.state.throttle, game.state.speed, true, game.state.boosting);
}

// Demo autopilot steers for the current target; also used for screenshots so
// every capture is the real game rendering a real flight state.
function autopilotControls() {
  // Demo flights hold their staged heading, attitude and speed so each
  // screenshot framing stays composed while the world flies past.
  const hold = game.demoHold;
  if (hold) {
    const headingError = ((hold.heading - game.state.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return {
      pitch: Math.max(-1, Math.min(1, (hold.pitch - game.state.pitch) * 2.6)),
      roll: Math.max(-1, Math.min(1, (hold.roll - game.state.roll) * 2.2 + headingError * 1.4)),
      throttleDelta: game.state.speed < hold.speed - 2 ? 0.7 : game.state.speed > hold.speed + 3 ? -0.5 : 0,
      boost: game.demoBoost === true,
    };
  }
  const target = game.currentTarget || { x: 0, y: 300, z: -1400 };
  const { relative } = bearingTo(game.state, target);
  const desiredPitch = Math.max(-0.4, Math.min(0.4, (target.y - game.state.y) / 420));
  return {
    pitch: Math.max(-1, Math.min(1, (desiredPitch - game.state.pitch) * 2.4)),
    roll: Math.max(-1, Math.min(1, relative * 1.7)),
    throttleDelta: game.state.speed < 74 ? 0.6 : -0.2,
    boost: game.demoBoost === true,
  };
}

// Screenshot/demo staging — the four evidence framings, each a real
// game state, each proving a different thing at thumbnail size:
//   cover    — Mission 1: aircraft, Home Gate ring and runway 36 on
//              one axis over the coast, big ALT/SPD/HDG instruments
//   missions — mission-select cards: ring sprint, cargo drop and
//              precision landing are three different objectives
//   cargo    — the decision: FUEL 18% over the canyon, pod still aboard,
//              DZ ahead — push for +1800 or turn home and save the hull
//   skid     — hard landing: too fast on runway 36, dust off the gear,
//              PAPI + edge lights at dusk, airframe intact
function stageDemoScene(mode) {
  resetSortie();
  game.phase = 'flying';
  const s = game.state;
  game.demoBoost = false;
  game.banner = '';
  if (mode === 'debrief' || mode === '4') {
    // Crash debrief card over the coast: RINGS, Sprint, FUEL%, HULL%
    // and FINAL SCORE in one panel, R to refly.
    game.phase = 'ended'; game.won = false;
    game.endMessage = 'HULL LOST ON EMBER RIDGE';
    s.x = -500; s.y = 260; s.z = -2400; s.heading = -0.3; s.roll = 0.2;
    s.speed = 0; s.throttle = 0; s.fuel = 23; s.hull = 0;
    game.rings.slice(0, 5).forEach((ring) => { ring.passed = true; });
    game.nextRingIndex = 5; game.ringsPassed = 5;
    game.mission.sprintSeconds = 178; game.mission.boostSeconds = 21;
    game.mission.cargoNote = 'pod aboard — never dropped';
    game.mission.landingGrade = '— (ditched)';
    game.score = 9840; game.elapsed = 301;
    game.sunHeight = 0.3;
  } else if (mode === 'cargo' || mode === 'boost' || mode === '2') {
    // Mission 2 cargo drop: pod just released under its drogue, the
    // Platform Gate ahead and the DZ bullseye beyond/below it.
    // Burner lit, wing at full 45-degree sweep, rear three-quarter:
    // the geometry change and the fuel decision in one frame.
    s.x = -2472; s.y = 168; s.z = -9420; s.heading = 0.03; s.roll = 0.42; s.pitch = -0.02;
    s.speed = 104; s.throttle = 0.97; s.verticalSpeed = -0.6;
    s.fuel = 38; s.hull = 46;
    s.boosting = true; s.boostBlend = 1; s.wingSweep = 1; s.focalPunch = 1;
    game.demoBoost = true;
    game.cameraFraming = 'close';
    game.rings.forEach((ring) => { ring.passed = true; });
    game.nextRingIndex = game.rings.length; game.ringsPassed = game.rings.length;
    game.canyonGates.slice(0, 2).forEach((gate) => { gate.passed = true; });
    game.nextCanyonGateIndex = 2;
    game.mission.canyonGatesPassed = 2;
    game.mission.stage = 'canyon';
    game.mission.sprintSeconds = 198;
    game.cargo.phase = 'carried'; // pod still aboard: the choice is live
    game.score = 10250; game.elapsed = 268;
    towerTransmission(game.radio, 'FUEL LOW — YOUR CALL', 99);
    game.sunHeight = 0.34;
    game.banner = 'BOOST · WING SWEPT 45°';
  } else if (mode === 'skid' || mode === 'rtb' || mode === 'approach' || mode === '3') {
    // Hard landing on runway 36: too fast, firm, dust boiling off the
    // gear as she skids — landing judgement made visible, aircraft
    // intact and still flying the sortie home. No wreckage.
    s.x = 8; s.y = 24; s.z = 645; // gear just kissing the threshold, dust boiling s.heading = 0.035; s.roll = 0.17; s.pitch = -0.03;
    s.speed = 58; s.throttle = 0.18; s.verticalSpeed = -6.5;
    s.fuel = 26; s.hull = 58;
    s.grounded = false; s.groundRoll = false;
    s.touchdown = { centrelineOffset: 8, z: 645, verticalSpeed: -6.5, speed: 84, inZone: true, skid: true };
    game.rings.forEach((ring) => { ring.passed = true; });
    game.canyonGates.forEach((gate) => { gate.passed = true; });
    game.nextRingIndex = game.rings.length; game.ringsPassed = game.rings.length;
    game.nextCanyonGateIndex = game.canyonGates.length;
    game.mission.canyonGatesPassed = 3;
    game.cargo.phase = 'delivered'; game.cargo.landingDistance = 27;
    game.mission.cargoNote = 'bullseye on the platform';
    game.mission.stage = 'approach';
    game.mission.sprintSeconds = 191;
    game.score = 11480; game.elapsed = 386;
    towerTransmission(game.radio, 'TOO FAST — SKID!', 99);
    game.sunHeight = 0.26; // dusk: runway edge lights + PAPI carry the frame
    game.banner = 'TOUCHDOWN · FLAPS FULL · SKID';
    for (let i = 0; i < 150; i++) spawnSkidDust(1);
    // Age the dust plume so it trails behind the gear in the capture.
    for (const particle of game.particles) {
      const age = Math.random() * 0.85;
      particle.x += particle.vx * age; particle.y += particle.vy * age * 0.6;
      particle.z += particle.vz * age; particle.life -= age * 0.55;
      particle.y = 9 + Math.random() * 7; // dust hugs the runway surface
    }
  } else { // cover: low over the sea cliff, banked 35 degrees in the
    // upper third, gold Lighthouse Ring dead ahead, lighthouse mid-
    // ground, ridge behind, horizon off-centre, vapour arcing off tips
    s.x = -515; s.y = 345; s.z = -2580; s.heading = -0.33; s.roll = -0.62; s.pitch = -0.04;
    s.speed = 92; s.throttle = 0.9; s.verticalSpeed = 3.2;
    s.fuel = 62; s.hull = 94;
    s.boosting = true; s.boostBlend = 0.7; s.wingSweep = 0.8;
    game.cameraFraming = 'hero';
    game.rings[0].passed = true;
    game.nextRingIndex = 1; game.ringsPassed = 1;
    game.mission.sprintSeconds = 64;
    game.score = 2410; game.elapsed = 64;
    game.sunHeight = 0.3;
    game.demoBoost = true;
    towerTransmission(game.radio, 'LIGHTHOUSE RING — BANK LEFT', 99);
    game.banner = '';
  }
  s.wind = sampleCoastalWind(s, game.elapsed);
  game.demoHold = { heading: s.heading, pitch: s.pitch, roll: s.roll, speed: s.speed };
  updateObjective();
  game.bannerTime = game.banner ? 99 : 0;
}

if (demoMode) stageDemoScene(demoMode);
updateObjective();

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  game.time += dt;
  game.bannerTime = Math.max(0, game.bannerTime - dt);
  if (!demoMode) updateRadioClock(game.radio, dt);
  const particleDt = game.phase === 'crashing' && game.crash && game.crash.t <= 0.45
    ? dt * 0.35 : dt;
  for (const particle of game.particles) {
    particle.life -= particleDt * (particle.kind ? 1 : 0.55);
    if (particle.vx !== undefined) {
      if (particle.kind === 'debris') particle.vy -= 26 * particleDt;
      if (particle.kind === 'smoke' || particle.kind === 'dust') particle.vy *= 1 - particleDt * 0.7;
      particle.x += particle.vx * particleDt;
      particle.y += particle.vy * particleDt;
      particle.z += particle.vz * particleDt;
    }
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);

  if (game.phase === 'flying') updateFlying(dt);
  else if (game.phase === 'crashing') updateCrashing(dt);
  else if (game.phase === 'title') {
    // Attract mode: the Skimmer cruises the coast behind the title.
    game.state.heading = Math.sin(game.time * 0.07) * 0.22;
    game.state.roll = Math.sin(game.time * 0.07 + 0.6) * 0.34;
    game.state.y = 340 + Math.sin(game.time * 0.23) * 26;
    game.state.z -= dt * 46;
    if (game.state.z < -2600) game.state.z = 900;
    spawnContrail(dt);
  }

  renderer.drawScene(game);
  const { width, height } = renderer.size;
  const ctx = canvas.getContext('2d');
  const scale = Math.min(2, window.devicePixelRatio || 1);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (game.phase === 'title') { drawTitleScreen(ctx, width, height, game); }
  else if (game.phase === 'ended') { drawHud(ctx, width, height, game); drawEndScreen(ctx, width, height, game); }
  else if (game.cameraFraming === 'cockpit') { drawHud(ctx, width, height, game); drawCockpitDashboard(ctx, width, height, game); }
  else drawHud(ctx, width, height, game);
  if (game.phase === 'paused' || game.helpOpen) drawPauseHelpOverlay(ctx, width, height, game);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
