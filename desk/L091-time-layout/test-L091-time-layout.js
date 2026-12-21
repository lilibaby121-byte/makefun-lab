// L091-time-layout: time.parse_ns and time.format. Expected outcomes are OPA v1.23.0's
// (named layouts mapped to Go's constants, then Go time.Parse / Time.Format in UTC).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (query, input) => {
  const out = rego({ query, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const parse = (layout, value) => valueOf('x := time.parse_ns(input[0], input[1])', [layout, value]);
const format = (input) => valueOf('x := time.format(input)', input);
const fails = (query, input, code, message) => {
  assert.throws(
    () => rego({ query, input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, code, JSON.stringify(input));
      assert.equal(err.message, message, JSON.stringify(input));
      return true;
    });
};
const parseFails = (layout, value, message) =>
  fails('x := time.parse_ns(input[0], input[1])', [layout, value], 'eval_builtin_error',
    `time.parse_ns: ${message}`);

test('parse_ns: layouts, named layouts, zones', () => {
  assert.equal(parse('2006-01-02T15:04:05Z07:00', '2017-06-02T19:00:00-07:00'), '1496455200000000000');
  assert.equal(parse('01/02 03:04:05PM \'06 -0700', '06/02 07:00:00PM \'17 -0700'), '1496455200000000000');
  assert.equal(parse('RFC822Z', '02 Jun 17 19:00 -0700'), '1496455200000000000');
  assert.equal(parse('02 Jan 06 15:04 MST', '02 Jun 17 19:00 UTC'), '1496430000000000000');
  // An unknown abbreviation is a fabricated zone of zero offset.
  assert.equal(parse('02 Jan 06 15:04 MST', '02 Jun 17 19:00 PST'), '1496430000000000000');
  assert.equal(parse('2006-01-02 15:04:05 -0700', '2017-06-02 19:00:00 +0530'), '1496410200000000000');
  assert.equal(parse('2006-01-02', '2020-02-29'), '1582934400000000000');
  assert.equal(parse('002 2006', '060 2020'), '1582934400000000000');
  assert.equal(parse('__2 2006', ' 60 2020'), '1582934400000000000');
  assert.equal(parse('January 2, 2006', 'February 29, 2020'), '1582934400000000000');
  assert.equal(parse('Mon Jan _2 15:04:05 2006', 'Sat Feb 29 00:00:00 2020'), '1582934400000000000');
});

test('parse_ns: fractions, defaults, two-digit years', () => {
  parseFails('15:04:05.000', '00:00:00.123', 'time outside of valid range');
  assert.equal(parse('2006-01-02 15:04:05.000', '2020-01-01 00:00:00.123'), '1577836800123000000');
  assert.equal(parse('2006-01-02 15:04:05', '2020-01-01 00:00:00,5'), '1577836800500000000');
  assert.equal(parse('2006-01-02 15:04:05.999', '2020-01-01 00:00:00'), '1577836800000000000');
  assert.equal(parse('06-01-02', '69-01-02'), '-31449600000000000');
  assert.equal(parse('06-01-02', '68-01-02'), '3092688000000000000');
});

test('parse_ns: Go error words', () => {
  parseFails('2006-01-02', '2020-02-30', 'parsing time "2020-02-30": day out of range');
  parseFails('2006-01-02', '2020-13-01', 'parsing time "2020-13-01": month out of range');
  parseFails('2006-01-02', '2020/01/01',
    'parsing time "2020/01/01" as "2006-01-02": cannot parse "/01/01" as "-"');
  parseFails('2006-01-02', '2020-01-01x', 'parsing time "2020-01-01x": extra text: "x"');
  parseFails('15:04:05', '24:00:00', 'parsing time "24:00:00": hour out of range');
  // Width failure is cannot parse from the element's start; only a value read is range-checked.
  parseFails('2006-01-02', '2017-6-2',
    'parsing time "2017-6-2" as "2006-01-02": cannot parse "6-2" as "01"');
  parseFails('2006-01-02', '2017-06-2',
    'parsing time "2017-06-2" as "2006-01-02": cannot parse "2" as "02"');
  parseFails('2006-01-02', '2017-13-02', 'parsing time "2017-13-02": month out of range');
  parseFails('15:04', '09:0', 'parsing time "09:0" as "15:04": cannot parse "0" as "04"');
  // stdHour ("15") is variable-width in Go: "9:00" parses (year 0, so OPA's ns range rejects).
  parseFails('15:04', '9:00', 'time outside of valid range');
  parseFails('002 2006', '366 2019', 'parsing time "366 2019": day-of-year out of range');
  parseFails('2006-01-02T15:04:05Z07:00', '1677-09-21T00:12:43.145224191-00:00',
    'time outside of valid range');
});

test('format: default, named and reference layouts in UTC', () => {
  assert.equal(format(1496455200000000000), '"2017-06-03T02:00:00Z"');
  assert.equal(valueOf('x := time.format(1496455200123456789)', null), '"2017-06-03T02:00:00.123456789Z"');
  assert.equal(valueOf('x := time.format([1496455200123456789, "UTC", "ANSIC"])', null), '"Sat Jun  3 02:00:00 2017"');
  assert.equal(format([0, '', 'RFC1123']), '"Thu, 01 Jan 1970 00:00:00 UTC"');
  assert.equal(format([0, 'UTC', 'Mon Jan _2 15:04:05.999 2006 MST Z07:00 -0700']),
    '"Thu Jan  1 00:00:00 1970 UTC Z +0000"');
  assert.equal(format([1582977600000000000, 'UTC', 'January Monday 2 3:04:05.000 pm']),
    '"February Saturday 29 12:00:00.000 pm"');
  assert.equal(format([0, 'UTC', '__2 002 06 1 4 5']), '"  1 001 70 1 0 0"');
});

test('format: operand failures', () => {
  fails('x := time.format(input)', 1582977600 * 10e12, 'eval_builtin_error',
    'time.format: timestamp too big');
  fails('x := time.format(input)', 1.5, 'eval_builtin_error', 'time.format: timestamp too big');
  fails('x := time.format(input)', 'x', 'eval_type_error',
    'time.format: operand 1 must be either number (ns) or [number (ns), string (tz)] but got string');
  fails('x := time.parse_ns(input[0], input[1])', [1, 'x'], 'eval_type_error',
    'time.parse_ns: operand 1 must be string but got number');
});

test('format and parse_ns are inverse on a full layout', () => {
  const layout = 'Mon, 02 Jan 2006 15:04:05.999999999 -0700';
  for (const ns of ['0', '1496455200123456789', '-9223372036854775808', '9223372036854775807']) {
    const text = JSON.parse(valueOf(`x := time.format([${ns}, "UTC", input])`, layout));
    assert.equal(parse(layout, text), ns, text);
  }
});
