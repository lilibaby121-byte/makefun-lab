// L094-duration: time.parse_duration_ns. Expected outcomes are OPA v1.23.0's
// (parseExtendedDuration over Go's time.ParseDuration, d/w/y rewritten to hours).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, input) => {
  const out = rego({ query: `x := ${expr}`, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (input, expected) => assert.equal(
  valueOf('time.parse_duration_ns(input)', input), expected, JSON.stringify(input));
const fails = (input, message) => {
  assert.throws(
    () => rego({ query: 'x := time.parse_duration_ns(input)', input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, 'eval_builtin_error', JSON.stringify(input));
      assert.equal(err.message, `time.parse_duration_ns: ${message}`, JSON.stringify(input));
      return true;
    });
};

test('standard units, compound, fractional, signed', () => {
  is('100ms', '100000000');
  is('1h30m', '5400000000000');
  is('1.5h', '5400000000000');
  is('-1h', '-3600000000000');
  is('+1h', '3600000000000');
  is('.5s', '500000000');
  is('5.s', '5000000000');
  is('1µs', '1000');
  is('1μs', '1000');
  is('1us', '1000');
  is('0', '0');
  is('+0', '0');
  is('-0', '0');
  is('0.000000001s', '1');
  is('1.0000000005s', '1000000000');
});

test('extended d, w, y units rewritten to hours', () => {
  is('1d', '86400000000000');
  is('1w', '604800000000000');
  is('1y', '31536000000000000');
  is('1d2h', '93600000000000');
  is('1.5d', '129600000000000');
  is('0.5w', '302400000000000');
  is('2y3d', '63331200000000000');
  is('-1d', '-86400000000000');
  is('.5d', '43200000000000');
  is('1.d', '86400000000000');
  is('0d', '0');
  is('292y', '9208512000000000000');
});

test('int64 range is exact at both ends', () => {
  is('9223372036854775807ns', '9223372036854775807');
  is('-9223372036854775808ns', '-9223372036854775808');
  is('2562047h47m16.854775807s', '9223372036854775807');
  fails('9223372036854775808ns', 'time: invalid duration "9223372036854775808ns"');
  fails('-9223372036854775809ns', 'time: invalid duration "-9223372036854775809ns"');
  fails('9223372036854775807ns1ns', 'time: invalid duration "9223372036854775807ns1ns"');
  fails('300y', 'time: invalid duration "300y"');
});

test('malformed strings keep Go error wording', () => {
  fails('', 'time: invalid duration ""');
  fails('-', 'time: invalid duration "-"');
  fails('1', 'time: missing unit in duration "1"');
  fails('00', 'time: missing unit in duration "00"');
  fails('1x', 'time: unknown unit "x" in duration "1x"');
  fails('1H', 'time: unknown unit "H" in duration "1H"');
  fails('1h ', 'time: unknown unit "h " in duration "1h "');
  fails('1.5.2h', 'time: missing unit in duration "1.5.2h"');
  fails('d', 'time: invalid duration "d"');
  fails('1d2', 'time: invalid duration "1d2"');
  fails('1.2.3d', 'time: invalid duration "1.2.3d"');
  fails('.d', 'time: invalid duration ".d"');
  fails('1x1d', 'time: unknown unit "x" in duration "1x1d"');
  fails('1μsd', 'time: invalid duration "1μsd"');
});

test('a non-string operand is a type error', () => {
  assert.throws(
    () => rego({ query: 'x := time.parse_duration_ns(input)', input: '5', strict: true }),
    (err) => {
      assert.equal(err.code, 'eval_type_error');
      assert.equal(err.message, 'time.parse_duration_ns: operand 1 must be string but got number');
      return true;
    });
});
