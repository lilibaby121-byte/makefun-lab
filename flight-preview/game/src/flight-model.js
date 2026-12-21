// Flight model: throttle and boost discipline, pitch/roll turning, stall
// behaviour, fuel burn, terrain collision damage and landing judgement.
// Boost (Shift) is the sprint trade: big thrust and a higher ceiling,
// paid for with triple fuel burn — seconds now, glide home later.
import { AIRCRAFT } from './config.js';
import { terrainHeight, RUNWAY, distanceToRunwayCentreline } from './terrain/ember-coast.js';
import { sampleCoastalWind, windshearRisk } from './weather.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createAircraftState() {
  return {
    x: 0, y: AIRCRAFT.startAltitude, z: 1500,
    heading: 0,                 // radians, 0 = north (-z)
    pitch: 0, roll: 0,
    speed: AIRCRAFT.startSpeed,
    throttle: 0.62,
    boosting: false,
    boostBlend: 0,
    focalPunch: 0,            // 0..1 lens punch: 0.25 s attack, 0.6 s release
    wingSweep: 0,             // 0 straight, ~0.72 = 25deg+, 1 = 45deg burner sweep
    spoiler: 0,               // 0..1 upper-wing spoiler deployment            // eased 0..1 for flame/lens, not physics
    verticalSpeed: 0,
    fuel: AIRCRAFT.fuelCapacity,
    hull: AIRCRAFT.hullCapacity,
    stalled: false,
    grounded: false,
    crashed: false,           // fatal impact: wreck, never bounces back
    groundRoll: false,        // belly/skid rollout: decelerate, no bounce
    rolloutDone: false,
    wind: null,                 // latest coastal-wind sample, for HUD/tower
    windshear: 'none',
    touchdown: null,            // filled on landing for mission scoring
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

export function bearingTo(state, target) {
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const absolute = Math.atan2(dx, -dz);
  let relative = absolute - state.heading;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;
  return { relative, distance: Math.hypot(dx, dz, (target.y ?? state.y) - state.y) };
}

// Advance the aircraft one step. Returns events the game shell reacts to.
export function updateFlightModel(state, controls, dt, time = 0) {
  const events = [];
  // Wreck / skid rollout: the airframe stays on the surface and sheds
  // speed. No branch here ever lifts it back into the air.
  if (state.crashed || state.groundRoll) {
    const ground = Math.max(0, terrainHeight(state.x, state.z));
    state.y = ground + 4;
    state.verticalSpeed = 0;
    state.boosting = false;
    state.focalPunch = Math.max(0, (state.focalPunch ?? 0) - dt / 0.6);
    state.x += Math.sin(state.heading) * state.speed * dt;
    state.z += -Math.cos(state.heading) * state.speed * dt;
    state.speed = Math.max(0, state.speed - dt * (state.crashed ? 30 : 22));
    state.roll = lerp(state.roll, state.crashed ? 0.5 : 0, Math.min(1, dt * 1.6));
    state.pitch = lerp(state.pitch, state.crashed ? -0.12 : 0, Math.min(1, dt * 1.6));
    if (!state.crashed && state.speed <= 2 && !state.rolloutDone) {
      state.rolloutDone = true;
      events.push(state.touchdown?.skid ? 'skid-stopped'
        : state.touchdown?.landed ? 'landed-stopped' : 'ditched');
    }
    return events;
  }
  state.throttle = clamp(state.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const wasBoosting = state.boosting;
  // Afterburner (Shift): lights only with fuel in hand and cuts
  // itself the moment the tank drops under 25% — the last quarter
  // is your glide-home reserve, the burner cannot spend it.
  state.boosting = Boolean(controls.boost) && state.fuel >= AIRCRAFT.boostMinFuel && !state.grounded;
  state.boostBlend = lerp(state.boostBlend ?? 0, state.boosting ? 1 : 0, Math.min(1, dt * 3.5));
  // Lens punch: focal 0.92 -> 0.80 inside 0.25 s of lighting the
  // burner, easing back over 0.6 s after Shift is released.
  state.focalPunch = clamp((state.focalPunch ?? 0)
    + (state.boosting ? dt / 0.25 : -dt / 0.6), 0, 1);
  if (state.boosting && !wasBoosting) events.push('boost-start');
  // Variable-geometry wing, three detents: straight wing cruising
  // (slow or low throttle), 25 degrees when pushing the throttle,
  // full 45-degree sweep on the burner. Damped ~0.25 s, never snaps.
  const sweepTarget = state.boosting ? 1
    : state.throttle >= 0.75 ? 0.72
      : (state.speed < 70 || state.throttle < 0.5) ? 0 : 0.28;
  state.wingSweep = lerp(state.wingSweep ?? 0, sweepTarget, 1 - Math.exp(-dt / 0.25));
  // Spoilers rise when the pilot rolls against the bank or chops the
  // throttle at speed — drag on demand, visible on the upper wing.
  const spoilerTarget = (controls.roll * state.roll < -0.15
    || (state.throttle < 0.35 && state.speed > 65)) ? 1 : 0;
  state.spoiler = lerp(state.spoiler ?? 0, spoilerTarget, Math.min(1, dt * 6));

  // Roll banks the aircraft; bank is what turns it. Pitch trades speed for height.
  const targetRoll = controls.roll * AIRCRAFT.maxRoll;
  state.roll = lerp(state.roll, targetRoll, Math.min(1, dt * AIRCRAFT.rollRate));
  const targetPitch = controls.pitch * AIRCRAFT.maxPitch;
  state.pitch = lerp(state.pitch, targetPitch, Math.min(1, dt * 2.1));
  state.heading += Math.sin(state.roll) * AIRCRAFT.turnRate * dt * (0.55 + state.speed / 130);

  const enginePower = state.fuel > 0 ? state.throttle : 0;
  const thrustAccel = enginePower * 15.5 * (state.boosting ? AIRCRAFT.boostThrustMultiplier : 1);
  const dragAccel = 0.0016 * state.speed * state.speed + 1.1;
  const gravityAlongPath = Math.sin(state.pitch) * AIRCRAFT.gravityPull;
  const speedCeiling = state.boosting ? AIRCRAFT.boostMaxSpeed : AIRCRAFT.maxSpeed;
  state.speed = clamp(state.speed + (thrustAccel - dragAccel - gravityAlongPath) * dt, 8, speedCeiling);

  state.stalled = state.speed < AIRCRAFT.minSpeed;
  if (state.stalled) events.push('stall');

  const climbRate = Math.sin(state.pitch) * state.speed * (state.stalled ? 0.25 : 1);
  state.verticalSpeed = lerp(state.verticalSpeed, climbRate - (state.stalled ? 7 : 0), Math.min(1, dt * 2.4));

  // Coastal wind: crosswind drifts the ground track, gusts bump the
  // vertical speed, and shear on final is flagged for tower and HUD.
  const wind = sampleCoastalWind(state, time);
  state.wind = wind;
  const shear = windshearRisk(state, wind);
  if (shear === 'warning' && state.windshear !== 'warning') events.push('windshear');
  state.windshear = shear;
  const gustBump = Math.sin(time * 2.7 + state.x * 0.004) * wind.turbulence * 0.55;
  state.verticalSpeed += gustBump * dt;

  const forwardX = Math.sin(state.heading) * Math.cos(state.pitch);
  const forwardZ = -Math.cos(state.heading) * Math.cos(state.pitch);
  const driftMs = wind.crosswindKt * 0.514 * 0.62; // crab imperfectly, drift remains
  state.x += (forwardX * state.speed + Math.cos(state.heading) * driftMs) * dt;
  state.z += (forwardZ * state.speed + Math.sin(state.heading) * driftMs) * dt;
  state.y += state.verticalSpeed * dt;
  state.y = Math.min(state.y, 2400);

  // Fuel: cruise sips, full throttle drinks, boost gulps.
  const baseBurn = lerp(0.12, AIRCRAFT.fuelBurnFull, state.throttle * state.throttle);
  const burn = state.boosting ? baseBurn * AIRCRAFT.boostFuelMultiplier : baseBurn;
  state.fuel = Math.max(0, state.fuel - burn * dt);
  if (state.fuel === 0 && enginePower > 0) events.push('fuel-empty');

  // Terrain contact, judged in tiers — the old branch bounced the
  // aircraft back up (y = ground + 26, vertical speed reversed) for
  // as long as hull remained, so crashes pogo-sticked. Now:
  //   fatal   |sink| >= 18, speed >= 95, or attitude beyond limits
  //           -> destroyed outright, hull irrelevant, no rebound
  //   runway  too fast / misaligned / firm -> skid rollout, dust and
  //           hull damage, decelerating on the surface
  //   gentle  runway landing, or a slow flat belly arrival off-field
  //           -> rollout to a stop (ditched if off the runway)
  const ground = Math.max(0, terrainHeight(state.x, state.z));
  if (state.y <= ground + 4) {
    const onRunway = distanceToRunwayCentreline(state.x) < RUNWAY.width / 2 + 8
      && state.z > -RUNWAY.length / 2 - 60 && state.z < RUNWAY.length / 2 + 120;
    const aligned = Math.abs(Math.sin(state.heading)) < 0.24;
    const attitudeOk = Math.abs(state.roll) <= 0.65 && state.pitch >= -0.38 && state.pitch <= 0.45;
    const fatal = Math.abs(state.verticalSpeed) >= 18 || state.speed >= 95 || !attitudeOk;
    const impact = Math.abs(state.verticalSpeed) + Math.max(0, state.speed - 55) * 0.35;
    if (fatal) {
      state.hull = 0;
      state.crashed = true;
      state.grounded = true;
      state.boosting = false;
      state.y = ground + 4;
      state.verticalSpeed = 0;
      state.speed *= 0.25; // wreck slides a short way, never rebounds
      events.push('crashed');
    } else if (onRunway && aligned && state.verticalSpeed > -9 && state.speed < 78
      && Math.abs(state.roll) <= 0.35) {
      state.touchdown = {
        centrelineOffset: distanceToRunwayCentreline(state.x),
        z: state.z,
        verticalSpeed: state.verticalSpeed,
        speed: state.speed,
        inZone: state.z >= RUNWAY.touchdownZone.zMin && state.z <= RUNWAY.touchdownZone.zMax,
        landed: true,
      };
      state.y = ground + 4;
      state.grounded = true;
      state.groundRoll = true; // rollout decel, thrust cannot re-launch her
      state.boosting = false;
      events.push(state.verticalSpeed > -3.2 ? 'landed-gentle' : 'landed-hard');
    } else {
      // Hard arrival that the airframe survives: skid / belly rollout.
      const sinkAtContact = state.verticalSpeed;
      state.hull = Math.max(0, state.hull - impact * 2.6);
      state.y = ground + 4;
      state.verticalSpeed = 0;
      state.grounded = true;
      state.boosting = false;
      if (state.hull <= 0) {
        state.crashed = true;
        state.speed *= 0.25;
        events.push('crashed');
      } else {
        state.groundRoll = true;
        state.touchdown = {
          centrelineOffset: distanceToRunwayCentreline(state.x),
          z: state.z,
          verticalSpeed: sinkAtContact,
          speed: state.speed,
          inZone: onRunway && state.z >= RUNWAY.touchdownZone.zMin
            && state.z <= RUNWAY.touchdownZone.zMax,
          skid: onRunway,
        };
        events.push(onRunway ? 'runway-skid' : 'terrain-strike');
      }
    }
  }
  return events;
}
