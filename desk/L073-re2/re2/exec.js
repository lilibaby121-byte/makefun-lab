// L073-re2 Pike VM: leftmost-first matching of a compiled program over a text, in linear time. Threads are
// kept in priority order; at each text position the epsilon closure (split/jmp/save/assert) is expanded in
// that order, a visited set per position killing empty loops. A match cuts every lower-priority thread, and
// the higher ones run on for a better (greedier, or lazier-but-longer) match, which is Perl's semantics and
// Go's. The search injects a fresh start thread at each position, below the threads already running, until a
// match is found: the leftmost match wins, and among those the first in priority order.
//
// Positions are JavaScript string indices. The text is walked by code point; a lone surrogate reads as
// U+FFFD, as Go reads an invalid UTF-8 byte. Assertions see the whole text, never the `from` offset: ^ is
// the start of the text (or of a line under (?m)) wherever the search began.

import { isWordRune } from './classes.js';

/**
 * The leftmost-first match of `prog` in `text` at or after string index `from`, or null. The result is
 * {start, end, caps}: caps[2i] and caps[2i+1] are capture group i's start and end indices, -1 when the
 * group took no part (group 0 is the whole match).
 */
export function execProgram(prog, text, from, groupCount) {
  const points = codePoints(text);
  let pos = points.findIndex((pt) => pt.index >= from);
  if (pos < 0) pos = points.length;
  if (from > text.length) return null;
  let clist = { threads: [], seen: new Set() };
  let matched = null;
  for (; pos <= points.length; pos++) {
    const index = pos < points.length ? points[pos].index : text.length;
    if (matched === null) {
      const caps = new Array((groupCount + 1) * 2).fill(-1);
      caps[0] = index;
      addThread(prog, clist, 0, caps, points, pos, text.length);
    }
    const nlist = { threads: [], seen: new Set() };
    for (const thread of clist.threads) {
      const inst = prog[thread.pc];
      if (inst.op === 'match') {
        matched = thread.caps.slice();
        matched[1] = index;
        break;
      }
      if (pos < points.length && inst.test(points[pos].cp)) {
        addThread(prog, nlist, thread.pc + 1, thread.caps, points, pos + 1, text.length);
      }
    }
    clist = nlist;
    if (clist.threads.length === 0 && matched !== null) break;
  }
  if (matched === null) return null;
  return { start: matched[0], end: matched[1], caps: matched };
}

function codePoints(text) {
  const points = [];
  for (let i = 0; i < text.length; i++) {
    const cp = text.codePointAt(i);
    if (cp > 0xffff) {
      points.push({ cp, index: i });
      i += 1;
    } else {
      points.push({ cp: cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp, index: i });
    }
  }
  return points;
}

// The epsilon closure of pc into `list` at text position `pos`, in priority order (an explicit stack, the
// lower-priority arm pushed first). A pc already in the list's visited set is not added again: the first,
// highest-priority arrival at an instruction at this position is the one that counts.
function addThread(prog, list, pc, caps, points, pos, textLength) {
  const stack = [{ pc, caps }];
  while (stack.length > 0) {
    const { pc: at, caps: held } = stack.pop();
    if (list.seen.has(at)) continue;
    list.seen.add(at);
    const inst = prog[at];
    if (inst.op === 'split') {
      stack.push({ pc: inst.y, caps: held });
      stack.push({ pc: inst.x, caps: held });
    } else if (inst.op === 'jmp') {
      stack.push({ pc: inst.x, caps: held });
    } else if (inst.op === 'save') {
      const next = held.slice();
      next[inst.slot] = pos < points.length ? points[pos].index : textLength;
      stack.push({ pc: at + 1, caps: next });
    } else if (inst.op === 'assert') {
      if (assertHolds(inst.kind, points, pos)) stack.push({ pc: at + 1, caps: held });
    } else {
      list.threads.push({ pc: at, caps: held });
    }
  }
}

function assertHolds(kind, points, pos) {
  const before = pos > 0 ? points[pos - 1].cp : -1;
  const after = pos < points.length ? points[pos].cp : -1;
  switch (kind) {
    case 'beginText':
      return pos === 0;
    case 'beginLine':
      return pos === 0 || before === 0xa;
    case 'endText':
      return pos === points.length;
    case 'endLine':
      return pos === points.length || after === 0xa;
    case 'wordB':
      return isWordRune(before) !== isWordRune(after);
    default:
      return isWordRune(before) === isWordRune(after);
  }
}
