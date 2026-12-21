// L079-glob: glob.match with delimiters, glob.quote_meta. Expected outcomes
// are OPA's builtinGlobMatch/builtinGlobQuoteMeta over gobwas/glob v1.1.0:
// '*' stops at separators, '**' does not, '?' is one non-separator rune,
// '[...]' a set or range, '{a,b}' alternatives, '\' a literal escape.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const gm = (pattern, delimiters, match) => valueOf(
  `glob.match(${JSON.stringify(pattern)}, ${JSON.stringify(delimiters)}, ${JSON.stringify(match)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('glob.match: wildcards and delimiters', () => {
  assert.equal(gm('*.github.com', ['.'], 'api.github.com'), 'true');
  assert.equal(gm('*.github.com', ['.'], 'api.cdn.github.com'), 'false');
  assert.equal(gm('api.**.com', ['.'], 'api.cdn.github.com'), 'true');
  assert.equal(gm('*', [], 'foo.bar'), 'false'); // [] defaults to ['.']
  assert.equal(gm('*', null, 'foo.bar'), 'true'); // null: no delimiters
  assert.equal(gm('?', null, ''), 'false');
  assert.equal(gm('?at', ['f'], 'fat'), 'false');
  assert.equal(gm('***', ['.'], ''), 'true');
  assert.equal(gm('a/*/b', null, 'a/b'), 'false');
  assert.equal(gm('a/**/b', null, 'a//b'), 'true');
  assert.equal(gm('**/x', null, 'x'), 'false');
  assert.equal(gm('{**/,}x', null, 'x'), 'true');
  assert.equal(gm('*?*', ['.', '/'], 'api.github.com'), 'false');
  assert.equal(gm('', null, ''), 'true');
  assert.equal(gm('', null, 'a'), 'false');
  assert.equal(gm('}', null, '}'), 'true'); // stray } , ] are literals
  assert.equal(gm('a,b', null, 'a,b'), 'true');
  assert.equal(gm('a]b', null, 'a]b'), 'true');
});

test('glob.match: classes, alternatives, escapes', () => {
  assert.equal(gm('[abc]at', [], 'cat'), 'true');
  assert.equal(gm('[!abc]at', [], 'fat'), 'true');
  assert.equal(gm('[a-c]at', [], 'bat'), 'true');
  assert.equal(gm('[!a-c]at', [], 'bat'), 'false');
  assert.equal(gm('[!0-9]', null, ''), 'false');
  assert.equal(gm('[.]', ['.'], '.'), 'true'); // class ignores separators
  assert.equal(gm('[-]', null, '-'), 'true'); // set {-}; [a-] is a range to ']'
  assert.equal(gm('[-a]', null, '-'), 'true');
  assert.equal(gm('[\\]]', null, ']'), 'true');
  assert.equal(gm('{cat,bat,[fr]at}', [], 'rat'), 'true');
  assert.equal(gm('{cat,bat,[fr]at}', [], 'at'), 'false');
  assert.equal(gm('{a,{b,c}}d', null, 'cd'), 'true');
  assert.equal(gm('{,a}', null, ''), 'true');
  assert.equal(gm('\\*', null, '*'), 'true');
  assert.equal(gm('\\*', null, 'a'), 'false');
  assert.equal(gm('a\\{b\\}', null, 'a{b}'), 'true');
});

test('glob.quote_meta', () => {
  const qm = (s) => valueOf(`glob.quote_meta(${JSON.stringify(s)})`);
  assert.equal(qm('*.github.com'), '"\\\\*.github.com"');
  assert.equal(qm('a?b[c]{d}e\\f]g'), '"a\\\\?b\\\\[c\\\\]\\\\{d\\\\}e\\\\\\\\f\\\\]g"');
  assert.equal(qm('a,b!c-d'), '"a,b!c-d"'); // context-only meta stays bare
  assert.equal(qm(''), '""');
});

test('glob.match: syntax and operand errors in gobwas/OPA words', () => {
  const bad = (pattern, message) => fails(
    `glob.match(${JSON.stringify(pattern)}, null, "a")`, 'eval_builtin_error',
    `glob.match: glob: syntax error at ${message}`);
  bad('{a,b', '4: unclosed `{`');
  bad('[a', '2: unexpected end of input');
  bad('[]', '2: could not parse range');
  bad('[!]', '3: could not parse range');
  bad('[z-a]', '5: range hi character is less than lo');
  bad('[a-cx]', '5: expected close range character');
  bad('a\\', '2: trailing backslash');
  bad('[a-]', '4: unexpected end of input'); // range a-] then no close
  // Type errors through data, past the static checker.
  fails('glob.match(data.p, null, "a")', 'eval_type_error',
    'glob.match: operand 1 must be string but got number', { p: 1 });
  fails('glob.match("a", data.d, "a")', 'eval_type_error',
    'glob.match: operand 2 must be one of {array, null} but got string', { d: '.' });
  fails('glob.match("a", data.d, "a")', 'eval_type_error',
    'glob.match: operand 2 must be array of strings but got array containing number',
    { d: [1] });
  fails('glob.match("a", data.d, "a")', 'eval_type_error',
    'glob.match: operand 2 must be array of runes but got array containing string',
    { d: ['..'] });
  fails('glob.match("a", null, data.m)', 'eval_type_error',
    'glob.match: operand 3 must be string but got number', { m: 1 });
  fails('glob.quote_meta(data.p)', 'eval_type_error',
    'glob.quote_meta: operand 1 must be string but got number', { p: 1 });
});
