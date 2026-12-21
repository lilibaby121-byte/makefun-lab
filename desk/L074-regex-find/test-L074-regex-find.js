// L074-regex-find: regex.find_n, regex.find_all_string_submatch_n. Expected outcomes are
// Go's FindAllString / FindAllStringSubmatch as OPA's regex.go runs them: whole match
// first, then capture groups with "" for a group that took no part, at most n matches
// for n >= 0 and all of them for a negative n.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const find = (pattern, text, n) =>
  valueOf(`regex.find_n(${JSON.stringify(pattern)}, ${JSON.stringify(text)}, ${n})`);
const sub = (pattern, text, n) =>
  valueOf(`regex.find_all_string_submatch_n(${JSON.stringify(pattern)}, ${JSON.stringify(text)}, ${n})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('regex.find_n: counts, anchors, no match', () => {
  assert.equal(find('a.', 'paranormal', -1), '["ar","an","al"]');
  assert.equal(find('a.', 'paranormal', 2), '["ar","an"]');
  assert.equal(find('a.', 'paranormal', 0), '[]');
  assert.equal(find('a.', 'paranormal', -100), '["ar","an","al"]');
  assert.equal(find('a.', 'paranormal', 999999999), '["ar","an","al"]');
  assert.equal(find('^a.', 'abacadaeaf', -1), '["ab"]');
  assert.equal(find('.$', 'abacadaeaf', -1), '["f"]');
  assert.equal(find('bork', 'paranormal', -1), '[]');
  assert.equal(find('a', '', -1), '[]');
  assert.equal(find('', '', -1), '[""]');
  assert.equal(find('', 'abc', -1), '["","","",""]');
  assert.equal(find('x*', 'abc', -1), '["","","",""]');
  assert.equal(find('a*', 'ba', -1), '["","a"]');
  assert.equal(find('', 'a😀b', -1), '["","","",""]');
  assert.equal(find('a.', 'aaaa', '2.0'), '["aa","aa"]');
});

test('regex.find_all_string_submatch_n: groups and unmatched groups', () => {
  assert.equal(sub('a(x*)b', '-ab-axb-', -1), '[["ab",""],["axb","x"]]');
  assert.equal(sub('a(x*)b', '-', -1), '[]');
  assert.equal(sub('[^aouiye]([aouiye])([^aouiye])?', 'somestri', -1),
    '[["som","o","m"],["ri","i",""]]');
  assert.equal(sub('(a)|(b)', 'ab', -1), '[["a","a",""],["b","","b"]]');
  assert.equal(sub('(?P<w>[a-z]+)([0-9]*)', 'abc123 def', 1), '[["abc123","abc","123"]]');
  assert.equal(sub('a(.)', 'abac', 0), '[]');
  assert.equal(sub('x*', 'ab', 2), '[[""],[""]]');
});

test('regex.find: errors in OPA and Go words', () => {
  fails('regex.find_n("(?=a)", "a", -1)', 'eval_builtin_error',
    'regex.find_n: error parsing regexp: invalid or unsupported Perl syntax: `(?=`');
  fails('regex.find_all_string_submatch_n("[z-a]", "a", -1)', 'eval_builtin_error',
    'regex.find_all_string_submatch_n: error parsing regexp: invalid character class range: `z-a`');
  fails('regex.find_n(data.num, "a", -1)', 'eval_type_error',
    'regex.find_n: operand 1 must be string but got number', { num: 1 });
  fails('regex.find_n("a", data.num, -1)', 'eval_type_error',
    'regex.find_n: operand 2 must be string but got number', { num: 1 });
  fails('regex.find_n("a", "a", data.str)', 'eval_type_error',
    'regex.find_n: operand 3 must be number but got string', { str: 'x' });
  fails('regex.find_n("a", "a", 1.5)', 'eval_type_error',
    'regex.find_n: operand 3 must be integer number but got floating-point number');
  fails('regex.find_n("a", "a", 1e3)', 'eval_type_error',
    'regex.find_n: operand 3 must be integer number but got floating-point number');
  assert.equal(valueOf('regex.find_n("++", "a", -1)'), undefined);
});
