// Coastal weather system: a deterministic sea-breeze that veers with
// altitude, gusts over the harbour and ridge, and low-level windshear on
// final approach. The flight model flies through it, the HUD reports it,
// and the tower reads it out — one wind, three witnesses.

// Sample the wind at a point in the world. Returns the direction the wind
// blows FROM (degrees, aviation convention), its steady speed and gust in
// knots, the crosswind component against the aircraft heading, and a
// turbulence factor the flight model turns into bumps and drift.
export function sampleCoastalWind(state, time = 0) {
  const altitudeFactor = Math.min(1, Math.max(0, state.y) / 900);
  const harbourFetch = Math.exp(-(((state.x + 1400) ** 2) / 4200000 + ((state.z + 5200) ** 2) / 9000000));
  const ridgeLift = Math.exp(-(((state.x - 1500) ** 2) / 3600000)) * altitudeFactor;
  const fromDegrees = 238 + altitudeFactor * 34 + Math.sin(time * 0.021 + state.z * 0.00012) * 9;
  const steadyKt = 8 + altitudeFactor * 9 + harbourFetch * 5;
  const gustKt = steadyKt + 3 + harbourFetch * 6 + ridgeLift * 5
    + Math.max(0, Math.sin(time * 0.9 + state.x * 0.0016)) * 4;
  const headingDegrees = ((state.heading * 180) / Math.PI % 360 + 360) % 360;
  const relative = ((fromDegrees - headingDegrees + 540) % 360) - 180;
  const crosswindKt = Math.sin(relative * Math.PI / 180) * steadyKt;
  const headwindKt = Math.cos(relative * Math.PI / 180) * steadyKt;
  return {
    fromDegrees: Math.round(fromDegrees),
    steadyKt: Math.round(steadyKt),
    gustKt: Math.round(gustKt),
    crosswindKt,
    headwindKt,
    turbulence: 0.25 + harbourFetch * 0.55 + ridgeLift * 0.8,
  };
}

// Windshear risk on final: gust spread low over the approach corridor is
// what catches aircraft out, so the model warns and the tower calls it.
export function windshearRisk(state, wind) {
  const onFinal = state.z > 420 && state.z < 1900 && Math.abs(state.x) < 420;
  const gustSpread = wind.gustKt - wind.steadyKt;
  if (!onFinal || state.y > 190) return 'none';
  if (gustSpread >= 9) return 'warning';
  if (gustSpread >= 6) return 'caution';
  return 'none';
}

export function formatWindReadout(wind) {
  const side = wind.crosswindKt >= 0 ? 'R' : 'L';
  return `WIND ${String(wind.fromDegrees).padStart(3, '0')}° G${wind.gustKt}KT XW${Math.abs(wind.crosswindKt).toFixed(0)}${side}`;
}
