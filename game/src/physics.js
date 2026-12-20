// Flight model: throttle, pitch and roll discipline, stall behaviour, fuel
// burn, terrain collision damage and the landing judgement.
import { AIRCRAFT } from './config.js';
import { terrainHeight, RUNWAY, distanceToRunwayCentreline } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createAircraftState() {
  return {
    x: 0, y: AIRCRAFT.startAltitude, z: 1500,
    heading: 0,                 // radians, 0 = north (-z)
    pitch: 0, roll: 0,
    speed: AIRCRAFT.startSpeed,
    throttle: 0.62,
    verticalSpeed: 0,
    fuel: AIRCRAFT.fuelCapacity,
    hull: AIRCRAFT.hullCapacity,
    stalled: false,
    grounded: false,
  };
}

export function headingDegrees(state) {
  const deg = ((state.heading * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}

export function speedKnots(state) {
  return state.speed * 1.944;
}

export function altitudeFeet(state) {
  return Math.max(0, state.y * 3.281);
}

export function heightAboveGround(state) {
  return state.y - Math.max(0, terrainHeight(state.x, state.z));
}

// Advance the aircraft one step. Returns events the game shell reacts to.
export function stepFlightModel(state, controls, dt) {
  const events = [];
  state.throttle = clamp(state.throttle + controls.throttleDelta * dt * 0.55, 0, 1);

  // Roll banks the aircraft; bank is what turns it. Pitch trades speed for height.
  const targetRoll = controls.roll * AIRCRAFT.maxRoll;
  state.roll = lerp(state.roll, targetRoll, Math.min(1, dt * AIRCRAFT.rollRate));
  const targetPitch = controls.pitch * AIRCRAFT.maxPitch;
  state.pitch = lerp(state.pitch, targetPitch, Math.min(1, dt * 2.1));
  state.heading += Math.sin(state.roll) * AIRCRAFT.turnRate * dt * (0.55 + state.speed / 130);

  const enginePower = state.fuel > 0 ? state.throttle : 0;
  const thrustAccel = enginePower * 15.5;
  const dragAccel = 0.0016 * state.speed * state.speed + 1.1;
  const gravityAlongPath = Math.sin(state.pitch) * AIRCRAFT.gravityPull;
  state.speed = clamp(state.speed + (thrustAccel - dragAccel - gravityAlongPath) * dt, 8, AIRCRAFT.maxSpeed);

  state.stalled = state.speed < AIRCRAFT.minSpeed;
  if (state.stalled) events.push('stall');

  const climbRate = Math.sin(state.pitch) * state.speed * (state.stalled ? 0.25 : 1);
  state.verticalSpeed = lerp(state.verticalSpeed, climbRate - (state.stalled ? 7 : 0), Math.min(1, dt * 2.4));

  const forwardX = Math.sin(state.heading) * Math.cos(state.pitch);
  const forwardZ = -Math.cos(state.heading) * Math.cos(state.pitch);
  state.x += forwardX * state.speed * dt;
  state.z += forwardZ * state.speed * dt;
  state.y += state.verticalSpeed * dt;
  state.y = Math.min(state.y, 2400);

  // Fuel: full throttle is fast but thirsty; gliding home is a real option.
  const burn = lerp(0.12, AIRCRAFT.fuelBurnFull, state.throttle * state.throttle);
  state.fuel = Math.max(0, state.fuel - burn * dt);
  if (state.fuel === 0 && enginePower > 0) events.push('fuel-empty');

  // Terrain contact: gentle on the runway is a landing, anywhere else hurts.
  const ground = Math.max(0, terrainHeight(state.x, state.z));
  if (state.y <= ground + 4) {
    const onRunway = distanceToRunwayCentreline(state.x) < RUNWAY.width / 2 + 8
      && state.z > -RUNWAY.length / 2 - 60 && state.z < RUNWAY.length / 2 + 120;
    const aligned = Math.abs(Math.sin(state.heading)) < 0.24;
    if (onRunway && aligned && state.verticalSpeed > -9 && state.speed < 78) {
      state.y = ground + 4;
      state.grounded = true;
      events.push(state.verticalSpeed > -3.2 ? 'landed-gentle' : 'landed-hard');
      state.speed = Math.max(0, state.speed - dt * 14);
    } else {
      const impact = Math.abs(state.verticalSpeed) + Math.max(0, state.speed - 55) * 0.35;
      state.hull = Math.max(0, state.hull - impact * 2.6);
      state.y = ground + 26;
      state.verticalSpeed = Math.abs(state.verticalSpeed) * 0.35 + 4;
      state.speed *= 0.82;
      events.push(state.hull <= 0 ? 'crashed' : 'terrain-strike');
    }
  }
  return events;
}

// Did the aircraft thread the ring this step? Rings face the course direction,
// so crossing the ring plane within its radius counts, centre hits score more.
export function checkRingPass(state, previous, ring) {
  const crossed = (previous.z - ring.z) * (state.z - ring.z) <= 0 && previous.z !== state.z;
  if (!crossed) return null;
  const t = (ring.z - previous.z) / (state.z - previous.z);
  const hitX = previous.x + (state.x - previous.x) * t;
  const hitY = previous.y + (state.y - previous.y) * t;
  const offset = Math.hypot(hitX - ring.x, hitY - ring.y);
  if (offset > ring.radius) return null;
  return { offset, clean: offset < ring.radius * 0.38 };
}

export function bearingTo(state, target) {
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const absolute = Math.atan2(dx, -dz);
  let relative = absolute - state.heading;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;
  return { relative, distance: Math.hypot(dx, dz, (target.y ?? state.y) - state.y) };
}
