// Chase camera: sits behind and above the Skimmer looking along its nose,
// with close, cockpit and low hero framings. The hero framing rides low
// and a touch to starboard so the airframe sits lower-centre with the
// target ring and runway stacked on its nose line. One projection
// function serves terrain, rings, runway and particles alike.

const FRAMINGS = {
  chase:   { distance: 50, lift: 9,  focal: 1.0,  centreY: 0.50, lateral: 0 },
  close:   { distance: 34, lift: 7,  focal: 1.02, centreY: 0.50, lateral: 0 },
  cockpit: { distance: 16, lift: 5,  focal: 1.05, centreY: 0.52, lateral: 0 },
  hero:    { distance: 62, lift: 5,  focal: 1.22, centreY: 0.47, lateral: 15 },
};

export function createChaseCamera(width, height, state, framing = 'chase') {
  const view = FRAMINGS[framing] ?? FRAMINGS.chase;
  const pitch = state.pitch * 0.55;
  const forward = {
    x: Math.sin(state.heading) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(state.heading) * Math.cos(pitch),
  };
  const right0 = { x: Math.cos(state.heading), y: 0, z: Math.sin(state.heading) };
  const up0 = {
    x: right0.y * forward.z - right0.z * forward.y,
    y: right0.z * forward.x - right0.x * forward.z,
    z: right0.x * forward.y - right0.y * forward.x,
  };
  // Roll the whole camera basis about the forward axis at 55% of the
  // bank: the horizon, terrain and clouds tilt against the turn while
  // the airframe keeps the remaining relative bank. Right is no
  // longer pinned horizontal, so the world stops looking pasted on.
  const rollAngle = (state.roll ?? 0) * 0.55;
  const cosR = Math.cos(rollAngle), sinR = Math.sin(rollAngle);
  const right = {
    x: right0.x * cosR - up0.x * sinR,
    y: right0.y * cosR - up0.y * sinR,
    z: right0.z * cosR - up0.z * sinR,
  };
  const up = {
    x: right0.x * sinR + up0.x * cosR,
    y: right0.y * sinR + up0.y * cosR,
    z: right0.z * sinR + up0.z * cosR,
  };
  // Afterburner lens punch: focal factor 0.92 -> 0.80 (normalised so
  // cruise framing is unchanged) and the camera pulls back 6% as the
  // burner lights. Hero framing is a composed shot and stays put.
  const boostBlend = Math.max(0, Math.min(1, state.boostBlend ?? (state.boosting ? 1 : 0)));
  const punch = framing === 'hero' ? 0
    : Math.max(0, Math.min(1, state.focalPunch ?? 0));
  const distance = view.distance * (1 + 0.06 * punch);
  const pos = {
    x: state.x - forward.x * distance + right0.x * view.lateral,
    y: state.y + view.lift - forward.y * distance,
    z: state.z - forward.z * distance + right0.z * view.lateral,
  };
  const focal = height * view.focal * ((0.92 - 0.12 * punch) / 0.92);
  const centreY = height * view.centreY;
  return {
    pos, forward, right, up, focal, framing, rollAngle, boostBlend, punch,
    project(point) {
      const dx = point.x - pos.x, dy = point.y - pos.y, dz = point.z - pos.z;
      const zc = dx * forward.x + dy * forward.y + dz * forward.z;
      if (zc < 6) return null;
      const xc = dx * right.x + dy * right.y + dz * right.z;
      const yc = dx * up.x + dy * up.y + dz * up.z;
      return {
        x: width / 2 + (xc / zc) * focal,
        y: centreY - (yc / zc) * focal,
        depth: zc,
        scale: focal / zc,
      };
    },
  };
}
