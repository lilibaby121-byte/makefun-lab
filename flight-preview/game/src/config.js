// Aurora Skimmer tuning: Ember Coast world scale, flight-model limits,
// the ring course, boost trade-offs and the three-mission scoring rules.
export const WORLD = {
  seaLevel: 0,
  terrainStep: 62,          // metres between terrain grid vertices
  terrainRadius: 36,        // grid half-width in vertices around the aircraft
  viewDistance: 5600,       // metres of terrain drawn ahead
  islandLength: 15000,      // Ember Coast runs north from the home runway
  runway: { x: 0, z: 0, heading: 0, length: 1100, width: 64 },
};

export const AIRCRAFT = {
  startAltitude: 260,
  startSpeed: 62,           // m/s, shown on the HUD as knots
  minSpeed: 24,             // stall speed
  maxSpeed: 118,
  boostMaxSpeed: 141,       // afterburner ceiling, paid for in fuel
  maxPitch: 0.62,           // radians
  maxRoll: 1.05,
  turnRate: 0.55,           // rad/s at full roll
  pitchRate: 0.75,
  rollRate: 2.6,
  gravityPull: 9.8,
  fuelCapacity: 100,
  fuelBurnCruise: 0.55,     // units per second at cruise throttle
  fuelBurnFull: 1.9,        // full throttle trades range for speed
  boostThrustMultiplier: 1.55, // Shift afterburner: +55% thrust
  boostFuelMultiplier: 3.2,    // ...paid at 3.2x fuel burn
  boostMinFuel: 25,            // burner cuts out below 25% fuel, no exceptions
  hullCapacity: 100,
};

// Six sky-rings, out and back: four northbound up the coast, a turn at
// Cloudspine, then two southbound home. The last ring, Home Gate, hangs
// over the runway approach line, so the sprint ends already lined up for
// Mission 2's precision landing — ring, runway and HUD in one frame.
export const RING_COURSE = [
  { x: 0,    y: 300, z: -1400, radius: 95, label: 'Harbour Gate' },
  { x: -650, y: 380, z: -3000, radius: 90, label: 'Lighthouse Ring' },
  { x: 420,  y: 520, z: -4700, radius: 88, label: 'Ember Ridge Ring' },
  { x: -380, y: 640, z: -6500, radius: 92, label: 'Cloudspine Ring' },
  { x: -700, y: 430, z: -2600, radius: 88, label: 'Harbour Return Ring' },
  { x: 0,    y: 170, z: 850,   radius: 86, label: 'Home Gate' },
];

// Three missions, one sortie: a timed ring sprint where boost buys
// seconds with fuel, a low canyon cargo drop onto the offshore platform
// where altitude discipline pays, then a precision approach home.
export const MISSIONS = {
  ringSprint: {
    name: 'MISSION 1: RING SPRINT',
    short: '1 RINGS',
    parSeconds: 216,
    brief: 'Thread 6 rings out and back against the clock. Shift = boost: fast, thirsty.',
  },
  canyonCargo: {
    name: 'MISSION 2: CARGO DROP',
    short: '2 CARGO',
    brief: 'Thread 3 low canyon gates, then drop the pod (X) on the harbour platform.',
  },
  precisionApproach: {
    name: 'MISSION 3: LANDING',
    short: '3 LAND',
    brief: 'Ride the glidepath home. Centreline + soft touchdown pays.',
  },
};

// Mission 2 route: three low gates up the harbour canyon, then the
// offshore supply platform in the bay north of the city. The pod falls
// with real gravity and drag, so speed and height at release decide it.
export const CANYON_GATES = [
  { x: -2320, y: 205, z: -7980, radius: 105, label: 'Canyon Mouth' },
  { x: -2400, y: 168, z: -8880, radius: 98, label: 'Cliff Narrows' },
  { x: -2460, y: 188, z: -9680, radius: 98, label: 'Platform Gate' },
];
export const CARGO_PLATFORM = { x: -2500, y: 20, z: -10450, deckRadius: 105, label: 'Harbour Platform' };

export const SCORING = {
  perRing: 1000,
  cleanRingBonus: 250,      // threading a ring near its centre
  boostRingBonus: 300,      // threading a ring while boosting
  lowRingBonus: 200,        // threading a ring low over the terrain
  ringClipHullDamage: 4,    // grazing a ring edge scrapes the hull
  sprintParBonus: 1500,     // finishing the sprint inside par time
  canyonGateBonus: 450,     // each low gate threaded on the cargo run
  cargoBullseyeBonus: 1800, // pod on the platform centre circle
  cargoDeckBonus: 1100,     // pod anywhere on the deck
  cargoNearBonus: 350,      // pod splashing close alongside
  landingBonus: 2000,
  gentleLandingBonus: 750,
  centrelineBonus: 600,     // touchdown within 8 m of the centreline
  touchdownZoneBonus: 600,  // touchdown inside the marked zone
  fuelLeftPerUnit: 12,
  hullLeftPerUnit: 8,
  timePenaltyPerSecond: 4,
};

export const PALETTE = {
  skyTop: '#12325c', skyMid: '#3d7ea6', skyHorizon: '#f6c177',
  seaDeep: '#0f4a6b', seaShallow: '#2e8aa8', foam: '#dff6f2',
  sand: '#e8cf9a', grass: '#5d9c59', forest: '#2f6b46',
  rock: '#7a6a63', snow: '#f4f7fa', cityGlow: '#ffd98a',
  ringNext: '#ffd166', ringDone: '#7bf1a8', ringLater: '#9fd8ff',
  hudInk: '#eaf6ff', hudAccent: '#ffd166', hudDanger: '#ff6b6b',
};
