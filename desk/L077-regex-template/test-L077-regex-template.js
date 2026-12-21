// L077-regex-template: regex.template_match. Expected outcomes are OPA's
// builtinRegexMatchTemplate + generateRegexTemplate: literal stretches quoted,
// delimited stretches captured groups of their own regexp, the whole anchored.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const tm = (tpl, val, start = '{', end = '}') =>
  valueOf(`regex.template_match(${JSON.stringify(tpl)}, ${JSON.stringify(val)}, ${JSON.stringify(start)}, ${JSON.stringify(end)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('regex.template_match: wildcards, literals, anchoring', () => {
  assert.equal(tm('urn:foo:{.*}', 'urn:foo:bar:baz'), 'true');
  assert.equal(tm('urn:foo:<.*>', 'urn:foo:bar:baz', '<', '>'), 'true');
  assert.equal(tm('urn:foo:{.*}', 'xurn:foo:bar'), 'false');
  assert.equal(tm('urn:foo:{.*}', 'urn:foo:bar\n'), 'false');
  assert.equal(tm('a.c', 'a.c'), 'true');
  assert.equal(tm('a.c', 'abc'), 'false');
  assert.equal(tm('a+b', 'a+b'), 'true');
  assert.equal(tm('{[0-9]+}', '123'), 'true');
  assert.equal(tm('{[0-9]+}', '12a'), 'false');
  assert.equal(tm('foo:{[0-9]{2,3}}:bar', 'foo:42:bar'), 'true');
  assert.equal(tm('foo:{[0-9]{2,3}}:bar', 'foo:4:bar'), 'false');
  assert.equal(tm('{}', ''), 'true');
  assert.equal(tm('', ''), 'true');
  assert.equal(tm('', 'a'), 'false');
  assert.equal(tm('{{.*}}', '{abc}'), 'true');
  assert.equal(tm('{a|b}{c|d}', 'bc'), 'true');
  assert.equal(tm('{(?i)abc}def', 'ABCdef'), 'true');
  assert.equal(tm('{(?i)abc}def', 'ABCDEF'), 'false');
});

test('regex.template_match: errors in OPA and Go words', () => {
  fails('regex.template_match("a{b", "ab", "{", "}")', 'eval_builtin_error',
    'regex.template_match: unbalanced braces in "a{b"');
  fails('regex.template_match("a}b", "ab", "{", "}")', 'eval_builtin_error',
    'regex.template_match: unbalanced braces in "a}b"');
  fails('regex.template_match("{[z-a]}", "x", "{", "}")', 'eval_builtin_error',
    'regex.template_match: error parsing regexp: invalid character class range: `z-a`');
  fails('regex.template_match("a", "a", "{{", "}")', 'eval_builtin_error',
    'regex.template_match: start delimiter has to be exactly one character long but is 2 long');
  fails('regex.template_match("a", "a", "{", "}}")', 'eval_builtin_error',
    'regex.template_match: end delimiter has to be exactly one character long but is 1 long');
  fails('regex.template_match(data.x, "a", "{", "}")', 'eval_type_error',
    'regex.template_match: operand 1 must be string but got number', { x: 1 });
  fails('regex.template_match("a", "a", "{", data.x)', 'eval_type_error',
    'regex.template_match: operand 4 must be string but got number', { x: 1 });
});
