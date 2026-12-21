// L091-time-layout: the zone elements of Go time.Parse (see ./parse.js): the numeric and Z
// offset forms, and the MST abbreviation with Go's parseTimeZone.

import { getnum } from './chunk.js';

const isDigitAt = (s, i) => i < s.length && s[i] >= '0' && s[i] <= '9';

// Each zone form's width and where its hour, minute and second sit (null: absent, read as 0).
const ZONE_SPECS = {
  '': [5, [1, 3], [3, 5], null],
  Short: [3, [1, 3], null, null],
  Colon: [6, [1, 3], [4, 6], null],
  Seconds: [7, [1, 3], [3, 5], [5, 7]],
  ColonSeconds: [9, [1, 3], [4, 6], [7, 9]],
};

// The last out-of-range part wins, as Go's three tests run in order.
function zoneRange(hr, mm, ss) {
  let range = null;
  if (hr !== null && hr > 24) range = 'time zone offset hour';
  if (mm !== null && mm > 60) range = 'time zone offset minute';
  if (ss !== null && ss > 60) range = 'time zone offset second';
  return range;
}

// The numeric zone forms, and the Z forms when the value is not a bare Z.
export function zoneField(st, std) {
  const v = st.value;
  if (std.startsWith('iso') && v[0] === 'Z') {
    st.value = v.slice(1);
    st.zUTC = true;
    return null;
  }
  const form = std.replace(/^(iso|num)/, '').replace(/TZ$/, '');
  const [len, hrAt, mmAt, ssAt] = ZONE_SPECS[form];
  if (v.length < len) return 'bad';
  if ((form === 'Colon' && v[3] !== ':') || (form === 'ColonSeconds' && (v[3] !== ':' || v[6] !== ':'))) {
    return 'bad';
  }
  const part = (at) => (at === null ? 0 : (getnum(v.slice(at[0], at[1]), true)?.n ?? null));
  const hr = part(hrAt);
  const mm = hr === null ? null : part(mmAt);
  const ss = mm === null ? null : part(ssAt);
  st.value = v.slice(len);
  const range = zoneRange(hr, mm, ss);
  if (hr === null || mm === null || ss === null || (v[0] !== '+' && v[0] !== '-')) {
    return range ?? 'bad';
  }
  st.zoneOffset = ((hr * 60 + mm) * 60 + ss) * (v[0] === '-' ? -1 : 1);
  return range;
}

// Go's parseTimeZone for the MST element: {len} of the abbreviation, or null.
function parseTimeZone(value) {
  if (value.length < 3) return null;
  if (value.startsWith('ChST') || value.startsWith('MeST')) return 4;
  if (value.startsWith('GMT')) return 3 + signedOffsetLen(value.slice(3));
  if (value[0] === '+' || value[0] === '-') {
    const len = signedOffsetLen(value);
    return len > 0 ? len : null;
  }
  let n = 0;
  while (n < 6 && n < value.length && value[n] >= 'A' && value[n] <= 'Z') n += 1;
  if (n === 3) return 3;
  if (n === 4 && (value[3] === 'T' || value.startsWith('WITA'))) return 4;
  if (n === 5 && value[4] === 'T') return 5;
  return null;
}

// A signed hour offset "-23".."23" (zero included by Go's code): its length, or 0.
function signedOffsetLen(value) {
  if (value[0] !== '-' && value[0] !== '+') return 0;
  let i = 1;
  while (isDigitAt(value, i)) i += 1;
  if (i === 1 || Number(value.slice(1, i)) > 23) return 0;
  return i;
}

export function tzField(st) {
  if (st.value.startsWith('UTC')) {
    st.value = st.value.slice(3);
    st.zUTC = true;
    return null;
  }
  const len = parseTimeZone(st.value);
  if (len === null) return 'bad';
  st.zoneName = st.value.slice(0, len);
  st.value = st.value.slice(len);
  return null;
}

