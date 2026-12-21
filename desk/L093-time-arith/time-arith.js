// L093-time-arith: time.add_date (Go's normalisation), time.diff. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/time.go): both operands go through tzTime (a nanosecond count, or
// [ns, tz], or [ns, tz, layout]; the zone is UTC, the design's cases pass only "UTC" or ""), and
// a count that is not an int64 integer is "timestamp too big". add_date's years, months and days
// are IntOperand (util.Atoi64 over the number's text) and the result is Go's Time.AddDate: the
// fields are added and then normalised as time.Date normalises, so overflow rolls forward --
// 2023-01-31 plus one month is 2023-03-03, not a clamped 2023-02-28 -- and a result outside
// int64 nanoseconds is "time outside of valid range". The clock, nanoseconds included, is kept.
// diff swaps its operands so the earlier is first (the answer is never negative) and subtracts
// field by field, borrowing once per field; nanoseconds take no part.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';
import { civilOf } from './time-rfc3339.js';

const MIN_NS = -(1n << 63n);
const MAX_NS = (1n << 63n) - 1n;

// OPA's tzTime operand: ns, [ns, tz] or [ns, tz, layout], answering the count. Its errors always
// name operand 1, even for time.diff's second operand, as OPA's tzTime hard-codes the position.
function tzOperand(name, x) {
  const either = 'either number (ns) or [number (ns), string (tz)]';
  let count = x;
  if (Array.isArray(x)) {
    if (x.length === 0) throw operandTypeError(name, 1, x, either);
    count = operandOf(name, 1, x[0], 'number');
    if (x.length > 1) {
      const tz = operandOf(name, 1, x[1], 'string');
      if (tz !== '' && tz !== 'UTC' && tz !== 'Local') {
        throw builtinError(name, `unknown time zone ${tz}`);
      }
    }
    if (x.length > 2) operandOf(name, 1, x[2], 'string');
  } else if (typeName(x) !== 'number') {
    throw operandTypeError(name, 1, x, either);
  }
  const ns = toBigInt(count);
  if (ns === null || ns < MIN_NS || ns > MAX_NS) throw builtinError(name, 'timestamp too big');
  return ns;
}

// util.Atoi64: digits after an optional sign, a decimal point allowed when only zeros follow it,
// at most 19 characters after the sign, accumulated in a wrapping int64.
function atoi64(text) {
  const negative = text[0] === '-';
  const s = negative ? text.slice(1) : text;
  if (s.length === 0 || s.length > 19) return null;
  let past = false;
  let n = 0n;
  for (const ch of s) {
    if (ch === '.') {
      if (past) return null;
      past = true;
    } else if (ch < '0' || ch > '9') return null;
    else if (past) {
      if (ch !== '0') return null;
    } else n = BigInt.asIntN(64, n * 10n + BigInt(ch.charCodeAt(0) - 48));
  }
  if (!negative && n < 0n) return null;
  if (negative) {
    n = BigInt.asIntN(64, -n);
    if (n > 0n) return null;
  }
  return n;
}

// builtins.IntOperand: an integer number operand (Atoi64 over its text), else a type error.
function intOperand(name, pos, value) {
  operandOf(name, pos, value, 'number');
  const n = atoi64(value.text);
  if (n === null) {
    throw operandError(name, pos, 'must be integer number but got floating-point number');
  }
  return n;
}

const floorDiv = (a, b) => (a >= 0n || a % b === 0n ? a / b : a / b - 1n);

// Days from 1970-01-01 to y-m-d, proleptic Gregorian (Hinnant's days_from_civil), in bigint so
// a day or month far out of range normalises exactly; m is 1..12, d may be anything.
function daysFromCivil(y, m, d) {
  const yy = m <= 2n ? y - 1n : y;
  const era = floorDiv(yy, 400n);
  const yoe = yy - era * 400n;
  const mp = (m + 9n) % 12n;
  const doy = (153n * mp + 2n) / 5n + d - 1n;
  return era * 146097n + yoe * 365n + yoe / 4n - yoe / 100n + doy - 719468n;
}

defineBuiltin('time.add_date', {
  fn: ([x, years, months, days]) => {
    const name = 'time.add_date';
    const civil = civilOf(tzOperand(name, x));
    const totalMonths = (BigInt(civil.year) + intOperand(name, 2, years)) * 12n
      + BigInt(civil.month - 1) + intOperand(name, 3, months);
    const year = floorDiv(totalMonths, 12n);
    const month = totalMonths - year * 12n + 1n;
    const dayCount = daysFromCivil(year, month, BigInt(civil.day) + intOperand(name, 4, days));
    const secs = dayCount * 86400n
      + BigInt(civil.hour * 3600 + civil.minute * 60 + civil.second);
    const ns = secs * 1000000000n + BigInt(civil.nanos);
    if (ns < MIN_NS || ns > MAX_NS) throw builtinError(name, 'time outside of valid range');
    return num(ns);
  },
});

const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysIn = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

defineBuiltin('time.diff', {
  fn: ([a, b]) => {
    let t1 = tzOperand('time.diff', a);
    let t2 = tzOperand('time.diff', b);
    if (t1 > t2) [t1, t2] = [t2, t1];
    const c1 = civilOf(t1);
    const c2 = civilOf(t2);
    let year = c2.year - c1.year;
    let month = c2.month - c1.month;
    let day = c2.day - c1.day;
    let hour = c2.hour - c1.hour;
    let minute = c2.minute - c1.minute;
    let second = c2.second - c1.second;
    if (second < 0) { second += 60; minute -= 1; }
    if (minute < 0) { minute += 60; hour -= 1; }
    if (hour < 0) { hour += 24; day -= 1; }
    if (day < 0) { day += daysIn(c1.year, c1.month); month -= 1; }
    if (month < 0) { month += 12; year -= 1; }
    return [year, month, day, hour, minute, second].map((n) => num(n));
  },
});
