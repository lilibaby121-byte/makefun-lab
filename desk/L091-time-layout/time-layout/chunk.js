// L091-time-layout: Go time's nextStdChunk (src/time/format.go), the scanner that splits a layout
// into a literal prefix, one reference-time element and the rest. The std codes are names here;
// a fractional second also carries its digit count and separator. Matching is Go's exactly,
// including the lowercase guard that keeps "Month" from matching "Mon" and "_2006" being a
// literal underscore before the long year.

const lowerAfter = (layout, i) => i < layout.length && layout[i] >= 'a' && layout[i] <= 'z';
const at = (layout, i, text) => layout.startsWith(text, i);

// "January"/"Jan", "Monday"/"Mon"/"MST", "PM", "pm".
function matchAlpha(layout, i) {
  const c = layout[i];
  if (c === 'J' && at(layout, i, 'Jan')) {
    if (at(layout, i, 'January')) return ['longMonth', 7];
    if (!lowerAfter(layout, i + 3)) return ['month', 3];
  }
  if (c === 'M') {
    if (at(layout, i, 'Mon')) {
      if (at(layout, i, 'Monday')) return ['longWeekDay', 6];
      if (!lowerAfter(layout, i + 3)) return ['weekDay', 3];
    }
    if (at(layout, i, 'MST')) return ['tz', 3];
  }
  if (c === 'P' && at(layout, i, 'PM')) return ['pmUpper', 2];
  if (c === 'p' && at(layout, i, 'pm')) return ['pmLower', 2];
  return null;
}

const ZERO_CODES = ['zeroMonth', 'zeroDay', 'zeroHour12', 'zeroMinute', 'zeroSecond', 'year'];

// "01".."06", "002", "15"/"1", "2006"/"2", "3", "4", "5".
function matchDigit(layout, i) {
  const c = layout[i];
  if (c === '0') {
    const next = layout[i + 1];
    if (next >= '1' && next <= '6') return [ZERO_CODES[Number(next) - 1], 2];
    if (at(layout, i, '002')) return ['zeroYearDay', 3];
    return null;
  }
  if (c === '1') return layout[i + 1] === '5' ? ['hour', 2] : ['numMonth', 1];
  if (c === '2') return at(layout, i, '2006') ? ['longYear', 4] : ['day', 1];
  if (c === '3') return ['hour12', 1];
  if (c === '4') return ['minute', 1];
  if (c === '5') return ['second', 1];
  return null;
}

const ZONE_FORMS = [
  ['070000', 'Seconds'], ['07:00:00', 'ColonSeconds'], ['0700', ''],
  ['07:00', 'Colon'], ['07', 'Short'],
];

// "-0700" and kin (always numeric), "Z0700" and kin (Z for UTC), longest form first as Go tries.
function matchZone(layout, i) {
  const iso = layout[i] === 'Z';
  for (const [text, form] of ZONE_FORMS) {
    if (at(layout, i + 1, text)) return [`${iso ? 'iso' : 'num'}${form}TZ`, 1 + text.length];
  }
  return null;
}

// "_2", "__2", a zone form, or a fractional second (".000", ",999", ...): a run of one digit,
// 0 or 9, that must not be followed by another digit.
function matchSymbol(layout, i) {
  const c = layout[i];
  if (c === '_') {
    if (layout[i + 1] === '2') {
      if (at(layout, i + 1, '2006')) return ['longYear', 5, 1];
      return ['underDay', 2];
    }
    if (at(layout, i, '__2')) return ['underYearDay', 3];
    return null;
  }
  if (c === '-' || c === 'Z') return matchZone(layout, i);
  if ((c === '.' || c === ',') && (layout[i + 1] === '0' || layout[i + 1] === '9')) {
    let j = i + 1;
    while (layout[j] === layout[i + 1]) j += 1;
    const after = layout[j];
    if (after === undefined || after < '0' || after > '9') {
      return [layout[i + 1] === '9' ? 'frac9' : 'frac0', j - i, 0, j - i - 1, c];
    }
  }
  return null;
}

const MATCHERS = { J: matchAlpha, M: matchAlpha, P: matchAlpha, p: matchAlpha };

/**
 * The first std element of `layout`: {prefix, std, suffix, digits, sep}, std null when the whole
 * layout is literal. `digits`/`sep` are set only for a fractional second.
 */
export function nextStdChunk(layout) {
  for (let i = 0; i < layout.length; i += 1) {
    const c = layout[i];
    const match = (MATCHERS[c] ?? (c >= '0' && c <= '9' ? matchDigit : matchSymbol))(layout, i);
    if (match !== null) {
      const [std, len, extraPrefix = 0, digits = 0, sep = '.'] = match;
      return {
        prefix: layout.slice(0, i + extraPrefix),
        std,
        suffix: layout.slice(i + len),
        digits,
        sep,
      };
    }
  }
  return { prefix: layout, std: null, suffix: '', digits: 0, sep: '.' };
}

export const LONG_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const SHORT_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const LONG_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const isDigitAt = (s, i) => i < s.length && s[i] >= '0' && s[i] <= '9';

// Go's getnum/getnum3: {n, rest} or null. Fixed forces the full width.
export function getnum(s, fixed) {
  if (!isDigitAt(s, 0)) return null;
  if (!isDigitAt(s, 1)) return fixed ? null : { n: Number(s[0]), rest: s.slice(1) };
  return { n: Number(s.slice(0, 2)), rest: s.slice(2) };
}

export function getnum3(s, fixed) {
  let i = 0;
  while (i < 3 && isDigitAt(s, i)) i += 1;
  if (i === 0 || (fixed && i !== 3)) return null;
  return { n: Number(s.slice(0, i)), rest: s.slice(i) };
}

