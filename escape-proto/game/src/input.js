// Input: flashlight-gated hit testing — only lit objects can be used.
export const LIGHT_R = 300;
export function litBy(s, o) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  return Math.hypot(cx - s.mouse.x, cy - s.mouse.y) < LIGHT_R;
}
export function objectAt(s, objects, x, y) {
  return [...objects].reverse().find(o => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) || null;
}
export function hoverObject(s, objects) {
  const o = objectAt(s, objects, s.mouse.x, s.mouse.y);
  return o && litBy(s, o) ? o : null;
}
