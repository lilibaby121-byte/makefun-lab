// L080-units: units.parse / units.parse_bytes. Expected outcomes are OPA v1.23.0's
// (v1/topdown/parse_units.go and parse_bytes.go over extractNumAndUnit).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (expr, input) => rego({ query: `x := ${expr}`, input: JSON.stringify(input) });
const text = (expr, input) => {
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(run(expr, input));
  return m === null ? undefined : m[1];
};
const value = (expr, input) => JSON.parse(text(expr, input));
const fails = (expr, input, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, input: JSON.stringify(input), strict: true }),
    (err) => err.code === code && err.message === message,
    expr,
  );
};

test('parse: decimal and binary units, m apart from M', () => {
  assert.equal(value('units.parse(input)', '500m'), 0.5);
  assert.equal(value('units.parse(input)', '100M'), 100000000);
  assert.equal(value('units.parse(input)', '100mi'), 104857600);
  assert.equal(value('units.parse(input)', '100MI'), 104857600);
  assert.equal(value('units.parse(input)', '10KI'), 10240);
  assert.equal(text('units.parse(input)', '5E'), '5000000000000000000');
  assert.equal(value('units.parse(input)', '-3.5E2m'), -0.35);
  assert.equal(value('units.parse(input)', '"100TI"'), 109951162777600);
  assert.equal(value('units.parse(input)', '+.5K'), 500);
  assert.equal(value('units.parse(input)', '5.'), 5);
});

test('parse: exact rational, FloatString(10) text for non-integers', () => {
  assert.equal(text('units.parse(input)', '1.1Ki'), '1126.4000000000');
  assert.equal(text('units.parse(input)', '500m'), '0.5000000000');
  assert.equal(text('units.parse(input)', '1G'), '1000000000');
  assert.equal(text('units.parse(input)', '0.00000000005'), '0.0000000001');
  assert.equal(text('units.parse(input)', '-0.00000000001'), '-0.0000000000');
  assert.equal(text('units.parse(input)', '1e-30000'), '0.0000000000');
  assert.equal(text('units.parse(input)', '123456789123456789K'), '123456789123456789000');
});

test('parse_bytes: integer bytes, optional b, m is mega, truncation', () => {
  assert.equal(value('units.parse_bytes(input)', '1KB'), 1000);
  assert.equal(value('units.parse_bytes(input)', '1.1KiB'), 1126);
  assert.equal(value('units.parse_bytes(input)', '100m'), 100000000);
  assert.equal(value('units.parse_bytes(input)', '2Mi'), 2097152);
  assert.equal(value('units.parse_bytes(input)', '-1.9KB'), -1900);
  assert.equal(value('units.parse_bytes(input)', '0.5'), 0);
  assert.equal(value('units.parse_bytes(input)', '"100TIB"'), 109951162777600);
  assert.equal(value('units.parse_bytes(input)', '1e3KB'), 1000000);
});

test('errors: spaces, no amount, unknown unit before bad amount, exponent', () => {
  fails('units.parse(input)', '100 k', 'eval_builtin_error',
    'units.parse: spaces not allowed in resource strings');
  fails('units.parse(input)', 'foo', 'eval_builtin_error', 'units.parse: no amount provided');
  fails('units.parse(input)', '', 'eval_builtin_error', 'units.parse: no amount provided');
  fails('units.parse(input)', '1foo', 'eval_builtin_error', 'units.parse: unit foo not recognized');
  fails('units.parse(input)', '1KB', 'eval_builtin_error', 'units.parse: unit Kb not recognized');
  fails('units.parse(input)', '0.0.0', 'eval_builtin_error',
    'units.parse: could not parse amount to a number');
  fails('units.parse(input)', '5e+', 'eval_builtin_error',
    'units.parse: could not parse amount to a number');
  fails('units.parse(input)', '1e0000001', 'eval_builtin_error', 'units.parse: exponent too large');
  fails('units.parse(input)', '1e999999', 'eval_builtin_error', 'units.parse: exponent too large');
  fails('units.parse_bytes(input)', 'GB', 'eval_builtin_error',
    'units.parse_bytes: no byte amount provided');
  fails('units.parse_bytes(input)', '1foo', 'eval_builtin_error',
    'units.parse_bytes: byte unit foo not recognized');
  fails('units.parse_bytes(input)', '.5.2', 'eval_builtin_error',
    'units.parse_bytes: could not parse byte amount to a number');
  fails('units.parse_bytes(input)', '1e-999999KB', 'eval_builtin_error',
    'units.parse_bytes: exponent too large');
});

test('type errors', () => {
  fails('units.parse(input)', 5, 'eval_type_error',
    'units.parse: operand 1 must be string but got number');
  fails('units.parse_bytes(input)', null, 'eval_type_error',
    'units.parse_bytes: operand 1 must be string but got null');
});
