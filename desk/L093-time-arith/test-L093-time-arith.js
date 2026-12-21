// L093-time-arith: time.add_date and time.diff. Expected outcomes are OPA v1.23.0's
// (tzTime operands, Go's Time.AddDate normalisation, field-wise absolute diff in UTC).
// Arguments are written as query literals so int64 counts keep every digit.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (query) => {
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(rego({ query }));
  return m === null ? undefined : m[1];
};
const addDate = (a, y, m, d) => valueOf(`x := time.add_date(${a}, ${y}, ${m}, ${d})`);
const diff = (a, b) => valueOf(`x := time.diff(${a}, ${b})`);
const fails = (query, code, message) => {
  assert.throws(
    () => rego({ query, strict: true }),
    (err) => {
      assert.equal(err.code, code, query);
      assert.equal(err.message, message, query);
      return true;
    });
};
const addFails = (a, y, m, d, code, message) =>
  fails(`x := time.add_date(${a}, ${y}, ${m}, ${d})`, code, message);

test('add_date: Go normalisation rolls overflow forward, never clamps', () => {
  // 2023-01-31T10:20:30.123456789Z + 1 month = 2023-03-03, clock and nanos kept.
  assert.equal(addDate('1675160430123456789', 0, 1, 0), '1677838830123456789');
  // 2024-01-31 + 1 month = 2024-03-02 (leap February); 2024-02-29 + 1 year = 2025-03-01.
  assert.equal(addDate('1706659200000000000', 0, 1, 0), '1709337600000000000');
  assert.equal(addDate('1709164800000000000', 1, 0, 0), '1740787200000000000');
  // 2023-05-31 + 1 month = 2023-07-01.
  assert.equal(addDate('1685491200000000000', 0, 1, 0), '1688169600000000000');
  // Negative fields normalise the same way: 2023-03-31 - 1 month = 2023-03-03.
  assert.equal(addDate('1680220800000000000', 0, -1, 0), '1677801600000000000');
  assert.equal(addDate(0, 0, 0, -1), '-86400000000000');
  assert.equal(addDate(0, -1, 0, 0), '-31536000000000000');
  assert.equal(addDate(0, 0, 13, 0), '34214400000000000');
});

test('add_date: operand forms and range', () => {
  // The array form reaches tzTime only through an untyped value (the declared signature is
  // number), so it is exercised through input.
  const viaInput = (input) => {
    const out = rego({
      query: 'x := time.add_date(input[0], input[1], input[2], input[3])',
      input: JSON.stringify(input),
    });
    return /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out)[1];
  };
  assert.equal(viaInput([[0, 'UTC'], 1, 0, 0]), '31536000000000000');
  assert.equal(viaInput([[0, '', 'RFC3339'], 0, 0, 1]), '86400000000000');
  assert.equal(addDate(0, '1.0', 0, 0), '31536000000000000');
  // int64 ends themselves are reachable, one step past them is not.
  assert.equal(addDate('-9223372036854775808', 0, 0, 0), '-9223372036854775808');
  assert.equal(addDate('9223372036854775807', 0, 0, 0), '9223372036854775807');
  addFails(0, 2262, 1, 1, 'eval_builtin_error', 'time.add_date: time outside of valid range');
  addFails('-9223372036854775808', 0, 0, -1, 'eval_builtin_error',
    'time.add_date: time outside of valid range');
  addFails(0, 0, 0, 100000000, 'eval_builtin_error',
    'time.add_date: time outside of valid range');
});

test('add_date: type errors in OPA words', () => {
  addFails(0, '1.5', 0, 0, 'eval_type_error',
    'time.add_date: operand 2 must be integer number but got floating-point number');
  addFails(0, 0, 0, '0.5', 'eval_type_error',
    'time.add_date: operand 4 must be integer number but got floating-point number');
  // Through input, so the compiler's own type check does not fire first.
  const viaInput = (input, message) => assert.throws(
    () => rego({
      query: 'x := time.add_date(input[0], input[1], input[2], input[3])',
      input: JSON.stringify(input),
      strict: true,
    }),
    (err) => err.code === 'eval_type_error' && err.message === message);
  viaInput([0, '1', 0, 0], 'time.add_date: operand 2 must be number but got string');
  viaInput(['0', 0, 0, 0],
    'time.add_date: operand 1 must be either number (ns) or [number (ns), string (tz)] but got string');
  viaInput([[], 0, 0, 0],
    'time.add_date: operand 1 must be either number (ns) or [number (ns), string (tz)] but got array');
  addFails('1.5', 0, 0, 0, 'eval_builtin_error', 'time.add_date: timestamp too big');
});

test('diff: absolute field-wise difference, nanoseconds ignored', () => {
  assert.equal(diff(0, 0), '[0,0,0,0,0,0]');
  assert.equal(diff(0, '86400000000000'), '[0,0,1,0,0,0]');
  assert.equal(diff('86400000000000', 0), '[0,0,1,0,0,0]');
  assert.equal(diff('1000000000', 0), '[0,0,0,0,0,1]');
  assert.equal(diff(0, '999999999'), '[0,0,0,0,0,0]');
  // 2023-12-31T23:59:59Z to 2024-01-01T00:00:00Z borrows through every field.
  assert.equal(diff('1704067199000000000', '1704067200000000000'), '[0,0,0,0,0,1]');
  // 2023-01-31 to 2023-03-01: day borrows January's 31 days, leaving one month and one day.
  assert.equal(diff('1675123200000000000', '1677628800000000000'), '[0,1,1,0,0,0]');
  // 2024-02-29 to 2025-02-28: eleven months and twenty-eight days by the same borrowing.
  assert.equal(diff('1709164800000000000', '1740700800000000000'), '[0,11,28,0,0,0]');
  assert.equal(diff('[0, "UTC"]', '3600000000000'), '[0,0,0,1,0,0]');
});
