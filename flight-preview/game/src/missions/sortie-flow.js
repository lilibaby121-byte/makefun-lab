// Three-mission sortie structure. Mission 1, Ring Sprint: six rings
// against a par clock, boost buying seconds with fuel. Mission 2, Canyon
// Cargo Drop: three low gates then a ballistic pod drop on the offshore
// platform (cargo.js). Mission 3, Precision Approach: ride the glidepath
// to a centreline touchdown. All three states show on the HUD card.
import { MISSIONS, SCORING } from '../config.js';

// The three stakes of one sortie: different goals, different failure
// costs, one shared fuel tank and one shared hull between them.
export const MISSION_STAKES = [
  { head: '1 · RING SPRINT', goal: '6 RINGS · BEAT PAR', risk: 'RISK: BOOST BURNS FUEL', colour: '#ffd166' },
  { head: '2 · CARGO DROP', goal: 'POD ON THE DZ', risk: 'RISK: LOW GATES BEND HULL', colour: '#7bf1a8' },
  { head: '3 · NIGHT LANDING', goal: 'CENTRELINE · SOFT', risk: 'RISK: HARD = BREAK-UP', colour: '#7cc7ff' },
];

// The mid-sortie decision: low fuel over the canyon, DZ still ahead.
// Push on for the drop bonus, or turn home and keep the hull.
export function fuelDecisionPrompt(mission, state, cargoPhase) {
  if (mission.stage !== 'canyon' || cargoPhase !== 'carried' || state.fuel >= 24) return null;
  return {
    question: `FUEL ${Math.round(state.fuel)}% · DROP OR RTB?`,
    pushOn: 'PUSH: DROP = +1800',
    turnHome: 'RTB: SAVE THE HULL',
  };
}

export function createMissionState() {
  return {
    stage: 'sprint',            // sprint -> canyon -> approach -> done
    sprintSeconds: 0,
    sprintParBonus: 0,
    boostSeconds: 0,
    canyonGatesPassed: 0,
    cargoNote: '',
    landingGrade: '',
  };
}

export function missionName(mission) {
  if (mission.stage === 'sprint') return MISSIONS.ringSprint.name;
  if (mission.stage === 'canyon') return MISSIONS.canyonCargo.name;
  return MISSIONS.precisionApproach.name;
}

// One-line tracker for the HUD card: 1 RINGS ✓ · 2 CARGO ▶ · 3 LAND ○
export function missionTrackerText(mission) {
  const order = ['sprint', 'canyon', 'approach'];
  const labels = [MISSIONS.ringSprint.short, MISSIONS.canyonCargo.short, MISSIONS.precisionApproach.short];
  const current = mission.stage === 'done' ? 3 : order.indexOf(mission.stage);
  return labels.map((label, i) => `${label} ${i < current ? '✓' : i === current ? '▶' : '○'}`).join('  ·  ');
}

export function missionObjective(mission, game) {
  if (mission.stage === 'sprint') {
    const ring = game.rings[game.nextRingIndex];
    return ring ? `RING ${ring.index + 1}/6 · ${ring.label.toUpperCase()}` : 'SPRINT CLEAR';
  }
  if (mission.stage === 'canyon') {
    const gate = game.canyonGates?.[game.nextCanyonGateIndex];
    if (game.cargo?.phase === 'falling') return 'POD AWAY → DZ BELOW';
    return gate ? `GATE ${gate.index + 1}/3 · THEN DROP (X)` : 'DZ AHEAD — DROP (X)';
  }
  return 'LAND CENTRELINE · SOFT';
}

export function sprintClockText(mission) {
  const par = MISSIONS.ringSprint.parSeconds;
  const left = par - mission.sprintSeconds;
  const sign = left < 0 ? '+' : '';
  const abs = Math.abs(left);
  return `${sign}${Math.floor(abs / 60)}:${String(Math.floor(abs % 60)).padStart(2, '0')} ${left < 0 ? 'OVER PAR' : 'LEFT'}`;
}

// Sprint finished: par bonus if the clock was beaten, then the canyon
// cargo run north up the harbour.
export function finishRingSprint(mission) {
  mission.stage = 'canyon';
  if (mission.sprintSeconds <= MISSIONS.ringSprint.parSeconds) {
    mission.sprintParBonus = SCORING.sprintParBonus;
  }
  return mission.sprintParBonus;
}
