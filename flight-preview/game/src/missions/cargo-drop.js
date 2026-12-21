// Canyon cargo drop (Mission 2): three low gates up the harbour canyon,
// then a supply pod released over the offshore platform. The pod falls
// under gravity with drag and a drogue chute, so release height, speed
// and crosswind decide where it lands — the reticle shows the prediction.
import { CANYON_GATES, CARGO_PLATFORM } from '../config.js';

export function makeCanyonGates() {
  return CANYON_GATES.map((gate, index) => ({ ...gate, index, passed: false }));
}

export function createCargoState() {
  return {
    phase: 'carried', // carried -> falling -> delivered | missed
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    splashAge: 0,
    landingDistance: null,
  };
}

// A gate counts when the aircraft passes through its disc: close to the
// centre plane and inside the radius, checked as a swept segment so a
// fast pass between frames still registers.
export function checkCanyonGateThread(state, previous, gate) {
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = previous.x + (state.x - previous.x) * t;
    const y = previous.y + (state.y - previous.y) * t;
    const z = previous.z + (state.z - previous.z) * t;
    if (Math.hypot(x - gate.x, y - gate.y, z - gate.z) < gate.radius) {
      const offset = Math.hypot(x - gate.x, y - gate.y);
      return { offset, clean: offset < gate.radius * 0.45 };
    }
  }
  return null;
}

export function releaseCargoPod(cargo, state) {
  if (cargo.phase !== 'carried') return false;
  cargo.phase = 'falling';
  cargo.x = state.x; cargo.y = state.y - 6; cargo.z = state.z;
  cargo.vx = Math.sin(state.heading) * state.speed;
  cargo.vy = state.verticalSpeed - 2;
  cargo.vz = -Math.cos(state.heading) * state.speed;
  return true;
}

// Ballistic pod with drag and a drogue that caps descent speed; returns
// 'delivered' / 'missed' on the step it reaches deck or sea, else null.
export function updateCargoPod(cargo, dt) {
  if (cargo.phase === 'delivered' || cargo.phase === 'missed') {
    cargo.splashAge += dt;
    return null;
  }
  if (cargo.phase !== 'falling') return null;
  const drag = Math.exp(-dt * 0.16);
  cargo.vx *= drag; cargo.vz *= drag;
  cargo.vy = Math.max(-14, cargo.vy - 9.8 * dt * 0.62); // drogue chute
  cargo.x += cargo.vx * dt;
  cargo.y += cargo.vy * dt;
  cargo.z += cargo.vz * dt;
  const deckDistance = Math.hypot(cargo.x - CARGO_PLATFORM.x, cargo.z - CARGO_PLATFORM.z);
  if (cargo.y <= CARGO_PLATFORM.y + 3 && deckDistance <= CARGO_PLATFORM.deckRadius) {
    cargo.y = CARGO_PLATFORM.y + 3;
    cargo.phase = 'delivered';
    cargo.landingDistance = deckDistance;
    return 'delivered';
  }
  if (cargo.y <= 2) {
    cargo.y = 2;
    cargo.phase = 'missed';
    cargo.landingDistance = deckDistance;
    return 'missed';
  }
  return null;
}

// Where the pod would land if released now: integrate the same physics
// ahead of time so the HUD reticle is honest, not decorative.
export function predictCargoImpact(state) {
  const probe = createCargoState();
  releaseCargoPod(probe, state);
  for (let i = 0; i < 900 && probe.phase === 'falling'; i++) updateCargoPod(probe, 1 / 30);
  return {
    x: probe.x, y: probe.y, z: probe.z,
    onDeck: probe.phase === 'delivered',
    distance: probe.landingDistance ?? 999,
  };
}
