// L094-duration: time.parse_duration_ns. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/time.go parseExtendedDuration): a string with no d, w or y anywhere is Go's
// time.ParseDuration as it stands. A string containing one of those letters must match the PEG in
// v1/topdown/durationparser/duration.peg -- an optional sign, then segments of [0-9.]+ and a unit
// (ms, us, µs, ns or one lowercase letter) -- or it is `time: invalid duration "<s>"`. Each d/w/y
// segment is rewritten to hours: strconv.ParseFloat(digits) times 24, 7*24 or 365*24, printed with
// strconv.FormatFloat(hours, 'f', -1, 64) and an h; a digits text ParseFloat refuses (several dots,
// a lone dot, overflow to +Inf) makes the whole string invalid in the same words. The rewritten
// string then goes through Go's ParseDuration, and any error it raises is reworded with the original
// string in place of the rewritten one. The result is int64 nanoseconds, so overflow past the int64
// range (either sign) is an error, never a wrap.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const NAME = 'time.parse_duration_ns';
const LIMIT = 1n << 63n; // 2^63: the largest magnitude ParseDuration accumulates
const UNITS = new Map([
  ['ns', 1n],
  ['us', 1000n],
  ['µs', 1000n], // U+00B5 MICRO SIGN
  ['μs', 1000n], // U+03BC GREEK SMALL LETTER MU
  ['ms', 1000000n],
  ['s', 1000000000n],
  ['m', 60000000000n],
  ['h', 3600000000000n],
]);
const COEFFS = new Map([['d', 24], ['w', 7 * 24], ['y', 365 * 24]]);
const PRINTABLE = /[\p{L}\p{M}\p{N}\p{P}\p{S}]/u;
const ESCAPES = new Map([
  ['\u0007', '\\a'], ['\b', '\\b'], ['\f', '\\f'], ['\n', '\\n'],
  ['\r', '\\r'], ['\t', '\\t'], ['\v', '\\v'], ['\\', '\\\\'], ['"', '\\"'],
]);

// Go's strconv.Quote(s): a double-quoted Go string literal. A lone surrogate reads as U+FFFD, as no
// Go string holds one; a rune Go's unicode.IsPrint refuses is escaped \x, \u or \U by its size.
function quote(s) {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ESCAPES.has(ch)) out += ESCAPES.get(ch);
    else if (cp >= 0xd800 && cp <= 0xdfff) out += '\ufffd';
    else if (ch === ' ' || PRINTABLE.test(ch)) out += ch;
    else if (cp < 0x100) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (cp < 0x10000) out += `\\u${cp.toString(16).padStart(4, '0')}`;
    else out += `\\U${cp.toString(16).padStart(8, '0')}`;
  }
  return `${out}"`;
}

const invalid = (orig) => ({ error: `time: invalid duration ${quote(orig)}` });
const isDigit = (c) => c >= '0' && c <= '9';

// Go's leadingInt: the unsigned integer at s[i:], or ok false when it passes 2^63.
function leadingInt(s, i) {
  let x = 0n;
  let j = i;
  while (j < s.length && isDigit(s[j])) {
    if (x > (LIMIT - 1n) / 10n) return { ok: false };
    x = x * 10n + BigInt(s[j]);
    if (x > LIMIT) return { ok: false };
    j += 1;
  }
  return { ok: true, x, next: j, any: j > i };
}

// Go's leadingFraction: the fraction digits at s[i:] as x/scale, digits past the uint64
// accumulation dropped (with their scale) exactly as Go drops them.
function leadingFraction(s, i) {
  let x = 0n;
  let scale = 1;
  let overflow = false;
  let j = i;
  while (j < s.length && isDigit(s[j])) {
    if (!overflow && x > (LIMIT - 1n) / 10n) overflow = true;
    if (!overflow) {
      const y = x * 10n + BigInt(s[j]);
      if (y > LIMIT) overflow = true;
      else {
        x = y;
        scale *= 10;
      }
    }
    j += 1;
  }
  return { x, scale, next: j, any: j > i };
}

// One segment's nanoseconds from its integer v, fraction f/scale and unit, or null on overflow:
// Go checks v against 2^63/unit before multiplying, then the fraction's float64 contribution.
function segmentNs(v, f, scale, unit) {
  if (v > LIMIT / unit) return null;
  let ns = v * unit;
  if (f > 0n) ns += BigInt(Math.trunc(Number(f) * (Number(unit) / scale)));
  return ns > LIMIT ? null : ns;
}

// The unit at s[i:]: everything up to the next digit or dot. Returns its text and end index.
function scanUnit(s, i) {
  let j = i;
  while (j < s.length && s[j] !== '.' && !isDigit(s[j])) j += 1;
  return { unit: s.slice(i, j), next: j };
}

// One Go segment at s[i:]: a number and its unit. Returns {ns, next}, or {error} worded with orig.
function parseSegment(s, i, orig) {
  if (s[i] !== '.' && !isDigit(s[i])) return invalid(orig);
  const whole = leadingInt(s, i);
  if (!whole.ok) return invalid(orig);
  let j = whole.next;
  let frac = { x: 0n, scale: 1, any: false };
  if (s[j] === '.') {
    frac = leadingFraction(s, j + 1);
    j = frac.next;
  }
  if (!whole.any && !frac.any) return invalid(orig);
  const { unit, next } = scanUnit(s, j);
  if (unit === '') return { error: `time: missing unit in duration ${quote(orig)}` };
  const mult = UNITS.get(unit);
  if (mult === undefined) {
    return { error: `time: unknown unit ${quote(unit)} in duration ${quote(orig)}` };
  }
  const ns = segmentNs(whole.x, frac.x, frac.scale, mult);
  return ns === null ? invalid(orig) : { ns, next };
}

// Go's time.ParseDuration(s), errors worded with `orig` (the string OPA reports, which for a
// rewritten extended duration is the user's original). Returns {ns} as a bigint, or {error}.
function goParse(s, orig) {
  let i = 0;
  let neg = false;
  if (s[i] === '-' || s[i] === '+') {
    neg = s[i] === '-';
    i += 1;
  }
  if (s.slice(i) === '0') return { ns: 0n };
  if (i >= s.length) return invalid(orig);
  let d = 0n;
  while (i < s.length) {
    const seg = parseSegment(s, i, orig);
    if (seg.error !== undefined) return seg;
    i = seg.next;
    d += seg.ns;
    if (d > LIMIT) return invalid(orig);
  }
  if (!neg && d === LIMIT) return invalid(orig);
  return { ns: neg ? -d : d };
}

// strconv.FormatFloat(hours, 'f', -1, 64) for a finite non-negative hours: the shortest decimal
// that round-trips, never in exponent form. JavaScript's String gives the same shortest digits;
// only its exponent form (large or tiny values) needs expanding into 'f' form.
function formatHours(hours) {
  const text = String(hours);
  const e = text.indexOf('e');
  if (e === -1) return text;
  const mantissa = text.slice(0, e).replace('.', '');
  const point = text.indexOf('.');
  const digitsBefore = point === -1 ? e : point;
  const shift = digitsBefore + Number(text.slice(e + 1));
  if (shift <= 0) return `0.${'0'.repeat(-shift)}${mantissa}`;
  if (shift >= mantissa.length) return mantissa + '0'.repeat(shift - mantissa.length);
  return `${mantissa.slice(0, shift)}.${mantissa.slice(shift)}`;
}

const SEGMENT = /([0-9.]+)(ms|us|µs|ns|[a-z])/y;
const FLOAT_TEXT = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/;

// The rewritten string for an extended duration, or null when the PEG refuses it or a d/w/y
// segment's digits are not a finite float64 (both are `time: invalid duration "<orig>"` in OPA).
function rewrite(s) {
  let i = 0;
  let out = '';
  if (s[i] === '-' || s[i] === '+') {
    out = s[i];
    i += 1;
  }
  let segments = 0;
  while (i < s.length) {
    SEGMENT.lastIndex = i;
    const m = SEGMENT.exec(s);
    if (m === null) return null;
    i = SEGMENT.lastIndex;
    segments += 1;
    const coeff = COEFFS.get(m[2]);
    if (coeff === undefined) {
      out += m[1] + m[2];
    } else {
      if (!FLOAT_TEXT.test(m[1])) return null;
      const hours = Number(m[1]) * coeff;
      if (!Number.isFinite(hours)) return null;
      out += `${formatHours(hours)}h`;
    }
  }
  return segments === 0 ? null : out;
}

// OPA's parseExtendedDuration: {ns} as a bigint, or {error} in Go's words.
function parseDuration(s) {
  if (s === '') return invalid(s);
  if (!/[dwy]/.test(s)) return goParse(s, s);
  const rewritten = rewrite(s);
  if (rewritten === null) return invalid(s);
  return goParse(rewritten, s);
}

defineBuiltin(NAME, {
  fn: ([x]) => {
    const text = operandOf(NAME, 1, x, 'string');
    const r = parseDuration(text);
    if (r.error !== undefined) throw builtinError(NAME, r.error);
    return num(r.ns);
  },
});
