// L078-regex-globs: regex.globs_match. Expected outcomes are OPA's
// builtinGlobsMatch over gintersect.NonEmpty (glob-intersection v0.2.0): a
// glob subset of literals, '.', '[...]' sets, '+'/'*' flags and '\' escapes,
// intersected by that library's trim-and-walk algorithm, quirks included.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const gm = (a, b) => valueOf(`regex.globs_match(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('regex.globs_match: intersection of the glob subset', () => {
  assert.equal(gm('a.a.[0-9]+z', '.b.b2359825792*594823z'), 'true');
  assert.equal(gm('[a-z]+', '[0-9]*'), 'false');
  assert.equal(gm('b.*', 'bar'), 'true');
  assert.equal(gm('[a-c]+', '[b-d]*'), 'true');
  assert.equal(gm('a*b', 'b'), 'true');
  assert.equal(gm('a+b', 'ab'), 'true');
  assert.equal(gm('a+b', 'b'), 'false');
  assert.equal(gm('.*x', 'yx'), 'true');
  assert.equal(gm('^a$', '^a$'), 'true');
  assert.equal(gm('a?', 'a?'), 'true');
  assert.equal(gm('\\.', '.'), 'true');
  assert.equal(gm('\\.', 'a'), 'false');
  assert.equal(gm('[\\]]', '\\]'), 'true');
  assert.equal(gm('', ''), 'true');
  assert.equal(gm('', 'a'), 'false');
  assert.equal(gm('a*', ''), 'false');
  assert.equal(gm('a*', 'b*'), 'false');
  assert.equal(gm('[]', '.'), 'true');
  assert.equal(gm('[]', 'a'), 'false');
  assert.equal(gm('[]', '[]'), 'false');
});

test('regex.globs_match: errors in gintersect words', () => {
  const bad = (a, message) => fails(
    `regex.globs_match(${JSON.stringify(a)}, "a")`, 'eval_builtin_error',
    `regex.globs_match: ${message}: the input provided is invalid`);
  bad('pqrs]', "input:pqrs], pos:5, set-close ']' with no preceding '['");
  bad('*.foo.com', "input:*.foo.com, pos:1, flag '*' must be preceded by a non-flag");
  bad('a**', "input:a**, pos:3, flag '*' must be preceded by a non-flag");
  bad('[-a]', "input:[-a], pos:2, range character '-' must be preceded by a Unicode character");
  bad('[a-]', "input:[a-], pos:3, range character '-' must be followed by a Unicode character");
  bad('[a-]]', "input:[a-]], pos:4, range character '-' cannot be followed by a special symbol");
  bad('[z-a]', "input:[z-a], pos:4, range is out of order: 'a' comes before 'z' in Unicode");
  bad('[a', 'input:[a, pos:2, found [ without matching ]');
  bad('a\\', 'input:a\\, pos:1, input ends with a \\ (escape) character');
  fails('regex.globs_match(data.x, "a")', 'eval_type_error',
    'regex.globs_match: operand 1 must be string but got number', { x: 1 });
  fails('regex.globs_match("a", data.x)', 'eval_type_error',
    'regex.globs_match: operand 2 must be string but got boolean', { x: true });
});
