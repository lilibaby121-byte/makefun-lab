// L070-base64-hex: base64/hex builtins. Expected outcomes are OPA v1.23.0's (Go encodings).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, input) => {
  const out = rego({ query: `x := ${expr}`, input });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected, input) => assert.equal(valueOf(expr, input), expected, expr);
const fails = (expr, code, message, input) => {
  assert.throws(() => rego({ query: `x := ${expr}`, input, strict: true }), (err) => {
    assert.equal(err.code, code, expr);
    assert.equal(err.message, message, expr);
    return true;
  });
};

test('base64 encode/decode/is_valid', () => {
  is('base64.encode("hello")', '"aGVsbG8="');
  is('base64.encode("subjects?_d")', '"c3ViamVjdHM/X2Q="');
  is('base64.decode("aGVsbG8=")', '"hello"');
  fails('base64.decode("aGVsbG8")', 'eval_builtin_error',
    'base64.decode: illegal base64 data at input byte 4');
  fails('base64.decode("ab=")', 'eval_builtin_error',
    'base64.decode: illegal base64 data at input byte 3');
  is('base64.is_valid("aGVsbG8=")', 'true');
  is('base64.is_valid("abc")', 'false');
  is('base64.is_valid("aGVsbG8")', 'false');
  is('base64.is_valid("{\\"not\\":\\"base64\\"}")', 'false');
  is('count(base64.decode("2E84ZuPUd7zfvCZSNEchVpDEIj6PL7JfLpIqyxVG16k="))', '30');
});

test('base64url encode/decode', () => {
  is('base64url.encode("hello")', '"aGVsbG8="');
  is('base64url.encode_no_pad("hello")', '"aGVsbG8"');
  is('base64url.decode("aGVsbG8=")', '"hello"');
  is('base64url.decode("aGVsbG8")', '"hello"');
  fails('base64url.decode("a")', 'eval_builtin_error',
    'base64url.decode: illegal base64url string: a');
  fails('base64url.decode("aGVsbG8==")', 'eval_builtin_error',
    'base64url.decode: illegal base64 data at input byte 8');
});

test('hex encode/decode', () => {
  is('hex.encode("lorem ipsum")', '"6c6f72656d20697073756d"');
  is('hex.decode("6c6f72656d20697073756d")', '"lorem ipsum"');
  fails('hex.decode("fghijkl")', 'eval_builtin_error', "hex.decode: encoding/hex: invalid byte: U+0067 'g'");
});

test('a non-string is a type error', () => {
  fails('base64.encode(input)', 'eval_type_error', 'base64.encode: operand 1 must be string but got number', '1');
});
