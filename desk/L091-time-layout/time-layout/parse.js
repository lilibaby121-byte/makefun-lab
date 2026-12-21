// L091-time-layout: Go time.Parse(layout, value) (src/time/format.go parse), returning UTC
// nanoseconds or Go's ParseError words. OPA's time.parse_ns is this plus an int64 range check.
// Elements omitted from the layout default as Go's do (year 0, January, day 1, midnight UTC);
// a fractional second may follow the seconds field even when the layout does not name one.
// Zone handling mirrors Go with a UTC local zone: "Z"/"UTC" pin UTC (and win over any numeric
// offset also present), a numeric offset shifts the instant (an offset of exactly -1 second is
// Go's "absent" sentinel and shifts nothing), an unknown abbreviation is a fabricated zone of
// zero offset, and "GMT±n" carries its hour offset. Range failures are reported as soon as
// their field is read, in layout order, ahead of a syntax failure in the same element; the
// day-of-year and day-of-month are validated only at the end.

import { nextStdChunk } from './chunk.js';
import { HANDLERS, atoi, skip } from './fields.js';

const HEX = '0123456789abcdef';
const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysIn = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

// Go time's quote(s): ASCII printables as they stand, every other byte \xNN.
function quote(s) {
  let out = '"';
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp >= 0x20 && cp < 0x80) {
      out += cp === 0x22 || cp === 0x5c ? `\\${ch}` : ch;
    } else {
      const bytes = cp < 0x800
        ? [0xc0 | (cp >> 6), 0x80 | (cp & 63)]
        : cp < 0x10000
          ? [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)]
          : [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
      for (const b of bytes) out += `\\x${HEX[b >> 4]}${HEX[b & 15]}`;
    }
  }
  return `${out}"`;
}

// Days from 1970-01-01 to y-m-d, proleptic Gregorian (days-from-civil).
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

const DAYS_BEFORE = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];

// The yday-to-month/day conversion and its three failures, as Go's.
function resolveYearDay(st) {
  if (st.yday < 0) {
    if (st.month < 0) st.month = 1;
    if (st.day < 0) st.day = 1;
    return null;
  }
  let yday = st.yday;
  let month = 0;
  let day = 0;
  if (isLeap(st.year)) {
    if (yday === 60) {
      month = 2;
      day = 29;
    } else if (yday > 60) yday -= 1;
  }
  if (yday < 1 || yday > 365) return 'day-of-year out of range';
  if (month === 0) {
    month = Math.floor((yday - 1) / 31) + 1;
    if (DAYS_BEFORE[month] < yday) month += 1;
    day = yday - DAYS_BEFORE[month - 1];
  }
  if (st.month >= 0 && st.month !== month) return 'day-of-year does not match month';
  st.month = month;
  if (st.day >= 0 && st.day !== day) return 'day-of-year does not match day';
  st.day = day;
  return null;
}

// The zone's shift in seconds, by Go's precedence (see the file head).
function zoneShift(st) {
  if (st.zUTC) return 0;
  if (st.zoneOffset !== -1) return st.zoneOffset;
  if (st.zoneName.length > 3 && st.zoneName.startsWith('GMT')) {
    return (atoi(st.zoneName.slice(3)) ?? 0) * 3600;
  }
  return 0;
}

/** Go's time.Parse: {ns} as a bigint, or {error} in Go's words. */
export function parseLayout(layout, value) {
  const st = {
    value, year: 0, month: -1, day: -1, yday: -1, hour: 0, minute: 0, second: 0, nsec: 0,
    zoneOffset: -1, zoneName: '', zUTC: false, amSet: false, pmSet: false,
  };
  const cannot = (elem, rest) => ({
    error: `parsing time ${quote(value)} as ${quote(layout)}: cannot parse ${quote(rest)} as ${quote(elem)}`,
  });
  const message = (text) => ({ error: `parsing time ${quote(value)}: ${text}` });
  let rest = layout;
  for (;;) {
    const chunk = nextStdChunk(rest);
    const skipped = skip(st.value, chunk.prefix);
    if (skipped === null) return cannot(chunk.prefix, st.value);
    st.value = skipped;
    if (chunk.std === null) {
      if (st.value.length !== 0) return message(`extra text: ${quote(st.value)}`);
      break;
    }
    const stdstr = rest.slice(chunk.prefix.length, rest.length - chunk.suffix.length);
    const hold = st.value;
    const outcome = HANDLERS[chunk.std](st, chunk);
    if (outcome !== null && outcome !== 'bad') return message(`${outcome} out of range`);
    if (outcome === 'bad') return cannot(stdstr, hold);
    rest = chunk.suffix;
  }
  if (st.pmSet && st.hour < 12) st.hour += 12;
  else if (st.amSet && st.hour === 12) st.hour = 0;
  const ydayError = resolveYearDay(st);
  if (ydayError !== null) return message(ydayError);
  if (st.day < 1 || st.day > daysIn(st.year, st.month)) return message('day out of range');
  const secs = BigInt(daysFromCivil(st.year, st.month, st.day)) * 86400n
    + BigInt(st.hour * 3600 + st.minute * 60 + st.second - zoneShift(st));
  return { ns: secs * 1000000000n + BigInt(st.nsec) };
}
