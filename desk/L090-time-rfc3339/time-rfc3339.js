// L090-time-rfc3339: time.parse_rfc3339_ns in UTC. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/time.go) is time.Parse(time.RFC3339, s) and then a check that the instant
// fits int64 nanoseconds ("time outside of valid range"). Go's Parse first tries a strict RFC 3339
// fast path and, when that refuses, falls back to its generic layout parser, which accepts a wider
// set: a one-digit hour, a comma fractional second, zone offsets of +24:00 or +23:60. The generic
// parser therefore decides both acceptance and the error words, and that is what is mirrored here:
// `parsing time "<s>" as "2006-01-02T15:04:05Z07:00": cannot parse "<rest>" as "<elem>"`, or
// `parsing time "<s>": <field> out of range`, or `...: extra text: "<rest>"`, with Go time's quote
// (non-ASCII and control bytes as \xNN). Range failures surface in layout order (month, hour,
// minute, second, zone offset) as soon as their field is read; the day is validated only at the
// end, after the zone and any extra text. Fractional digits past nine are truncated. The calendar
// is proleptic Gregorian, converted by hand (days-from-civil).

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const NAME = 'time.parse_rfc3339_ns';
const LAYOUT = '2006-01-02T15:04:05Z07:00';
const MIN_NS = -(1n << 63n);
const MAX_NS = (1n << 63n) - 1n;
const DAY_NS = 86400000000000n;
const HEX = '0123456789abcdef';

// Go time's quote(s): ASCII printables as they stand (" and \ escaped), every other byte \xNN.
function quote(s) {
  let out = '"';
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp >= 0x20 && cp < 0x80) {
      out += cp === 0x22 || cp === 0x5c ? `\\${ch}` : ch;
    } else {
      for (const b of utf8Bytes(cp)) out += `\\x${HEX[b >> 4]}${HEX[b & 15]}`;
    }
  }
  return `${out}"`;
}

function utf8Bytes(cp) {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
}

const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysIn = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

// Days from 1970-01-01 to y-m-d, proleptic Gregorian (Howard Hinnant's days_from_civil).
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

// The inverse: {year, month, day} of a day count from 1970-01-01 (civil_from_days).
function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

// civilOf(ns): the UTC civil time {year, month, day, hour, minute, second, nanos, weekday, yday} of
// the nanoseconds `ns` (a bigint). Weekday is Go's (Sunday 0), yday Go's YearDay (1-based).
export function civilOf(ns) {
  const days = ns >= 0n || ns % DAY_NS === 0n ? ns / DAY_NS : ns / DAY_NS - 1n;
  let rem = ns - days * DAY_NS;
  const { year, month, day } = civilFromDays(Number(days));
  const hour = Number(rem / 3600000000000n);
  rem %= 3600000000000n;
  const minute = Number(rem / 60000000000n);
  rem %= 60000000000n;
  const second = Number(rem / 1000000000n);
  const nanos = Number(rem % 1000000000n);
  const weekday = Number(((days + 4n) % 7n + 7n) % 7n);
  const yday = Number(days) - daysFromCivil(year, 1, 1) + 1;
  return { year, month, day, hour, minute, second, nanos, weekday, yday };
}

const digit = (s, i) => i < s.length && s[i] >= '0' && s[i] <= '9';

// Go's parse(layout, value) for the RFC3339 layout: {ns} as a bigint, or {error} in Go's words.
function parseRFC3339(s) {
  const cannot = (elem, rest) => ({
    error: `parsing time ${quote(s)} as ${quote(LAYOUT)}: cannot parse ${quote(rest)} as ${quote(elem)}`,
  });
  const range = (field) => ({ error: `parsing time ${quote(s)}: ${field} out of range` });
  const date = parseDate(s, cannot, range);
  if (date.error !== undefined) return date;
  const clock = parseClock(s, date.next, cannot, range);
  if (clock.error !== undefined) return clock;
  const zone = parseZone(s, clock.next, cannot, range);
  if (zone.error !== undefined) return zone;
  if (zone.next < s.length) {
    return { error: `parsing time ${quote(s)}: extra text: ${quote(s.slice(zone.next))}` };
  }
  if (date.day < 1 || date.day > daysIn(date.year, date.month)) return range('day');
  const secs = BigInt(daysFromCivil(date.year, date.month, date.day)) * 86400n
    + BigInt(clock.hour * 3600 + clock.minute * 60 + clock.second - zone.offset);
  return { ns: secs * 1000000000n + BigInt(clock.nsec) };
}

// A fixed two-digit field at i, or null. Go's getnum(s, true).
const num2 = (s, i) => (digit(s, i) && digit(s, i + 1) ? Number(s.slice(i, i + 2)) : null);

// "2006-01-02T": the year, month (range-checked at once) and day (validated by the caller).
function parseDate(s, cannot, range) {
  if (s.length < 4 || !/^[0-9]{4}$/.test(s.slice(0, 4))) return cannot('2006', s);
  const fields = [];
  let i = 4;
  for (const elem of ['01', '02']) {
    if (s[i] !== '-') return cannot('-', s.slice(i));
    const v = num2(s, i + 1);
    if (v === null) return cannot(elem, s.slice(i + 1));
    fields.push(v);
    i += 3;
    if (elem === '01' && (v < 1 || v > 12)) return range('month');
  }
  if (s[i] !== 'T') return cannot('T', s.slice(i));
  return { year: Number(s.slice(0, 4)), month: fields[0], day: fields[1], next: i + 1 };
}

// "15:04:05" and the fractional second Go allows after it ('.' or ',', truncated past nine digits).
// The hour is Go's getnum(s, false): one or two digits.
function parseClock(s, start, cannot, range) {
  let i = start;
  if (!digit(s, i)) return cannot('15', s.slice(i));
  const hour = digit(s, i + 1) ? Number(s.slice(i, i + 2)) : Number(s[i]);
  i += digit(s, i + 1) ? 2 : 1;
  if (hour >= 24) return range('hour');
  const clock = [];
  for (const [elem, field] of [['04', 'minute'], ['05', 'second']]) {
    if (s[i] !== ':') return cannot(':', s.slice(i));
    const v = num2(s, i + 1);
    if (v === null) return cannot(elem, s.slice(i + 1));
    if (v >= 60) return range(field);
    clock.push(v);
    i += 3;
  }
  let nsec = 0;
  if ((s[i] === '.' || s[i] === ',') && digit(s, i + 1)) {
    let j = i + 1;
    while (digit(s, j)) j += 1;
    nsec = Number(s.slice(i + 1, Math.min(j, i + 10)).padEnd(9, '0'));
    i = j;
  }
  return { hour, minute: clock[0], second: clock[1], nsec, next: i };
}

// "Z07:00": Z, or a signed ±hh:mm whose hour may reach 24 and minute 60 (Go's > test, not >=).
function parseZone(s, i, cannot, range) {
  if (s[i] === 'Z') return { offset: 0, next: i + 1 };
  const hold = s.slice(i);
  if (hold.length < 6 || s[i + 3] !== ':') return cannot('Z07:00', hold);
  const hr = num2(s, i + 1);
  const mm = hr === null ? null : num2(s, i + 4);
  if (hr !== null && hr > 24) return range('time zone offset hour');
  if (mm !== null && mm > 60) return range('time zone offset minute');
  if (hr === null || mm === null || (s[i] !== '+' && s[i] !== '-')) return cannot('Z07:00', hold);
  const offset = (hr * 60 + mm) * 60 * (s[i] === '-' ? -1 : 1);
  return { offset, next: i + 6 };
}

defineBuiltin(NAME, {
  fn: ([x]) => {
    const text = operandOf(NAME, 1, x, 'string');
    const r = parseRFC3339(text);
    if (r.error !== undefined) throw builtinError(NAME, r.error);
    if (r.ns < MIN_NS || r.ns > MAX_NS) throw builtinError(NAME, 'time outside of valid range');
    return num(r.ns);
  },
});
