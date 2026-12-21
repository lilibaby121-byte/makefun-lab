// L092-time-parts: time.date, time.clock and time.weekday. Expected outcomes are OPA
// v1.23.0's (tzTime operands, Go's Time.Date/Clock/Weekday in UTC). Arguments are written
// as query literals so int64 counts keep every digit.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (query, input) => {
  const out = rego(input === undefined ? { query } : { query, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const date = (a) => valueOf(`x := time.date(${a})`);
const clock = (a) => valueOf(`x := time.clock(${a})`);
const weekday = (a) => valueOf(`x := time.weekday(${a})`);
const fails = (query, input, code, message) => {
  assert.throws(
    () => rego({ query, input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, code, query);
      assert.equal(err.message, message, query);
      return true;
    });
};

test('date/clock/weekday: epoch, leap days and the int64 ends', () => {
  assert.equal(date(0), '[1970,1,1]');
  assert.equal(clock(0), '[0,0,0]');
  assert.equal(weekday(0), '"Thursday"');
  // One nanosecond before the epoch is the previous day's last second.
  assert.equal(date(-1), '[1969,12,31]');
  assert.equal(clock(-1), '[23,59,59]');
  assert.equal(weekday(-1), '"Wednesday"');
  // 2024-02-29T12:00:00Z and 1900-03-01 (1900 is not a leap year).
  assert.equal(date('1709208000000000000'), '[2024,2,29]');
  assert.equal(weekday('1709208000000000000'), '"Thursday"');
  assert.equal(date('-2203891200000000000'), '[1900,3,1]');
  // Nanoseconds take no part in clock: 23:59:59.999999999 still reads 59 seconds.
  assert.equal(clock('86399999999999'), '[23,59,59]');
  // The int64 ends themselves: 1677-09-21T00:12:43Z and 2262-04-11T23:47:16Z.
  assert.equal(date('-9223372036854775808'), '[1677,9,21]');
  assert.equal(clock('-9223372036854775808'), '[0,12,43]');
  assert.equal(weekday('-9223372036854775808'), '"Tuesday"');
  assert.equal(date('9223372036854775807'), '[2262,4,11]');
  assert.equal(clock('9223372036854775807'), '[23,47,16]');
  assert.equal(weekday('9223372036854775807'), '"Friday"');
  // A whole-valued float count is an integer count.
  assert.equal(date('0.0'), '[1970,1,1]');
});

test('operand forms: [ns, tz] and [ns, tz, layout] through input', () => {
  // The array form reaches tzTime only through an untyped value (the declared signature
  // is number), so it is exercised through input.
  const via = (fn, input) => valueOf(`x := time.${fn}(input)`, input);
  assert.equal(via('date', [0, '']), '[1970,1,1]');
  assert.equal(via('date', [0, 'UTC']), '[1970,1,1]');
  assert.equal(via('clock', [3600000000000, 'UTC', 'RFC3339']), '[1,0,0]');
  assert.equal(via('weekday', [0, 'UTC', 'ignored', 'extra']), '"Thursday"');
  assert.equal(via('date', [0]), '[1970,1,1]');
});

test('type and range errors in OPA words', () => {
  const either = 'must be either number (ns) or [number (ns), string (tz)]';
  fails('x := time.date(input)', '0', 'eval_type_error', `time.date: operand 1 ${either} but got string`);
  fails('x := time.clock(input)', [], 'eval_type_error', `time.clock: operand 1 ${either} but got array`);
  fails('x := time.weekday(input)', null, 'eval_type_error', `time.weekday: operand 1 ${either} but got null`);
  fails('x := time.date(input)', ['0', 'UTC'], 'eval_type_error',
    'time.date: operand 1 must be number but got string');
  fails('x := time.date(input)', [0, 1], 'eval_type_error',
    'time.date: operand 1 must be string but got number');
  fails('x := time.date(input)', [0, 'UTC', 1], 'eval_type_error',
    'time.date: operand 1 must be string but got number');
  // A fractional or out-of-int64 count is "timestamp too big", never a type error.
  fails('x := time.date(input)', 1.5, 'eval_builtin_error', 'time.date: timestamp too big');
  fails('x := time.clock(input)', 9223372036854775808, 'eval_builtin_error',
    'time.clock: timestamp too big');
  fails('x := time.weekday(input)', -9223372036854775809, 'eval_builtin_error',
    'time.weekday: timestamp too big');
});
