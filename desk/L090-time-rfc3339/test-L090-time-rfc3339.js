// L090-time-rfc3339: time.parse_rfc3339_ns. Expected outcomes are OPA v1.23.0's
// (Go time.Parse(time.RFC3339, s), generic-parser fallback included, int64-ns range check after).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { civilOf } from '../src/builtins/time-rfc3339.js';

const valueOf = (input) => {
  const out = rego({ query: 'x := time.parse_rfc3339_ns(input)', input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (input, expected) => assert.equal(valueOf(input), expected, JSON.stringify(input));
const fails = (input, message) => {
  assert.throws(
    () => rego({ query: 'x := time.parse_rfc3339_ns(input)', input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, 'eval_builtin_error', JSON.stringify(input));
      assert.equal(err.message, `time.parse_rfc3339_ns: ${message}`, JSON.stringify(input));
      return true;
    });
};
const L = '2006-01-02T15:04:05Z07:00';
const cannot = (s, rest, elem) =>
  `parsing time "${s}" as "${L}": cannot parse "${rest}" as "${elem}"`;

test('valid instants, zones converted to UTC', () => {
  is('1970-01-01T00:00:00Z', '0');
  is('1970-01-01T00:00:00-00:00', '0');
  is('2017-06-02T19:00:00-07:00', '1496455200000000000');
  is('2020-06-01T12:00:00-05:30', '1591032600000000000');
  is('2020-02-29T12:00:00Z', '1582977600000000000');
  is('1677-09-21T00:12:43.145224192-00:00', '-9223372036854775808');
  is('2262-04-11T23:47:16.854775807-00:00', '9223372036854775807');
});

test('generic-parser acceptances past the strict fast path', () => {
  is('2020-01-01T1:00:00Z', '1577840400000000000');
  is('2020-01-01T00:00:00,5Z', '1577836800500000000');
  is('2020-01-01T00:00:00.1234567899Z', '1577836800123456789');
  is('2020-01-02T00:00:00+24:00', '1577836800000000000');
  is('2020-01-01T00:00:00+23:60', '1577750400000000000');
});

test('cannot parse, in Go words', () => {
  fails('', cannot('', '', '2006'));
  fails('2020-01-01 00:00:00Z', cannot('2020-01-01 00:00:00Z', ' 00:00:00Z', 'T'));
  fails('2020-01-01t00:00:00Z', cannot('2020-01-01t00:00:00Z', 't00:00:00Z', 'T'));
  fails('2020-01-01T00:00:00z', cannot('2020-01-01T00:00:00z', 'z', 'Z07:00'));
  fails('2020-01-01T00:00:00', cannot('2020-01-01T00:00:00', '', 'Z07:00'));
  fails('2020-1-01T00:00:00Z', cannot('2020-1-01T00:00:00Z', '1-01T00:00:00Z', '01'));
  fails('2020-01-01T00:00:00.Z', cannot('2020-01-01T00:00:00.Z', '.Z', 'Z07:00'));
  fails('2020-01-01T00:00:00+0800', cannot('2020-01-01T00:00:00+0800', '+0800', 'Z07:00'));
});

test('range and extra text, in Go words', () => {
  fails('2020-13-01T00:00:00Z', 'parsing time "2020-13-01T00:00:00Z": month out of range');
  fails('2020-00-01T00:00:00Z', 'parsing time "2020-00-01T00:00:00Z": month out of range');
  fails('2019-02-29T00:00:00Z', 'parsing time "2019-02-29T00:00:00Z": day out of range');
  fails('2020-04-31T00:00:00Z', 'parsing time "2020-04-31T00:00:00Z": day out of range');
  fails('2020-01-01T24:00:00Z', 'parsing time "2020-01-01T24:00:00Z": hour out of range');
  fails('2020-01-01T00:60:00Z', 'parsing time "2020-01-01T00:60:00Z": minute out of range');
  fails('2020-01-01T00:00:60Z', 'parsing time "2020-01-01T00:00:60Z": second out of range');
  fails('2020-01-01T00:00:00+25:00',
    'parsing time "2020-01-01T00:00:00+25:00": time zone offset hour out of range');
  fails('2020-01-01T00:00:00+23:61',
    'parsing time "2020-01-01T00:00:00+23:61": time zone offset minute out of range');
  fails('2020-01-01T00:00:00Z ', 'parsing time "2020-01-01T00:00:00Z ": extra text: " "');
  fails('0001-01-01T00:00:00Z', 'time outside of valid range');
  fails('9999-12-31T23:59:59Z', 'time outside of valid range');
  fails('2262-04-11T23:47:16.854775808-00:00', 'time outside of valid range');
  fails('1677-09-21T00:12:43.145224191-00:00', 'time outside of valid range');
});

test('civilOf', () => {
  assert.deepEqual(civilOf(0n), {
    year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0, nanos: 0, weekday: 4, yday: 1,
  });
  assert.deepEqual(civilOf(1582977600123456789n), {
    year: 2020, month: 2, day: 29, hour: 12, minute: 0, second: 0, nanos: 123456789,
    weekday: 6, yday: 60,
  });
  assert.deepEqual(civilOf(-1n), {
    year: 1969, month: 12, day: 31, hour: 23, minute: 59, second: 59, nanos: 999999999,
    weekday: 3, yday: 365,
  });
});
