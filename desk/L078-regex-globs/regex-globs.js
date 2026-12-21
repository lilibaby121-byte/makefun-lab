// L078-regex-globs: regex.globs_match. Its row is in DESIGN.md "Leaves". OPA's
// builtinGlobsMatch checks two string operands and calls gintersect.NonEmpty
// (github.com/yashtewari/glob-intersection v0.2.0): each side is tokenized over
// a small glob subset -- literal runes, '.' for any rune, '[...]' sets with
// ranges, a '+' or '*' flag on a token, '\' escaping the next rune; every
// other rune (including '^', '$', '?', '(', '|', '{') is a literal -- then
// simplified, trimmed of matching unflagged prefixes/suffixes, and walked for
// a common string. That library's algorithm, quirks included, is ported here;
// L073's exec contract cannot decide intersection, so nothing is imported
// from it.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const NAME = 'regex.globs_match';
const FLAG_NONE = 0;
const FLAG_PLUS = 1;
const FLAG_STAR = 2;
const END = Symbol('end of input');

// A token is {type, flag} plus cp for a character or ranges (sorted, merged
// [lo, hi] code-point intervals) for a set; a dot carries neither.
const character = (cp) => ({ type: 'char', flag: FLAG_NONE, cp });
const dot = () => ({ type: 'dot', flag: FLAG_NONE });
const setToken = (ranges) => ({ type: 'set', flag: FLAG_NONE, ranges: mergeRanges(ranges) });

function mergeRanges(ranges) {
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [lo, hi] of sorted) {
    const last = out[out.length - 1];
    if (last !== undefined && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

// Go's []rune(input): code points, a lone surrogate read as U+FFFD.
const runesOf = (text) => [...text].map((ch) => {
  const cp = ch.codePointAt(0);
  return cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp;
});

// gintersect's invalidInputMessageErrorf wrapping ErrInvalidInput.
function invalid(runes, pos, message) {
  const input = runes.map((cp) => String.fromCodePoint(cp)).join('');
  return new Error(`input:${input}, pos:${pos}, ${message}: the input provided is invalid`);
}

// nextRune: the rune at index, '\' escaping the one after it. Throws END past
// the end, and the trailing-backslash error when '\' is last.
function nextRune(runes, index) {
  if (index >= runes.length) throw END;
  if (runes[index] !== 0x5c) return { next: index + 1, cp: runes[index], escaped: false };
  if (index === runes.length - 1) {
    throw invalid(runes, index, 'input ends with a \\ (escape) character');
  }
  return { next: index + 2, cp: runes[index + 1], escaped: true };
}

// nextFlag: a '+'/'*' flag at index if one stands there unescaped, else none
// and the index unmoved. A trailing '\' still errors, as in gintersect.
function nextFlag(runes, index) {
  const r = nextRune(runes, index);
  if (!r.escaped && (r.cp === 0x2b || r.cp === 0x2a)) {
    return { next: r.next, flag: r.cp === 0x2b ? FLAG_PLUS : FLAG_STAR };
  }
  return { next: index, flag: FLAG_NONE };
}

// nextTokenSet: the '[...]' set starting after the '[' at index - 1. '-'
// between two runes is a range (the end may be escaped), every other rune,
// escaped or not, is a member; ']' closes, even at once (the empty set).
function nextTokenSet(runes, index) {
  const ranges = [];
  let prev = 0;
  let prevExists = false;
  let at = index;
  for (;;) {
    let r;
    try {
      r = nextRune(runes, at);
    } catch (err) {
      if (err !== END) throw err;
      throw invalid(runes, at, 'found [ without matching ]');
    }
    at = r.next;
    if (!r.escaped && r.cp === 0x5d) return { next: at, token: setToken(ranges) };
    if (!r.escaped && r.cp === 0x2d) {
      if (!prevExists) {
        throw invalid(runes, at, "range character '-' must be preceded by a Unicode character");
      }
      if (at >= runes.length - 1) {
        throw invalid(runes, at, "range character '-' must be followed by a Unicode character");
      }
      const end = nextRune(runes, at);
      at = end.next;
      if (!end.escaped && (end.cp === 0x5d || end.cp === 0x2d)) {
        throw invalid(runes, at, "range character '-' cannot be followed by a special symbol");
      }
      if (end.cp < prev) {
        const msg = `range is out of order: '${String.fromCodePoint(end.cp)}' comes before ` +
          `'${String.fromCodePoint(prev)}' in Unicode`;
        throw invalid(runes, at, msg);
      }
      ranges.push([prev, end.cp]);
      prevExists = false;
    } else {
      ranges.push([r.cp, r.cp]);
      prev = r.cp;
      prevExists = true;
    }
  }
}

// nextToken: one token and its flag, starting at index.
function nextToken(runes, index) {
  const r = nextRune(runes, index);
  let at = r.next;
  let token;
  if (!r.escaped && r.cp === 0x2e) token = dot();
  else if (!r.escaped && r.cp === 0x5d) {
    throw invalid(runes, at, "set-close ']' with no preceding '['");
  } else if (!r.escaped && r.cp === 0x5b) {
    ({ next: at, token } = nextTokenSet(runes, at));
  } else if (!r.escaped && (r.cp === 0x2b || r.cp === 0x2a)) {
    throw invalid(runes, at, `flag '${String.fromCodePoint(r.cp)}' must be preceded by a non-flag`);
  } else token = character(r.cp);
  try {
    const f = nextFlag(runes, at);
    at = f.next;
    token.flag = f.flag;
  } catch (err) {
    if (err !== END) throw err;
  }
  return { next: at, token };
}

function tokenize(text) {
  const runes = runesOf(text);
  const tokens = [];
  let at = 0;
  for (;;) {
    try {
      const t = nextToken(runes, at);
      at = t.next;
      tokens.push(t.token);
    } catch (err) {
      if (err === END) return tokens;
      throw err;
    }
  }
}

const equalToken = (a, b) => a.type === b.type &&
  (a.type !== 'char' || a.cp === b.cp) &&
  (a.type !== 'set' || (a.ranges.length === b.ranges.length &&
    a.ranges.every((r, i) => r[0] === b.ranges[i][0] && r[1] === b.ranges[i][1])));

// Simplify: adjacent equal flagged tokens collapse, '+' taking precedence.
function simplify(tokens) {
  if (tokens.length === 0) return tokens;
  const simple = [tokens[0]];
  let latest = tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.flag !== FLAG_NONE && latest.flag !== FLAG_NONE && equalToken(t, latest)) {
      latest.flag = t.flag === FLAG_PLUS || latest.flag === FLAG_PLUS ? FLAG_PLUS : FLAG_STAR;
    } else {
      latest = t;
      simple.push(t);
    }
  }
  return simple;
}

const inSet = (ranges, cp) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi);
const setsOverlap = (a, b) => a.some(([lo, hi]) => b.some(([lo2, hi2]) => lo <= hi2 && lo2 <= hi));

// Match: single-token matching, flags ignored. A dot matches every token,
// the empty set included, as gintersect's matchDotSet answers true outright.
function matchToken(a, b) {
  if (a.type === 'dot' || b.type === 'dot') return true;
  if (a.type === 'char' && b.type === 'char') return a.cp === b.cp;
  if (a.type === 'char') return inSet(b.ranges, a.cp);
  if (b.type === 'char') return inSet(a.ranges, b.cp);
  return setsOverlap(a.ranges, b.ranges);
}

// trimGlobs: matching unflagged prefixes/suffixes come off (one token of
// each left standing), or null when a prefix/suffix pair does not match.
function trimGlobs(g1, g2) {
  let l = 0;
  while (l < g1.length && l < g2.length && g1[l].flag === FLAG_NONE && g2[l].flag === FLAG_NONE) {
    if (!matchToken(g1[l], g2[l])) return null;
    l++;
  }
  if (l > 0) l--;
  let r1 = g1.length - 1;
  let r2 = g2.length - 1;
  while (r1 >= 0 && r1 >= l && r2 >= 0 && r2 >= l &&
      g1[r1].flag === FLAG_NONE && g2[r2].flag === FLAG_NONE) {
    if (!matchToken(g1[r1], g2[r2])) return null;
    r1--;
    r2--;
  }
  if (r1 < g1.length - 1) {
    r1++;
    r2++;
  }
  return [g1.slice(l, r1 + 1), g2.slice(l, r2 + 1)];
}

// The intersection walk of non_empty.go over the trimmed globs, memoized on
// index pairs (every recursive step advances at least one side, so no cycle).
function intersect(g1, g2) {
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  };
  // normal(i, j): both sides from i/j, unflagged pairs matched off together.
  const normal = (i, j) => once(`n${i},${j}`, () => {
    let a = i;
    let b = j;
    while (a < g1.length && b < g2.length) {
      if (g1[a].flag !== FLAG_NONE || g2[b].flag !== FLAG_NONE) return special(a, b);
      if (!matchToken(g1[a], g2[b])) return false;
      a++;
      b++;
    }
    return a === g1.length && b === g2.length;
  });
  const special = (i, j) => {
    if (g1[i].flag === FLAG_PLUS) return plus(true, i, j);
    if (g1[i].flag === FLAG_STAR) return star(true, i, j);
    if (g2[j].flag === FLAG_PLUS) return plus(false, j, i);
    return star(false, j, i);
  };
  // plus(onFirst, p, o): the plussed token at p of its side against the
  // other side from o; it must eat other's first token, then either keep
  // eating as a star or be eaten whole by a flagged other token.
  const plus = (onFirst, p, o) => once(`p${onFirst},${p},${o}`, () => {
    const plussed = onFirst ? g1 : g2;
    const other = onFirst ? g2 : g1;
    if (!matchToken(plussed[p], other[o])) return false;
    if (star(onFirst, p, o + 1)) return true;
    if (other[o].flag === FLAG_NONE) return false;
    return onFirst ? normal(p + 1, o) : normal(o, p + 1);
  });
  // star(onFirst, s, o): the starred token at s gobbles other tokens while
  // they match it, trying the rest of its side whenever one matches the
  // token after the star.
  const star = (onFirst, s, o) => once(`s${onFirst},${s},${o}`, () => {
    const starred = onFirst ? g1 : g2;
    const other = onFirst ? g2 : g1;
    const next = s + 1 < starred.length ? starred[s + 1] : null;
    for (let k = o; k < other.length; k++) {
      const t = other[k];
      if (next !== null && matchToken(t, next)) {
        if (onFirst ? normal(s + 1, k) : normal(k, s + 1)) return true;
        if (!matchToken(t, starred[s])) return false;
      } else if (!matchToken(t, starred[s])) return false;
    }
    return next === null;
  });
  return normal(0, 0);
}

// NonEmpty: parse both sides (the first side's error wins), trim, intersect.
function nonEmpty(lhs, rhs) {
  const g1 = simplify(tokenize(lhs));
  const g2 = simplify(tokenize(rhs));
  const trimmed = trimGlobs(g1, g2);
  return trimmed !== null && intersect(trimmed[0], trimmed[1]);
}

defineBuiltin(NAME, {
  fn: ([glob1, glob2]) => {
    const s1 = operandOf(NAME, 1, glob1, 'string');
    const s2 = operandOf(NAME, 2, glob2, 'string');
    try {
      return nonEmpty(s1, s2);
    } catch (err) {
      throw builtinError(NAME, err.message);
    }
  },
});
