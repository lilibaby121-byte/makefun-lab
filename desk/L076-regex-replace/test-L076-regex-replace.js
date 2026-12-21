// L076-regex-replace: regex.replace. Expected outcomes are Go's ReplaceAllString as OPA's
// regex.go runs it: $name/${name} expansion, $$ a literal $, malformed $ raw, empty
// matches abutting a previous match not replaced again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const replace = (text, pattern, repl) => valueOf(
  `regex.replace(${JSON.stringify(text)}, ${JSON.stringify(pattern)}, ${JSON.stringify(repl)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('regex.replace: groups, names and expansion', () => {
  assert.equal(replace('-wy-wxxy-', 'w(x*)y', '0'), '"-0-0-"');
  assert.equal(replace('foo', '(foo)', '$1$1'), '"foofoo"');
  assert.equal(replace('foo bar', '(\\w+) (\\w+)', '$2 $1'), '"bar foo"');
  assert.equal(replace('foo', 'o+', '[$0]'), '"f[oo]"');
  assert.equal(replace('a1', '(?P<l>[a-z])(?P<d>[0-9])', '$d$l ${d}${l}'), '"1a 1a"');
  assert.equal(replace('ab', '(a)(b)?', '<$2>'), '"<b>"');
  assert.equal(replace('a', '(a)(b)?', '<$2>'), '"<>"');
  assert.equal(replace('a', '(a)', '<$9><$nope><${9}>'), '"<><><>"');
  assert.equal(replace('a', '(a)', '$$1 $$$1 $$$$'), '"$1 $a $$"');
  assert.equal(replace('a', '(a)', '$1x ${1}x $10'), '" ax "');
  assert.equal(replace('a', '(a)', '$01 ${01}'), '" "');
  assert.equal(replace('a', '(a)', '$ $! ${} ${1 ${-1} $\\1'), '"$ $! ${} ${1 ${-1} $\\\\1"');
  assert.equal(replace('x', '(?P<n>x)|(?P<n>y)', '$n'), '"x"');
  assert.equal(replace('y', '(?P<n>x)|(?P<n>y)', '$n'), '"y"');
});

test('regex.replace: empty matches and the walk', () => {
  assert.equal(replace('abc', 'x*', '-'), '"-a-b-c-"');
  assert.equal(replace('ba', 'a*', '-'), '"-b-"');
  assert.equal(replace('', 'x*', '-'), '"-"');
  assert.equal(replace('', '', '-'), '"-"');
  assert.equal(replace('abc', '', '-'), '"-a-b-c-"');
  assert.equal(replace('ab', '$', '-'), '"ab-"');
  assert.equal(replace('ab', '^', '-'), '"-ab"');
  assert.equal(replace('pizza', 'z*', '-'), '"-p-i-a-"');
  assert.equal(replace('a😀b', 'x*', '-'), '"-a-😀-b-"');
  assert.equal(replace('foo', 'x', '-'), '"foo"');
});

test('regex.replace: errors in OPA and Go words', () => {
  fails('regex.replace("a", "(?=a)", "b")', 'eval_builtin_error',
    'regex.replace: error parsing regexp: invalid or unsupported Perl syntax: `(?=`');
  fails('regex.replace("a", "[", "b")', 'eval_builtin_error',
    'regex.replace: error parsing regexp: missing closing ]: `[`');
  fails('regex.replace(data.num, "a", "b")', 'eval_type_error',
    'regex.replace: operand 1 must be string but got number', { num: 1 });
  fails('regex.replace("a", data.num, "b")', 'eval_type_error',
    'regex.replace: operand 2 must be string but got number', { num: 1 });
  fails('regex.replace("a", "a", data.num)', 'eval_type_error',
    'regex.replace: operand 3 must be string but got number', { num: 1 });
  assert.equal(valueOf('regex.replace("foo", "[", "$1")'), undefined);
});
