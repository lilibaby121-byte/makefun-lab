// L073-re2 parser: Go's regexp/syntax Parse with Perl flags (ClassNL | OneLine | PerlX | UnicodeGroups), as
// OPA's regexp.Compile runs it. The tree is {k: 'empty'|'char'|'assert'|'concat'|'alt'|'capture'|'repeat'};
// a char node carries a code-point predicate, an assert a kind ('beginText', 'beginLine', 'endText', 'endLine',
// 'wordB', 'noWordB'), a repeat {min, max (-1: unbounded), greedy, sub}. Every failure is an Error whose
// message is Go's: "error parsing regexp: <desc>: `<expr>`", the desc an ErrorCode and the expr the slice of
// the pattern Go's parser puts there (parse.go's &Error{...} sites, followed one by one).
import { DESC, checkUtf8, foldPred, isAlnum, literalPred, parseError, parseEscape, perlClass, posixClass, rangePred, runeAt, unicodeEscape } from './classes.js';
/**
 * Parses `pattern` to {tree, groupCount, names}: names[i] is capture group i+1's name, '' when unnamed.
 * Throws the Go parse Error.
 */
export function parsePattern(pattern) {
  const p = { s: pattern, i: 0, numCap: 0, names: [], depth: 0 };
  const tree = parseAlt(p, { i: false, m: false, s: false, U: false });
  if (p.i < p.s.length) throw parseError(DESC.unexpected, p.s);
  return { tree, groupCount: p.numCap, names: p.names };
}
function parseAlt(p, flags) {
  const branches = [parseSeq(p, flags)];
  while (p.s[p.i] === '|') {
    p.i += 1;
    branches.push(parseSeq(p, flags));
  }
  return branches.length === 1 ? branches[0] : { k: 'alt', subs: branches };
}
// One concatenation. `last` is the index of the atom a repetition would take (-1: none, as Go's stack top is a
// pseudo-operator); `lastRepeat` the pattern index where the previous repetition operator began (-1: the last
// thing read was no repetition), which is what makes a** a nested repetition and a(?i)* a fresh one.
function parseSeq(p, flags) {
  const nodes = [];
  const state = { last: -1, lastRepeat: -1 };
  while (p.i < p.s.length && p.s[p.i] !== '|' && p.s[p.i] !== ')') {
    readPiece(p, flags, nodes, state);
  }
  if (nodes.length === 0) return { k: 'empty' };
  return nodes.length === 1 ? nodes[0] : { k: 'concat', subs: nodes };
}
function pushAtom(nodes, state, node) {
  nodes.push(node);
  state.last = nodes.length - 1;
  state.lastRepeat = -1;
}
function readPiece(p, flags, nodes, state) {
  const ch = p.s[p.i];
  if (ch === '(') return readParen(p, flags, nodes, state);
  if (ch === '*' || ch === '+' || ch === '?') {
    return readRepeat(p, flags, nodes, state, ch === '*' ? [0, -1] : ch === '+' ? [1, -1] : [0, 1], 1);
  }
  if (ch === '{') {
    const spec = repeatSpec(p);
    if (spec !== null) return readRepeat(p, flags, nodes, state, spec, spec.width);
  }
  if (ch === '\\') return readEscapePiece(p, flags, nodes, state);
  p.i += 1;
  if (ch === '[') return pushAtom(nodes, state, { k: 'char', test: parseClass(p, flags) });
  if (ch === '.') return pushAtom(nodes, state, { k: 'char', test: flags.s ? () => true : (cp) => cp !== 0xa });
  if (ch === '^') return pushAtom(nodes, state, { k: 'assert', kind: flags.m ? 'beginLine' : 'beginText' });
  if (ch === '$') return pushAtom(nodes, state, { k: 'assert', kind: flags.m ? 'endLine' : 'endText' });
  const { cp, width } = runeAt(p, p.i - 1);
  p.i += width - 1;
  return pushAtom(nodes, state, { k: 'char', test: literalPred(cp, flags.i) });
}
// A repetition operator of width `width` at p.i with bounds [min, max]: Go's repeat(), lazy mark first, then
// the nested check, then the missing argument, then the counted-repeat product limit of 1000.
function readRepeat(p, flags, nodes, state, bounds, width) {
  const [min, max] = bounds;
  const before = p.i;
  p.i += width;
  let greedy = !flags.U;
  if (p.s[p.i] === '?') {
    p.i += 1;
    greedy = !greedy;
  }
  if (state.lastRepeat >= 0) throw parseError(DESC.repeatOp, p.s.slice(state.lastRepeat, p.i));
  if (state.last < 0) throw parseError(DESC.repeatArg, p.s.slice(before, p.i));
  const node = { k: 'repeat', min, max, greedy, sub: nodes[state.last] };
  if ((min >= 2 || max >= 2) && !repeatIsValid(node, 1000)) {
    throw parseError(DESC.repeatSize, p.s.slice(before, p.i));
  }
  nodes[state.last] = node;
  state.lastRepeat = before;
}
// Go's repeatIsValid: nested counted repetitions may not multiply past n copies of the innermost thing.
function repeatIsValid(node, n) {
  let budget = n;
  if (node.k === 'repeat') {
    const m = node.max < 0 ? node.min : node.max;
    if (m === 0) return true;
    if (m > budget) return false;
    if (m > 0) budget = Math.floor(budget / m);
  }
  return (node.subs ?? (node.sub ? [node.sub] : [])).every((sub) => repeatIsValid(sub, budget));
}
// The {min}, {min,} or {min,max} at p.i as [min, max] with its width, or null when the brace is a literal
// (Go's parseRepeat: no leading zeros, a huge count reads as -1 and fails the size check in the caller).
function repeatSpec(p) {
  const rest = p.s.slice(p.i);
  const m = /^\{(\d+)(,(\d*))?\}/.exec(rest);
  if (m === null) return null;
  const digits = [m[1], m[3]].filter((d) => d !== undefined && d !== '');
  if (digits.some((d) => d.length > 1 && d[0] === '0')) return null;
  const value = (d) => (d.length > 8 ? -1 : Number(d));
  const min = value(m[1]);
  const max = m[2] === undefined ? min : m[3] === '' ? -1 : value(m[3]);
  if (min < 0 || min > 1000 || max > 1000 || (max >= 0 && min > max)) {
    throw parseError(DESC.repeatSize, m[0]);
  }
  return Object.assign([min, max], { width: m[0].length });
}
function readParen(p, flags, nodes, state) {
  if (p.s[p.i + 1] === '?') {
    const group = perlGroup(p, flags);
    if (group === null) {
      state.lastRepeat = -1;
      return;
    }
    return pushAtom(nodes, state, groupNode(p, flags, group));
  }
  p.i += 1;
  p.numCap += 1;
  p.names.push('');
  return pushAtom(nodes, state, { k: 'capture', cap: p.numCap, sub: groupBody(p, flags) });
}
function groupNode(p, flags, group) {
  if (group.cap === 0) return groupBody(p, group.flags);
  return { k: 'capture', cap: group.cap, sub: groupBody(p, group.flags) };
}
// The body of a group whose '(' is consumed: an alternation under a copy of the flags, then the closing ')'.
function groupBody(p, flags) {
  p.depth += 1;
  if (p.depth > 1000) throw parseError(DESC.nesting, p.s);
  const tree = parseAlt(p, { ...flags });
  p.depth -= 1;
  if (p.s[p.i] !== ')') throw parseError(DESC.paren, p.s);
  p.i += 1;
  return tree;
}
// A (?...) prefix at p.i (Go's parsePerlFlags): {cap, flags} for a group (cap 0: non-capturing), or null for a
// bare flag setting, which rewrites `flags` in place for the rest of the enclosing group.
function perlGroup(p, flags) {
  const s = p.s.slice(p.i);
  const named = namedCapture(p, s, flags);
  if (named !== undefined) return named;
  let i = 2;
  let sign = 1;
  let sawFlag = false;
  const next = { ...flags };
  while (i < s.length) {
    const ch = s[i];
    i += 1;
    if ('imsU'.includes(ch)) {
      next[ch] = sign > 0;
      sawFlag = true;
    } else if (ch === '-' && sign > 0) {
      sign = -1;
      sawFlag = false;
    } else if ((ch === ':' || ch === ')') && (sign > 0 || sawFlag)) {
      p.i += i;
      if (ch === ')') {
        Object.assign(flags, next);
        return null;
      }
      return { cap: 0, flags: next };
    } else {
      break;
    }
  }
  throw parseError(DESC.perl, s.slice(0, i));
}
// The (?P<name> or (?<name> at the start of `s`: a group descriptor, or undefined when it is no named capture.
// Go commits only when the prefix is long enough: "(?P<" alone is an invalid Perl op, not a named capture.
function namedCapture(p, s, flags) {
  const withP = s.length > 4 && s[2] === 'P' && s[3] === '<';
  const bare = s.length > 3 && s[2] === '<';
  if (!withP && !bare) return undefined;
  const nameStart = withP ? 4 : 3;
  const end = s.indexOf('>');
  if (end < 0) {
    checkUtf8(p, s, 0);
    throw parseError(DESC.named, s);
  }
  const name = s.slice(nameStart, end);
  checkUtf8(p, name, p.i + nameStart);
  if (name === '' || ![...name].every((ch) => ch === '_' || isAlnum(ch))) {
    throw parseError(DESC.named, s.slice(0, end + 1));
  }
  p.i += end + 1;
  p.numCap += 1;
  p.names.push(name);
  return { cap: p.numCap, flags };
}
function readEscapePiece(p, flags, nodes, state) {
  const next = p.s[p.i + 1];
  const asserts = { A: 'beginText', b: 'wordB', B: 'noWordB', z: 'endText' };
  if (asserts[next] !== undefined) {
    p.i += 2;
    return pushAtom(nodes, state, { k: 'assert', kind: asserts[next] });
  }
  if (next === 'Q') return readQuoted(p, flags, nodes, state);
  const group = classEscape(p, flags);
  if (group !== null) return pushAtom(nodes, state, { k: 'char', test: group });
  const cp = parseEscape(p);
  return pushAtom(nodes, state, { k: 'char', test: literalPred(cp, flags.i) });
}
// \Q ... \E: every rune a literal; an unterminated quote runs to the end of the pattern.
function readQuoted(p, flags, nodes, state) {
  const start = p.i + 2;
  const end = p.s.indexOf('\\E', start);
  const stop = end < 0 ? p.s.length : end;
  let i = start;
  while (i < stop) {
    const { cp, width } = runeAt(p, i);
    pushAtom(nodes, state, { k: 'char', test: literalPred(cp, flags.i) });
    i += width;
  }
  state.lastRepeat = -1;
  p.i = end < 0 ? p.s.length : end + 2;
}
// A \d-style or \p{...} class escape at p.i as a predicate, or null when the escape is an ordinary one.
// Folding widens the class first and negation applies after, as Go's appendGroup does.
function classEscape(p, flags) {
  const next = p.s[p.i + 1];
  const perl = next === undefined ? null : perlClass(next);
  if (perl !== null) {
    p.i += 2;
    return signedPred(perl, flags);
  }
  if (next === 'p' || next === 'P') return signedPred(unicodeEscape(p), flags);
  return null;
}
function signedPred({ pred, sign }, flags) {
  const widened = flags.i ? foldPred(pred) : pred;
  return sign < 0 ? (cp) => !widened(cp) : widened;
}
// A character class whose '[' is consumed (Go's parseClass): items or-ed, a leading ^ negating the whole,
// ']' and '-' literal in first place, POSIX [:name:] and class escapes as items, ranges folded under (?i).
function parseClass(p, flags) {
  const whole = p.s.slice(p.i - 1);
  let sign = 1;
  if (p.s[p.i] === '^') {
    sign = -1;
    p.i += 1;
  }
  const items = [];
  let first = true;
  while (p.i >= p.s.length || p.s[p.i] !== ']' || first) {
    first = false;
    if (!classItem(p, flags, items)) classRange(p, flags, items, whole);
  }
  p.i += 1;
  const any = (cp) => items.some((test) => test(cp));
  return sign < 0 ? (cp) => !any(cp) : any;
}
// A POSIX, Unicode or Perl class item of a character class; false when the item is a character or range.
function classItem(p, flags, items) {
  if (p.s.startsWith('[:', p.i) && p.s.length - p.i > 2) {
    const close = p.s.indexOf(':]', p.i + 2);
    if (close >= 0) {
      const name = p.s.slice(p.i, close + 2);
      const group = posixClass(p.s.slice(p.i + 2, close));
      if (group === null) throw parseError(DESC.charRange, name);
      p.i = close + 2;
      items.push(signedPred(group, flags));
      return true;
    }
  }
  if (p.s[p.i] === '\\') {
    const group = classEscape(p, flags);
    if (group !== null) {
      items.push(group);
      return true;
    }
  }
  return false;
}
function classRange(p, flags, items, whole) {
  const start = p.i;
  const lo = classChar(p, whole);
  let hi = lo;
  if (p.s[p.i] === '-' && p.i + 1 < p.s.length && p.s[p.i + 1] !== ']') {
    p.i += 1;
    hi = classChar(p, whole);
    if (hi < lo) throw parseError(DESC.charRange, p.s.slice(start, p.i));
  }
  const range = rangePred([lo, hi]);
  items.push(flags.i ? foldPred(range) : range);
}
function classChar(p, whole) {
  if (p.i >= p.s.length) throw parseError(DESC.bracket, whole);
  if (p.s[p.i] === '\\') return parseEscape(p);
  const { cp, width } = runeAt(p, p.i);
  p.i += width;
  return cp;
}
