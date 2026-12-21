// L081-semver: semver.is_valid, semver.compare. Expected outcomes are OPA
// v1.23.0's (v1/topdown/semver.go over internal/semver): strict SemVer
// 2.0.0 with a single leading "v" trimmed.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, input) => {
  const out = rego(input === undefined
    ? { query: `x := ${expr}` }
    : { query: `x := ${expr}`, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected, input) => assert.equal(valueOf(expr, input), expected, expr);
const valid = (s, expected) => is(`semver.is_valid(${JSON.stringify(s)})`, String(expected));
const cmp = (a, b, expected) => is(
  `semver.compare(${JSON.stringify(a)}, ${JSON.stringify(b)})`, String(expected),
);
const fails = (expr, input, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    },
  );
};

test('is_valid: strict shape, one leading v, int64 core', () => {
  for (const s of ['0.0.0', '1.2.3', 'v1.2.3', '1.2.3-alpha.1', '1.2.3-0a', '1.2.3-x-y-z.-',
    '1.2.3+01', '1.2.3+build.01-x', '9223372036854775807.0.0', '1.2.3-99999999999999999999']) {
    valid(s, true);
  }
  for (const s of ['', '1', '1.2', '1.2.3.4', 'V1.2.3', 'vv1.2.3', 'v', '01.2.3', '1.02.3',
    '1.2.03', '1.2.3-01', '1.2.3-alpha.01', '1.2.3-', '1.2.3+', '1.2.3-alpha..1', '1.2.3-alpha_1',
    '1.2.3+b+c', ' 1.2.3', '1.2.3 ', '9223372036854775808.0.0', 'a.b.c', '-1.2.3', '1.-2.3']) {
    valid(s, false);
  }
  is('semver.is_valid(input)', 'false', 1);
  is('semver.is_valid(input)', 'false', null);
  is('semver.is_valid(input)', 'false', ['1.2.3']);
});

test('compare: core, pre-release precedence, metadata ignored', () => {
  cmp('1.0.0', '2.0.0', -1);
  cmp('2.0.0', '1.0.0', 1);
  cmp('1.0.0', '1.0.0', 0);
  cmp('v1.2.3', '1.2.3', 0);
  cmp('1.2.3+01', '1.2.3+2', 0);
  cmp('1.2.3-alpha+001', '1.2.3-alpha', 0);
  // The spec item 11 chain.
  const chain = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta',
    '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0'];
  for (let i = 0; i + 1 < chain.length; i += 1) {
    cmp(chain[i], chain[i + 1], -1);
    cmp(chain[i + 1], chain[i], 1);
  }
  cmp('1.2.3-0', '1.2.3-1', -1);
  cmp('1.2.3-2', '1.2.3-10', -1);
  cmp('1.2.3-1', '1.2.3-alpha', -1);
  // A numeric identifier past int64 clamps, so two of them tie and the
  // next identifier decides.
  cmp('1.2.3-99999999999999999999.1', '1.2.3-88888888888888888888.2', -1);
});

test('compare errors: type first, then operand 1 before operand 2', () => {
  fails('semver.compare(input, "1.0.0")', 1, 'eval_type_error',
    'semver.compare: operand 1 must be string but got number');
  fails('semver.compare("1.0.0", input)', null, 'eval_type_error',
    'semver.compare: operand 2 must be string but got null');
  fails('semver.compare("1", "1.0.0")', undefined, 'eval_builtin_error',
    'semver.compare: operand 1: string "1" is not a valid SemVer');
  fails('semver.compare("1.0.0", "1")', undefined, 'eval_builtin_error',
    'semver.compare: operand 2: string "1" is not a valid SemVer');
  fails('semver.compare("1.02.3", "also bad")', undefined, 'eval_builtin_error',
    'semver.compare: operand 1: string "1.02.3" is not a valid SemVer');
  fails('semver.compare(input, "1.0.0")', 'a"b', 'eval_builtin_error',
    'semver.compare: operand 1: string "a\\"b" is not a valid SemVer');
});
