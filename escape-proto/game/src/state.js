// Game state: rooms, inventory, clues, countdown, steps and ending.
export function createState(minutes = 12) {
  return {
    room: 'reading', started: Date.now(), limitMs: minutes * 60000, minutes,
    steps: 0, clues: new Set(), inventory: [], flags: {}, message: '停电了。手电扫过物体，出现提示后再点击。',
    messageAt: Date.now(), keypad: null, ended: null, mouse: { x: 640, y: 360 }, hover: null,
    totalClues: 7,
  };
}
export function say(s, text) { s.message = text; s.messageAt = Date.now(); }
const CORE = new Set(['clock', 'frag19', 'frag63', 'crate', 'deskNote', 'breaker', 'display']);
export function clue(s, id, text) {
  if (CORE.has(id) && !s.clues.has(id)) { s.clues.add(id); say(s, `线索 ${s.clues.size}/${s.totalClues}：${text}`); }
  else say(s, text);
}
export function elapsed(s) { return Math.max(0, Date.now() - s.started); }
export function remaining(s) { return s.limitMs - elapsed(s); }
export function fmt(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
