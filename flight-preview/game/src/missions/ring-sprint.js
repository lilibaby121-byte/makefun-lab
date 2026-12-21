// Sky-ring course: the six glowing gates of the Ring Sprint mission and
// the geometry that judges a thread, a clean centre hit or a hull scrape.
import { RING_COURSE, SCORING } from '../config.js';

export function makeRingCourse() {
  return RING_COURSE.map((ring, index) => ({
    ...ring,
    index,
    passed: false,
    spin: index * 0.7,
  }));
}

// Did the aircraft thread the ring this step? Rings face the course
// direction, so crossing the ring plane within its radius counts; centre
// hits score more, edge grazes scrape the hull.
export function checkRingThread(state, previous, ring) {
  const crossed = (previous.z - ring.z) * (state.z - ring.z) <= 0 && previous.z !== state.z;
  if (!crossed) return null;
  const t = (ring.z - previous.z) / (state.z - previous.z);
  const hitX = previous.x + (state.x - previous.x) * t;
  const hitY = previous.y + (state.y - previous.y) * t;
  const offset = Math.hypot(hitX - ring.x, hitY - ring.y);
  if (offset > ring.radius) return null;
  return {
    offset,
    clean: offset < ring.radius * 0.38,
    clipped: offset > ring.radius * 0.82,
    clipDamage: offset > ring.radius * 0.82 ? SCORING.ringClipHullDamage : 0,
  };
}
