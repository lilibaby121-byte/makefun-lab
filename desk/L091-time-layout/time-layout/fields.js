// L091-time-layout: the per-element field readers of Go time.Parse (see ./parse.js for the
// whole). Each handler consumes its element from st.value and answers null, 'bad' for a syntax
// failure, or the name of the field that is out of range. A numeric element is read at its
// layout width first (getnum fixed or not, as Go): failing that is 'bad' (cannot parse), and
// only a value actually read is range-checked.

import {
  LONG_DAY_NAMES, LONG_MONTH_NAMES, SHORT_DAY_NAMES, SHORT_MONTH_NAMES, getnum, getnum3, nextStdChunk,
} from './chunk.js';
import { tzField, zoneField } from './zone.js';

const isDigitAt = (s, i) => i < s.length && s[i] >= '0' && s[i] <= '9';

// Go's atoi: an optional sign then digits only, the whole string.
export function atoi(s) {
  return /^[+-]?[0-9]+$/.test(s) ? Number(s) : null;
}

// Go's lookup: a case-insensitive name at the head of the value.
function lookup(table, value) {
  for (let i = 0; i < table.length; i += 1) {
    const name = table[i];
    if (value.length >= name.length
      && value.slice(0, name.length).toLowerCase() === name.toLowerCase()) {
      return { n: i, rest: value.slice(name.length) };
    }
  }
  return null;
}

// Go's skip: the literal prefix, runs of spaces in it matching runs of spaces in the value.
export function skip(value, prefix) {
  let v = value;
  let p = prefix;
  while (p.length > 0) {
    if (p[0] === ' ') {
      if (v.length > 0 && v[0] !== ' ') return null;
      p = p.replace(/^ +/, '');
      v = v.replace(/^ +/, '');
    } else {
      if (v.length === 0 || v[0] !== p[0]) return null;
      p = p.slice(1);
      v = v.slice(1);
    }
  }
  return v;
}

// Go's parseNanoseconds over value[0..nbytes): {nsec}, {range}, or null for bad syntax.
function parseNanoseconds(value, nbytes) {
  if (value[0] !== '.' && value[0] !== ',') return null;
  const end = Math.min(nbytes, 10);
  const ns = atoi(value.slice(1, end));
  if (ns === null) return null;
  if (ns < 0) return { range: 'fractional second' };
  return { nsec: ns * 10 ** (10 - end) };
}

// A numeric field through getnum: sets st[field], returns a range name, 'bad', or null.
// Width/syntax failure is 'bad' alone; the range test runs only on a value read, as Go's does
// (err == nil guards each rangeErr), so "2017-6-2" against "01" is cannot parse, not range.
function numField(st, field, fixed, rangeName, outOfRange) {
  const got = getnum(st.value, fixed);
  if (got === null) return 'bad';
  st[field] = got.n;
  st.value = got.rest;
  return outOfRange(got.n) ? rangeName : null;
}

export const HANDLERS = {
  year(st) {
    if (st.value.length < 2) return 'bad';
    const year = atoi(st.value.slice(0, 2));
    if (year === null) return 'bad';
    st.value = st.value.slice(2);
    st.year = year >= 69 ? year + 1900 : year + 2000;
    return null;
  },
  longYear(st) {
    if (st.value.length < 4 || !isDigitAt(st.value, 0)) return 'bad';
    const year = atoi(st.value.slice(0, 4));
    if (year === null) return 'bad';
    st.value = st.value.slice(4);
    st.year = year;
    return null;
  },
  month: (st) => nameField(st, SHORT_MONTH_NAMES, 'month'),
  longMonth: (st) => nameField(st, LONG_MONTH_NAMES, 'month'),
  numMonth: (st) => numField(st, 'month', false, 'month', (n) => n <= 0 || n > 12),
  zeroMonth: (st) => numField(st, 'month', true, 'month', (n) => n <= 0 || n > 12),
  weekDay: (st) => nameField(st, SHORT_DAY_NAMES, null),
  longWeekDay: (st) => nameField(st, LONG_DAY_NAMES, null),
  day: (st) => dayField(st, false),
  underDay(st) {
    if (st.value[0] === ' ') st.value = st.value.slice(1);
    return dayField(st, false);
  },
  zeroDay: (st) => dayField(st, true),
  underYearDay(st) {
    for (let i = 0; i < 2 && st.value[0] === ' '; i += 1) st.value = st.value.slice(1);
    return yearDayField(st, false);
  },
  zeroYearDay: (st) => yearDayField(st, true),
  hour: (st) => numField(st, 'hour', false, 'hour', (n) => n >= 24),
  hour12: (st) => numField(st, 'hour', false, 'hour', (n) => n > 12),
  zeroHour12: (st) => numField(st, 'hour', true, 'hour', (n) => n > 12),
  minute: (st) => numField(st, 'minute', false, 'minute', (n) => n >= 60),
  zeroMinute: (st) => numField(st, 'minute', true, 'minute', (n) => n >= 60),
  second: (st, chunk) => secondField(st, chunk, false),
  zeroSecond: (st, chunk) => secondField(st, chunk, true),
  pmUpper: (st) => pmField(st, 'PM', 'AM'),
  pmLower: (st) => pmField(st, 'pm', 'am'),
  tz: tzField,
  frac0(st, chunk) {
    const ndigit = 1 + chunk.digits;
    if (st.value.length < ndigit) return 'bad';
    const got = parseNanoseconds(st.value, ndigit);
    if (got === null) return 'bad';
    st.value = st.value.slice(ndigit);
    if (got.range !== undefined) return got.range;
    st.nsec = got.nsec;
    return null;
  },
  frac9(st) {
    const v = st.value;
    if (v.length < 2 || (v[0] !== '.' && v[0] !== ',') || !isDigitAt(v, 1)) return null;
    let i = 1;
    while (isDigitAt(v, i + 1)) i += 1;
    const got = parseNanoseconds(v, 1 + i);
    st.value = v.slice(1 + i);
    if (got.range !== undefined) return got.range;
    st.nsec = got.nsec;
    return null;
  },
};

function nameField(st, table, field) {
  const got = lookup(table, st.value);
  if (got === null) {
    if (field !== null) st[field] = 1;
    return 'bad';
  }
  if (field !== null) st[field] = got.n + 1;
  st.value = got.rest;
  return null;
}

function dayField(st, fixed) {
  const got = getnum(st.value, fixed);
  if (got === null) return 'bad';
  st.day = got.n;
  st.value = got.rest;
  return null;
}

function yearDayField(st, fixed) {
  const got = getnum3(st.value, fixed);
  if (got === null) return 'bad';
  st.yday = got.n;
  st.value = got.rest;
  return null;
}

// Seconds, plus the fractional second Go accepts after them even unnamed by the layout.
function secondField(st, chunk, fixed) {
  const got = getnum(st.value, fixed);
  if (got === null) return 'bad';
  st.second = got.n;
  st.value = got.rest;
  if (got.n >= 60) return 'second';
  const v = st.value;
  if (v.length >= 2 && (v[0] === '.' || v[0] === ',') && isDigitAt(v, 1)) {
    const next = nextStdChunk(chunk.suffix).std;
    if (next === 'frac0' || next === 'frac9') return null;
    let n = 2;
    while (isDigitAt(v, n)) n += 1;
    const frac = parseNanoseconds(v, n);
    st.value = v.slice(n);
    if (frac.range !== undefined) return frac.range;
    st.nsec = frac.nsec;
  }
  return null;
}

function pmField(st, pm, am) {
  if (st.value.length < 2) return 'bad';
  const p = st.value.slice(0, 2);
  st.value = st.value.slice(2);
  if (p === pm) st.pmSet = true;
  else if (p === am) st.amSet = true;
  else return 'bad';
  return null;
}

for (const std of [
  'isoTZ', 'isoShortTZ', 'isoColonTZ', 'isoSecondsTZ', 'isoColonSecondsTZ',
  'numTZ', 'numShortTZ', 'numColonTZ', 'numSecondsTZ', 'numColonSecondsTZ',
]) {
  HANDLERS[std] = (st) => zoneField(st, std);
}

