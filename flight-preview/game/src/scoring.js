// Scoring rules for the three missions: ring-thread bonuses (clean,
// boost, low), cargo-delivery points by distance from the DZ centre,
// and the precision-landing grade (Feather / Precision / Fine / Safe).
import { SCORING } from './config.js';
import { heightAboveGround } from './flight-model.js';

// Score one threaded ring: base, centre-clean, boost and low-altitude
// bonuses stack; a clipped edge scrapes hull instead of paying clean.
export function scoreRingThread(mission, state, ring, thread) {
  let points = SCORING.perRing;
  const notes = [];
  if (thread.clean) { points += SCORING.cleanRingBonus; notes.push('clean'); }
  if (state.boosting) { points += SCORING.boostRingBonus; notes.push('boost'); }
  if (heightAboveGround(state) < 210) { points += SCORING.lowRingBonus; notes.push('low'); }
  if (thread.clipDamage) {
    state.hull = Math.max(0, state.hull - thread.clipDamage);
    notes.push(`clipped −${thread.clipDamage} hull`);
  }
  return { points, notes };
}


export function scoreCargoDelivery(cargo) {
  const distance = cargo.landingDistance ?? 999;
  if (cargo.phase === 'delivered' && distance <= 34) {
    return { points: SCORING.cargoBullseyeBonus, note: 'bullseye on the platform' };
  }
  if (cargo.phase === 'delivered') {
    return { points: SCORING.cargoDeckBonus, note: `on deck, ${Math.round(distance)} m from centre` };
  }
  if (distance <= CARGO_PLATFORM.deckRadius + 130) {
    return { points: SCORING.cargoNearBonus, note: 'close splash alongside' };
  }
  return { points: 0, note: 'pod lost to the bay' };
}

// Grade the touchdown for Mission 3: gentle, centreline and zone bonuses,
// with a named grade the end screen and banner can quote.
export function scorePrecisionLanding(mission, state, gentle) {
  const td = state.touchdown ?? { centrelineOffset: 99, inZone: false, verticalSpeed: -9 };
  let points = SCORING.landingBonus;
  const notes = [];
  // Feather grade: sink rate at touchdown no worse than 120 ft/min.
  const feather = td.verticalSpeed >= -0.61;
  if (gentle) { points += SCORING.gentleLandingBonus; notes.push(feather ? 'feather ≤120 ft/min' : 'soft'); }
  if (td.centrelineOffset <= 8) { points += SCORING.centrelineBonus; notes.push('on the centreline'); }
  if (td.inZone) { points += SCORING.touchdownZoneBonus; notes.push('in the zone'); }
  mission.landingGrade = feather && notes.length >= 3 ? 'Feather landing'
    : notes.length >= 3 ? 'Precision landing'
    : notes.length === 2 ? 'Fine landing'
    : notes.length === 1 ? 'Safe landing' : 'Firm arrival';
  mission.stage = 'done';
  return { points, notes, grade: mission.landingGrade };
}
