// L092-time-parts: time.date, time.clock, time.weekday. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/time.go): the operand goes through tzTime (a nanosecond count, or
// [ns, tz], or [ns, tz, layout]; the zone is UTC, the design's cases pass only "UTC" or ""),
// and a count that is not an int64 integer is "timestamp too big". time.date answers Go's
// Time.Date as [year, month, day], time.clock Time.Clock as [hour, minute, second] (no
// nanosecond field), and time.weekday Time.Weekday().String() -- the English name, Sunday
// first in Go's numbering. The calendar is L090's civilOf, not a second conversion.

import { num, toBigInt } from '../core/number.js';
import { builtinError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';
import { civilOf } from './time-rfc3339.js';

const MIN_NS = -(1n << 63n);
const MAX_NS = (1n << 63n) - 1n;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// OPA's tzTime operand: ns, [ns, tz] or [ns, tz, layout], answering the count. Its errors
// always name operand 1, as OPA's tzTime hard-codes the position. Elements past the third
// are ignored, as OPA ignores them.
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

defineBuiltin('time.date', {
  fn: ([x]) => {
    const c = civilOf(tzOperand('time.date', x));
    return [c.year, c.month, c.day].map((n) => num(n));
  },
});

defineBuiltin('time.clock', {
  fn: ([x]) => {
    const c = civilOf(tzOperand('time.clock', x));
    return [c.hour, c.minute, c.second].map((n) => num(n));
  },
});

defineBuiltin('time.weekday', {
  fn: ([x]) => WEEKDAYS[civilOf(tzOperand('time.weekday', x)).weekday],
});
