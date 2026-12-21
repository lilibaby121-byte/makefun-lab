// L073-re2: the RE2 engine, regex.match, regex.is_valid. Expected outcomes are Go's regexp (Perl flags)
// as OPA's regex.go runs it: leftmost-first matching, Go's parse error words.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { compileRegex } from '../src/builtins/re2.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const match = (pattern, text) => valueOf(`regex.match(${JSON.stringify(pattern)}, ${JSON.stringify(text)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};
const span = (pattern, text, from) => {
  const hit = compileRegex(pattern).exec(text, from);
  return hit === null ? null : [hit.start, hit.end, ...hit.groups];
};

test('regex.match and regex.is_valid through rego()', () => {
  assert.equal(match('^[a-z]+\\[[0-9]+\\]$', 'foo[1]'), 'true');
  assert.equal(match('^$', ''), 'true');
  assert.equal(match('', 'abc'), 'true');
  assert.equal(match('a$', 'a\n'), 'false');
  assert.equal(match('(?m)a$', 'a\nb'), 'true');
  assert.equal(valueOf('regex.is_valid(".+")'), 'true');
  assert.equal(valueOf('regex.is_valid("++")'), 'false');
  assert.equal(valueOf('regex.is_valid(data.num)', { num: 10 }), 'false');
  fails('regex.match("(?=a)", "a")', 'eval_builtin_error',
    'regex.match: error parsing regexp: invalid or unsupported Perl syntax: `(?=`');
  fails('regex.match(data.num, "a")', 'eval_type_error', 'regex.match: operand 1 must be string but got number', { num: 1 });
  fails('regex.match("a", data.num)', 'eval_type_error', 'regex.match: operand 2 must be string but got number', { num: 1 });
});

test('exec: leftmost-first, lazy, captures, names, from', () => {
  assert.deepEqual(span('(a|ab)(c|bcd)(d*)', 'abcd'), [0, 4, [0, 1], [1, 4], [4, 4]]);
  assert.deepEqual(span('(a+?)(a+)', 'aaa'), [0, 3, [0, 1], [1, 3]]);
  assert.deepEqual(span('(?P<x>a)(b)?', 'a'), [0, 1, [0, 1], null]);
  assert.deepEqual(compileRegex('(?P<x>a)(?<y>b)').names, ['x', 'y']);
  assert.equal(compileRegex('(a)(b)').groupCount, 2);
  assert.deepEqual(span('a+', 'baaa', 2), [2, 4]);
  assert.deepEqual(span('^a', 'ba', 1), null);
  assert.deepEqual(span('x*', 'abc', 1), [1, 1]);
});

test('exec: anchors, classes, flags, unicode', () => {
  assert.deepEqual(span('\\bfoo\\b', 'a foo!'), [2, 5]);
  assert.deepEqual(span('[[:^alpha:]]+', 'ab12'), [2, 4]);
  assert.deepEqual(span('\\p{Greek}+', 'abαβ'), [2, 4]);
  assert.deepEqual(span('(?i)[k]', '\u212a'), [0, 1]);
  assert.deepEqual(span('(?U)a+', 'aaa'), [0, 1]);
  assert.deepEqual(span('\\Qa+b\\E', 'xa+by'), [1, 4]);
  assert.deepEqual(span('a{2,3}?', 'aaaa'), [0, 2]);
});

test('parse errors in Go words', () => {
  const bad = (pattern, message) => assert.throws(() => compileRegex(pattern),
    (err) => err.message === `error parsing regexp: ${message}`);
  bad('a++', 'invalid nested repetition operator: `++`');
  bad('\\1', 'invalid escape sequence: `\\1`');
  bad('[z-a]', 'invalid character class range: `z-a`');
  bad('\\p{Foo}', 'invalid character class range: `\\p{Foo}`');
  bad('a{1001}', 'invalid repeat count: `{1001}`');
  bad('(a', 'missing closing ): `(a`');
  bad('a\\', 'trailing backslash at end of expression: ``');
});
