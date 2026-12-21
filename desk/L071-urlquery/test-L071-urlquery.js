// L071-urlquery: urlquery.encode/decode/encode_object/decode_object. Expected
// outcomes are OPA v1.23.0's (Go net/url QueryEscape/QueryUnescape/ParseQuery).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (expr, input) => rego({ query: `x := ${expr}`, input: JSON.stringify(input) });
const value = (expr, input) => {
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(run(expr, input));
  return m === null ? undefined : JSON.parse(m[1]);
};
const fails = (expr, input, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, input: JSON.stringify(input), strict: true }),
    (err) => err.code === code && err.message === message,
    expr,
  );
};

test('encode: unreserved stand, space is +, the rest %XX uppercase', () => {
  assert.equal(value('urlquery.encode(input)', 'a=b+1'), 'a%3Db%2B1');
  assert.equal(value('urlquery.encode(input)', ''), '');
  assert.equal(value('urlquery.encode(input)', 'Az09-_.~'), 'Az09-_.~');
  assert.equal(value('urlquery.encode(input)', 'a b+c/d?e&f'), 'a+b%2Bc%2Fd%3Fe%26f');
  assert.equal(value('urlquery.encode(input)', '中文'), '%E4%B8%AD%E6%96%87');
  assert.equal(value('urlquery.encode(input)', '!*\'()'), '%21%2A%27%28%29');
});

test('decode: + is space, %XX a byte, bad escapes are Go EscapeError', () => {
  assert.equal(value('urlquery.decode(input)', 'a%3Db%2B1'), 'a=b+1');
  assert.equal(value('urlquery.decode(input)', 'a+b%20c'), 'a b c');
  assert.equal(value('urlquery.decode(input)', '%e4%b8%ad'), '中');
  assert.equal(value('urlquery.decode(input)', '%FF'), '�');
  fails('urlquery.decode(input)', '%zz', 'eval_builtin_error',
    'urlquery.decode: invalid URL escape "%zz"');
  fails('urlquery.decode(input)', 'ab%', 'eval_builtin_error',
    'urlquery.decode: invalid URL escape "%"');
  fails('urlquery.decode(input)', 'ab%2', 'eval_builtin_error',
    'urlquery.decode: invalid URL escape "%2"');
  fails('urlquery.decode(input)', '%2Gabc', 'eval_builtin_error',
    'urlquery.decode: invalid URL escape "%2G"');
});

test('encode_object: sorted keys, arrays and sets repeat, empty emits nothing', () => {
  assert.equal(value('urlquery.encode_object(input)', {}), '');
  assert.equal(value('urlquery.encode_object(input)', { c: 'd', a: 'b' }), 'a=b&c=d');
  assert.equal(value('urlquery.encode_object(input)', { a: ['b+1', 'c+2'] }), 'a=b%2B1&a=c%2B2');
  assert.equal(value('urlquery.encode_object({"a": {"y", "x"}})', null), 'a=x&a=y');
  assert.equal(value('urlquery.encode_object(input)', { a: [], b: 'c' }), 'b=c');
  assert.equal(value('urlquery.encode_object(input)', { 'a b': 'c d' }), 'a+b=c+d');
  fails('urlquery.encode_object(input)', { a: 1 }, 'eval_type_error',
    'urlquery.encode_object: operand 1 values must be string, array[string], or set[string]');
  fails('urlquery.encode_object(input)', { a: ['b', 2] }, 'eval_type_error',
    'urlquery.encode_object: operand 1 values must be string, array[string], or set[string]');
  fails('urlquery.encode_object(input)', 'a=b', 'eval_type_error',
    'urlquery.encode_object: operand 1 must be object but got string');
});

test('decode_object: ParseQuery shape and errors', () => {
  assert.deepEqual(value('urlquery.decode_object(input)', 'a=value_a1&b=value_b&a=value_a2'),
    { a: ['value_a1', 'value_a2'], b: ['value_b'] });
  assert.deepEqual(value('urlquery.decode_object(input)', 'a=value_a1&b'), { a: ['value_a1'], b: [''] });
  assert.deepEqual(value('urlquery.decode_object(input)', ''), {});
  assert.deepEqual(value('urlquery.decode_object(input)', '&&a=1&&'), { a: ['1'] });
  assert.deepEqual(value('urlquery.decode_object(input)', 'a=b=c&x+y=z%20w'), { a: ['b=c'], 'x y': ['z w'] });
  assert.deepEqual(value('urlquery.decode_object(input)', '=v'), { '': ['v'] });
  fails('urlquery.decode_object(input)', 'a=1;b=2', 'eval_builtin_error',
    'urlquery.decode_object: invalid semicolon separator in query');
  fails('urlquery.decode_object(input)', 'a=%zz', 'eval_builtin_error',
    'urlquery.decode_object: invalid URL escape "%zz"');
  // A semicolon error overwrites an earlier escape error, as Go's parseQuery does.
  fails('urlquery.decode_object(input)', 'a=%zz&b=1;c=2', 'eval_builtin_error',
    'urlquery.decode_object: invalid semicolon separator in query');
  fails('urlquery.decode_object(input)', 'a=1;b=2&c=%zz', 'eval_builtin_error',
    'urlquery.decode_object: invalid semicolon separator in query');
});

test('non-string operands are eval_type_error', () => {
  fails('urlquery.encode(input)', 1, 'eval_type_error',
    'urlquery.encode: operand 1 must be string but got number');
  fails('urlquery.decode(input)', null, 'eval_type_error',
    'urlquery.decode: operand 1 must be string but got null');
  fails('urlquery.decode_object(input)', ['a'], 'eval_type_error',
    'urlquery.decode_object: operand 1 must be string but got array');
});
