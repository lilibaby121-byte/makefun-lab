// L080-units: units.parse, units.parse_bytes. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/parse_units.go, v1/topdown/parse_bytes.go, sharing extractNumAndUnit):
// double quotes are stripped (parse_bytes also lower-cases the whole string first), an ASCII
// space anywhere is `spaces not allowed in resource strings`, then the amount is the longest
// leading run of digits, dots, signs and e/E (an e/E not followed by a digit or sign starts
// the unit instead, so `5E` is five exa and `5e+` is a bad amount). An exponent of more than
// six digits, or an amount whose binary exponent passes ast.NumberInRange's bound (value at
// least 2^100000, or below 2^-100001), is `exponent too large`. No amount at all is
// `no amount provided` / `no byte amount provided`; the unit is checked before the amount is
// parsed, so `1foo` is `unit foo not recognized` / `byte unit foo not recognized` and only
// then is a malformed amount `could not parse amount to a number` (byte: `could not parse
// byte amount to a number`).
//
// units.parse keeps m and M apart (only the unit's tail is lower-cased): m is milli, the
// float64 0.001 exactly as a big.Rat holds it, K/M/G/T/P/E are powers of 1000 and
// Ki/Mi/Gi/Ti/Pi/Ei powers of 1024, either case but for m/M. The product is an exact
// rational: an integer prints as itself, anything else as big.Rat's FloatString(10) -- ten
// digits after the point, halves away from zero, sign kept even when it rounds to zero.
// units.parse_bytes lower-cases everything, takes the same units with an optional trailing
// b (k/kb, ki/kib, m/mb, ...; m is mega here, there is no milli), and answers an integer:
// the amount as a big.Float of 64-bit precision (nearest even), times the unit, rounded to
// 64 bits again, truncated toward zero.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const PARSE = 'units.parse';
const BYTES = 'units.parse_bytes';
const MAX_EXP_DIGITS = 6;
const MAX_BINARY_EXP = 100000;
const DECIMAL = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

// Multipliers as exact rationals [numerator, denominator]: milli is the float64 nearest
// 0.001, 1152921504606847 / 2^60, because OPA sets it with big.Rat.SetFloat64.
const MILLI = [1152921504606847n, 1152921504606846976n];
const whole = (n) => [n, 1n];
const PARSE_UNITS = new Map([
  ['m', MILLI], ['', whole(1n)],
  ['k', whole(1000n)], ['K', whole(1000n)], ['ki', whole(1024n)], ['Ki', whole(1024n)],
  ['M', whole(1000000n)], ['mi', whole(1048576n)], ['Mi', whole(1048576n)],
  ['g', whole(1000000000n)], ['G', whole(1000000000n)],
  ['gi', whole(1073741824n)], ['Gi', whole(1073741824n)],
  ['t', whole(1000000000000n)], ['T', whole(1000000000000n)],
  ['ti', whole(1099511627776n)], ['Ti', whole(1099511627776n)],
  ['p', whole(1000000000000000n)], ['P', whole(1000000000000000n)],
  ['pi', whole(1125899906842624n)], ['Pi', whole(1125899906842624n)],
  ['e', whole(1000000000000000000n)], ['E', whole(1000000000000000000n)],
  ['ei', whole(1152921504606846976n)], ['Ei', whole(1152921504606846976n)],
]);
const BYTE_UNITS = new Map([
  ['', 1n],
  ['k', 1000n], ['kb', 1000n], ['ki', 1024n], ['kib', 1024n],
  ['m', 1000000n], ['mb', 1000000n], ['mi', 1048576n], ['mib', 1048576n],
  ['g', 1000000000n], ['gb', 1000000000n], ['gi', 1073741824n], ['gib', 1073741824n],
  ['t', 1000000000000n], ['tb', 1000000000000n], ['ti', 1099511627776n], ['tib', 1099511627776n],
  ['p', 1000000000000000n], ['pb', 1000000000000000n],
  ['pi', 1125899906842624n], ['pib', 1125899906842624n],
  ['e', 1000000000000000000n], ['eb', 1000000000000000000n],
  ['ei', 1152921504606846976n], ['eib', 1152921504606846976n],
]);

const isDigit = (c) => c >= '0' && c <= '9';

// A valid decimal amount split as sign, significant digits (no leading/trailing zero) and a
// power of ten: value = sign * digits * 10^exp10. Zero has digits ''. Null when malformed,
// which is big.Rat/big.Float refusing the extracted run (dots and signs out of place).
function splitAmount(text) {
  if (!DECIMAL.test(text)) return null;
  let s = text;
  let sign = 1;
  if (s[0] === '+' || s[0] === '-') {
    sign = s[0] === '-' ? -1 : 1;
    s = s.slice(1);
  }
  let exp = 0;
  const eAt = s.search(/[eE]/);
  if (eAt !== -1) {
    exp = Number(s.slice(eAt + 1));
    s = s.slice(0, eAt);
  }
  const dot = s.indexOf('.');
  const frac = dot === -1 ? 0 : s.length - dot - 1;
  const raw = (dot === -1 ? s : s.slice(0, dot) + s.slice(dot + 1)).replace(/^0+/, '');
  const digits = raw.replace(/0+$/, '');
  if (digits === '') return { sign: 0, digits: '', exp10: 0 };
  return { sign, digits, exp10: exp - frac + (raw.length - digits.length) };
}

// ast.NumberInRange for an extracted amount: a malformed amount counts as in range (it is
// refused later, in other words); a valid one is out when its value reaches 2^100000 or
// falls below 2^-100001, the binary-exponent bound of validateNumber. The decimal size
// decides all but the boundary, which is compared exactly.
function inRange(text) {
  const a = splitAmount(text);
  if (a === null || a.sign === 0) return true;
  const lead = Number(a.digits.slice(0, 15)) / 10 ** (Math.min(a.digits.length, 15) - 1);
  const log2 = (a.exp10 + a.digits.length - 1) * Math.log2(10) + Math.log2(lead);
  if (log2 > MAX_BINARY_EXP + 0.01) return false;
  if (log2 < -MAX_BINARY_EXP - 1.01) return false;
  if (log2 < MAX_BINARY_EXP - 0.01 && log2 > -MAX_BINARY_EXP - 0.99) return true;
  const { n, d } = rationalOf(a, 1n, 1n);
  if (log2 > 0) return n < d << BigInt(MAX_BINARY_EXP);
  return n << BigInt(MAX_BINARY_EXP + 1) >= d;
}

// The e/E at s[idx] inside an amount: 'unit' when no digit or sign follows it (it begins
// the unit), 'exponent' when its exponent runs past six digits, else the index the scan
// resumes from, as extractNumAndUnit's loop leaves it.
function scanExponent(s, idx) {
  const next = s[idx + 1];
  if (next === undefined || (!isDigit(next) && next !== '+' && next !== '-')) return 'unit';
  const at = next === '+' || next === '-' ? idx + 1 : idx;
  let end = at + 1;
  while (end < s.length && isDigit(s[end])) end += 1;
  return end - at - 1 > MAX_EXP_DIGITS ? 'exponent' : at;
}

// extractNumAndUnit, byte for byte: the amount runs over digits, dots, signs and e/E, an
// e/E with no digit or sign after it begins the unit, and an exponent past six digits is
// refused on the spot. Returns {amount, unit} or {error: 'exponent'}.
function extract(s) {
  let first = -1;
  for (let idx = 0; idx < s.length; idx += 1) {
    const r = s[idx];
    if (!isDigit(r) && r !== '.' && r !== 'e' && r !== 'E' && r !== '+' && r !== '-') {
      first = idx;
      break;
    }
    if (r === 'e' || r === 'E') {
      const scanned = scanExponent(s, idx);
      if (scanned === 'exponent') return { error: 'exponent' };
      if (scanned === 'unit') {
        first = idx;
        break;
      }
      idx = scanned;
    }
  }
  if (first === 0) return { amount: '', unit: s };
  const amount = first === -1 ? s : s.slice(0, first);
  const unit = first === -1 ? '' : s.slice(first);
  if (!inRange(amount)) return { error: 'exponent' };
  return { amount, unit };
}

// The exact rational of a split amount times multNum/multDen, as {n, d} with d > 0.
// inRange has already bounded the magnitude, so the powers of ten stay near 10^30103.
function rationalOf(a, multNum, multDen) {
  if (a.sign === 0) return { n: 0n, d: 1n };
  let n = BigInt(a.digits) * multNum;
  let d = multDen;
  if (a.exp10 >= 0) n *= 10n ** BigInt(a.exp10);
  else d *= 10n ** BigInt(-a.exp10);
  return { n: BigInt(a.sign) * n, d };
}

const bitLength = (n) => n.toString(2).length;

// A positive rational n/d rounded to a 64-bit mantissa, nearest even, as big.Float with
// precision 64 holds it: {mant, exp} with value mant * 2^(exp - 63), mant 64 bits wide.
function round64(n, d) {
  let exp = bitLength(n) - bitLength(d);
  const below = exp >= 0 ? n < d << BigInt(exp) : n << BigInt(-exp) < d;
  if (below) exp -= 1;
  const shift = exp - 63;
  const num = shift >= 0 ? n : n << BigInt(-shift);
  const den = shift >= 0 ? d << BigInt(shift) : d;
  let mant = num / den;
  const rem = num % den;
  if (rem * 2n > den || (rem * 2n === den && mant % 2n === 1n)) mant += 1n;
  if (mant === 1n << 64n) {
    mant >>= 1n;
    exp += 1;
  }
  return { mant, exp };
}

// The shared front half: quotes stripped, spaces refused, amount and unit split, the
// exponent bound applied. `lower` is parse_bytes' whole-string lower-casing.
function split(name, raw, lower) {
  let s = lower ? raw.toLowerCase() : raw;
  s = s.replaceAll('"', '');
  if (s.includes(' ')) throw builtinError(name, 'spaces not allowed in resource strings');
  const out = extract(s);
  if (out.error !== undefined) throw builtinError(name, 'exponent too large');
  return out;
}

function parseUnits(raw) {
  const { amount, unit: rawUnit } = split(PARSE, raw, false);
  if (amount === '') throw builtinError(PARSE, 'no amount provided');
  const unit = rawUnit.length > 1 ? rawUnit[0] + rawUnit.slice(1).toLowerCase() : rawUnit;
  const mult = PARSE_UNITS.get(unit);
  if (mult === undefined) throw builtinError(PARSE, `unit ${unit} not recognized`);
  const a = splitAmount(amount);
  if (a === null) throw builtinError(PARSE, 'could not parse amount to a number');
  const { n, d } = rationalOf(a, mult[0], mult[1]);
  if (n % d === 0n) return num((n / d).toString());
  const sign = n < 0n ? '-' : '';
  const abs = n < 0n ? -n : n;
  let wholePart = abs / d;
  const scaled = (abs % d) * 10000000000n;
  let frac = scaled / d;
  if ((scaled % d) * 2n >= d) frac += 1n;
  if (frac >= 10000000000n) {
    wholePart += 1n;
    frac -= 10000000000n;
  }
  return num(`${sign}${wholePart}.${frac.toString().padStart(10, '0')}`);
}

function parseBytes(raw) {
  const { amount, unit } = split(BYTES, raw, true);
  if (amount === '') throw builtinError(BYTES, 'no byte amount provided');
  const mult = BYTE_UNITS.get(unit);
  if (mult === undefined) throw builtinError(BYTES, `byte unit ${unit} not recognized`);
  const a = splitAmount(amount);
  if (a === null) throw builtinError(BYTES, 'could not parse byte amount to a number');
  if (a.sign === 0) return num(0n);
  const { n, d } = rationalOf(a, 1n, 1n);
  const first = round64(n < 0n ? -n : n, d);
  const second = round64(first.mant * mult, 1n << 63n);
  const shift = second.exp + first.exp - 63;
  const magnitude = shift >= 0 ? second.mant << BigInt(shift) : second.mant >> BigInt(-shift);
  return num(BigInt(a.sign) * magnitude);
}

defineBuiltin(PARSE, { fn: ([x]) => parseUnits(operandOf(PARSE, 1, x, 'string')) });
defineBuiltin(BYTES, { fn: ([x]) => parseBytes(operandOf(BYTES, 1, x, 'string')) });
