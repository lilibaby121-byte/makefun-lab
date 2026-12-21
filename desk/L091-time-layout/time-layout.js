// L091-time-layout: time.parse_ns and time.format with Go's reference layouts, in UTC. Its row
// is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/time.go): parse_ns maps a named layout (ANSIC, UnixDate, RubyDate,
// RFC822, RFC822Z, RFC850, RFC1123, RFC1123Z, RFC3339, RFC3339Nano) to Go's constant and runs
// time.Parse, then checks the instant fits int64 nanoseconds ("time outside of valid range").
// format takes a nanosecond count, or [ns, tz], or [ns, tz, layout]; the layout defaults to
// RFC3339Nano, a named layout maps as above, and the zone is UTC (the design's cases pass only
// "UTC" or ""). A count that is not an int64 integer is "timestamp too big". The layout scanner
// is Go's nextStdChunk (./time-layout/chunk.js), the parser Go's parse (./time-layout/parse.js),
// and the formatter Go's appendFormat over civilOf(ns) at offset zero: "MST" prints UTC, the Z
// zone forms print Z, the numeric forms +00:00 and kin, and a fractional second prints at most
// nine digits however many the layout asks for.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';
import {
  LONG_DAY_NAMES, LONG_MONTH_NAMES, SHORT_DAY_NAMES, SHORT_MONTH_NAMES, nextStdChunk,
} from './time-layout/chunk.js';
import { parseLayout } from './time-layout/parse.js';
import { civilOf } from './time-rfc3339.js';

const NAMED_LAYOUTS = {
  ANSIC: 'Mon Jan _2 15:04:05 2006',
  UnixDate: 'Mon Jan _2 15:04:05 MST 2006',
  RubyDate: 'Mon Jan 02 15:04:05 -0700 2006',
  RFC822: '02 Jan 06 15:04 MST',
  RFC822Z: '02 Jan 06 15:04 -0700',
  RFC850: 'Monday, 02-Jan-06 15:04:05 MST',
  RFC1123: 'Mon, 02 Jan 2006 15:04:05 MST',
  RFC1123Z: 'Mon, 02 Jan 2006 15:04:05 -0700',
  RFC3339: '2006-01-02T15:04:05Z07:00',
  RFC3339Nano: '2006-01-02T15:04:05.999999999Z07:00',
};
const MIN_NS = -(1n << 63n);
const MAX_NS = (1n << 63n) - 1n;

// Go's appendInt: decimal, zero-padded to width (the sign, if any, before the padding).
function appendInt(x, width) {
  const sign = x < 0 ? '-' : '';
  return sign + String(Math.abs(x)).padStart(width, '0');
}

const hour12 = (c) => (c.hour % 12 === 0 ? 12 : c.hour % 12);

// Go's appendNano at the layout's digit count: .000 keeps trailing zeros, .999 trims them and
// the separator with them; past nine digits asked for, nine are printed.
function fracText(c, chunk) {
  const trim = chunk.std === 'frac9';
  if (trim && (chunk.digits === 0 || c.nanos === 0)) return '';
  let digits = appendInt(c.nanos, 9);
  if (chunk.digits < 9) digits = digits.slice(0, chunk.digits);
  if (trim) digits = digits.replace(/0+$/, '');
  return digits === '' ? '' : chunk.sep + digits;
}

// A zone element at offset zero: Z forms print Z, numeric forms the +00... offset, MST is UTC.
function zoneText(std) {
  if (std === 'tz') return 'UTC';
  if (std.startsWith('iso')) return 'Z';
  const form = std.replace(/^num/, '').replace(/TZ$/, '');
  return {
    '': '+0000', Short: '+00', Colon: '+00:00', Seconds: '+000000', ColonSeconds: '+00:00:00',
  }[form];
}

const FORMATTERS = {
  year: (c) => appendInt(Math.abs(c.year) % 100, 2),
  longYear: (c) => appendInt(c.year, 4),
  month: (c) => SHORT_MONTH_NAMES[c.month - 1],
  longMonth: (c) => LONG_MONTH_NAMES[c.month - 1],
  numMonth: (c) => appendInt(c.month, 0),
  zeroMonth: (c) => appendInt(c.month, 2),
  weekDay: (c) => SHORT_DAY_NAMES[c.weekday],
  longWeekDay: (c) => LONG_DAY_NAMES[c.weekday],
  day: (c) => appendInt(c.day, 0),
  underDay: (c) => (c.day < 10 ? ' ' : '') + appendInt(c.day, 0),
  zeroDay: (c) => appendInt(c.day, 2),
  underYearDay: (c) => appendInt(c.yday, 0).padStart(3, ' '),
  zeroYearDay: (c) => appendInt(c.yday, 3),
  hour: (c) => appendInt(c.hour, 2),
  hour12: (c) => appendInt(hour12(c), 0),
  zeroHour12: (c) => appendInt(hour12(c), 2),
  minute: (c) => appendInt(c.minute, 0),
  zeroMinute: (c) => appendInt(c.minute, 2),
  second: (c) => appendInt(c.second, 0),
  zeroSecond: (c) => appendInt(c.second, 2),
  pmUpper: (c) => (c.hour >= 12 ? 'PM' : 'AM'),
  pmLower: (c) => (c.hour >= 12 ? 'pm' : 'am'),
  tz: () => zoneText('tz'),
  frac0: fracText,
  frac9: fracText,
};

for (const std of [
  'isoTZ', 'isoShortTZ', 'isoColonTZ', 'isoSecondsTZ', 'isoColonSecondsTZ',
  'numTZ', 'numShortTZ', 'numColonTZ', 'numSecondsTZ', 'numColonSecondsTZ',
]) {
  FORMATTERS[std] = () => zoneText(std);
}

// Go's Time.Format(layout) in UTC for the instant `ns` (a bigint).
function formatLayout(ns, layout) {
  const civil = civilOf(ns);
  let out = '';
  let rest = layout;
  for (;;) {
    const chunk = nextStdChunk(rest);
    out += chunk.prefix;
    if (chunk.std === null) return out;
    out += FORMATTERS[chunk.std](civil, chunk);
    rest = chunk.suffix;
  }
}

const layoutOf = (text) => NAMED_LAYOUTS[text] ?? text;

defineBuiltin('time.parse_ns', {
  fn: ([layoutArg, valueArg]) => {
    const layout = operandOf('time.parse_ns', 1, layoutArg, 'string');
    const value = operandOf('time.parse_ns', 2, valueArg, 'string');
    const result = parseLayout(layoutOf(layout), value);
    if (result.error !== undefined) throw builtinError('time.parse_ns', result.error);
    if (result.ns < MIN_NS || result.ns > MAX_NS) {
      throw builtinError('time.parse_ns', 'time outside of valid range');
    }
    return num(result.ns);
  },
});

// OPA's tzTime operand: ns, [ns, tz] or [ns, tz, layout], answering {ns, layout}.
function formatOperand(x) {
  const name = 'time.format';
  const either = 'either number (ns) or [number (ns), string (tz)]';
  let count = x;
  let layout = '';
  if (Array.isArray(x)) {
    if (x.length === 0) throw operandTypeError(name, 1, x, either);
    count = operandOf(name, 1, x[0], 'number');
    if (x.length > 1) {
      const tz = operandOf(name, 1, x[1], 'string');
      if (tz !== '' && tz !== 'UTC' && tz !== 'Local') {
        throw builtinError(name, `unknown time zone ${tz}`);
      }
    }
    if (x.length > 2) layout = operandOf(name, 1, x[2], 'string');
  } else if (typeName(x) !== 'number') {
    throw operandTypeError(name, 1, x, either);
  }
  const ns = toBigInt(count);
  if (ns === null || ns < MIN_NS || ns > MAX_NS) throw builtinError(name, 'timestamp too big');
  return { ns, layout: layout === '' ? NAMED_LAYOUTS.RFC3339Nano : layoutOf(layout) };
}

defineBuiltin('time.format', {
  fn: ([x]) => {
    const { ns, layout } = formatOperand(x);
    return formatLayout(ns, layout);
  },
});
