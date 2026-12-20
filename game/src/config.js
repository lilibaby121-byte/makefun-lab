// Aurora Skimmer tuning: world scale, flight model limits and mission layout.
export const WORLD = {
  seaLevel: 0,
  terrainStep: 90,          // metres between terrain grid vertices
  terrainRadius: 26,        // grid half-width in vertices around the aircraft
  viewDistance: 5200,       // metres of terrain drawn ahead
  islandLength: 15000,      // Ember Coast runs north from the home runway
  runway: { x: 0, z: 0, heading: 0, length: 900, width: 46 },
};

export const AIRCRAFT = {
  startAltitude: 260,
  startSpeed: 62,           // m/s, shown on the HUD as knots
  minSpeed: 24,             // stall speed
  maxSpeed: 118,
  maxPitch: 0.62,           // radians
  maxRoll: 1.05,
  turnRate: 0.55,           // rad/s at full roll
  pitchRate: 0.75,
  rollRate: 2.6,
  gravityPull: 9.8,
  fuelCapacity: 100,
  fuelBurnCruise: 0.55,     // units per second at cruise throttle
  fuelBurnFull: 1.9,        // full throttle trades range for speed
  hullCapacity: 100,
};

// Six sky-rings thread the coast, then the mission ends with a runway landing.
export const RING_COURSE = [
  { x: 0,    y: 300, z: -1400,  radius: 95,  label: 'Harbour Gate' },
  { x: -650, y: 380, z: -3000,  radius: 90,  label: 'Lighthouse Ring' },
  { x: 420,  y: 520, z: -4700,  radius: 88,  label: 'Ember Ridge Ring' },
  { x: -380, y: 640, z: -6500,  radius: 92,  label: 'Cloudspine Ring' },
  { x: 700,  y: 460, z: -8300,  radius: 86,  label: 'City Lights Ring' },
  { x: 0,    y: 340, z: -10100, radius: 96,  label: 'Aurora Crown' },
];

export const SCORING = {
  perRing: 1000,
  cleanRingBonus: 250,      // threading a ring near its centre
  landingBonus: 2000,
  gentleLandingBonus: 750,
  fuelLeftPerUnit: 12,
  hullLeftPerUnit: 8,
  timePenaltyPerSecond: 4,
};

export const PALETTE = {
  skyTop: '#16365e', skyMid: '#3d7ea6', skyHorizon: '#f6c177',
  seaDeep: '#14506e', seaShallow: '#2e8aa8', foam: '#dff6f2',
  sand: '#e8cf9a', grass: '#5d9c59', forest: '#2f6b46',
  rock: '#7a6a63', snow: '#f4f7fa', cityGlow: '#ffd98a',
  ringNext: '#ffd166', ringDone: '#7bf1a8', ringLater: '#9fd8ff',
  hudInk: '#eaf6ff', hudAccent: '#ffd166', hudDanger: '#ff6b6b',
};
