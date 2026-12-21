// L075-regex-split: regex.split. Expected outcomes are Go's Regexp.Split(s, -1) as OPA's
// regex.go runs it: substrings between successive non-overlapping matches, empty matches
// abutting a previous match ignored, capture groups never in the answer.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const split = (pattern, text) =>
  valueOf(`regex.split(${JSON.stringify(pattern)}, ${JSON.stringify(text)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('regex.split: separators, anchors, tail pieces', () => {
  assert.equal(split('a', 'banana'), '["b","n","n",""]');
  assert.equal(split('z+', 'pizza'), '["pi","a"]');
  assert.equal(split('^[a-z]+\\[[0-9]+\\]$', ''), '[""]');
  assert.equal(split('^[a-z]+', 'foobar baz'), '[""," baz"]');
  assert.equal(split('[a-z]+$', 'foobar baz'), '["foobar ",""]');
  assert.equal(split('^[a-z]+$', 'foobar baz'), '["foobar baz"]');
  assert.equal(split('^[a-z ]+$', 'foobar baz'), '["",""]');
  assert.equal(split(',', 'a,b,,c,'), '["a","b","","c",""]');
  assert.equal(split('x', 'abc'), '["abc"]');
  assert.equal(split('(a)(b)?', 'xabxax'), '["x","x","x"]');
});

test('regex.split: empty matches and the empty pattern', () => {
  assert.equal(split('', 'abc'), '["a","b","c"]');
  assert.equal(split('', ''), '[]');
  assert.equal(split('x*', 'abc'), '["a","b","c"]');
  assert.equal(split('a*', 'ba'), '["b",""]');
  assert.equal(split('a*', 'abaabaccadaaae'), '["","b","b","c","c","d","e"]');
  assert.equal(split('z*', 'pizza'), '["p","i","a"]');
  assert.equal(split('b*', 'abc'), '["a","c"]');
  assert.equal(split('', 'a😀b'), '["a","😀","b"]');
  assert.equal(split('^', 'ab'), '["ab"]');
  assert.equal(split('$', 'ab'), '["ab"]');
});

test('regex.split: errors in OPA and Go words', () => {
  fails('regex.split("(?=a)", "a")', 'eval_builtin_error',
    'regex.split: error parsing regexp: invalid or unsupported Perl syntax: `(?=`');
  fails('regex.split("[z-a]", "a")', 'eval_builtin_error',
    'regex.split: error parsing regexp: invalid character class range: `z-a`');
  fails('regex.split(data.num, "a")', 'eval_type_error',
    'regex.split: operand 1 must be string but got number', { num: 1 });
  fails('regex.split("a", data.num)', 'eval_type_error',
    'regex.split: operand 2 must be string but got number', { num: 1 });
  assert.equal(valueOf('regex.split("++", "a")'), undefined);
});
