// L087-hmac: crypto.hmac.md5/sha1/sha256/sha512, crypto.hmac.equal. Expected outcomes are
// OPA v1.23.0's (Go crypto/hmac over the strings' UTF-8 bytes; equal compares raw bytes).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { hmac } from '../src/builtins/hmac.js';

const valueOf = (expr, input) => {
  const out = rego(input === undefined
    ? { query: `x := ${expr}` }
    : { query: `x := ${expr}`, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected, input) => assert.equal(valueOf(expr, input), expected, expr);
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
const hex = (alg, key, message) => [...hmac(alg, key, message)]
  .map((b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (s) => [...s].map((c) => c.charCodeAt(0));

test('message first, key second; lowercase hex', () => {
  is('crypto.hmac.md5("foo", "bar")', '"31b6db9e5eb4addb42f1a6ca07367adc"');
  is('crypto.hmac.sha1("foo", "bar")', '"85d155c55ed286a300bd1cf124de08d87e914f3a"');
  is('crypto.hmac.sha256("foo", "bar")',
    '"147933218aaabc0b8b10a2b3a5c34684c8d94341bcf10a4736dc7270f7741851"');
  is('crypto.hmac.sha512("foo", "bar")',
    '"24257d7210582a65c731ec55159c8184cc24c02489453e58587f71f44c23a2d61b4b72154a89d17b2d49448a8452ea066f4fc56a2bcead45c088572ffccdb3d8"');
  is('crypto.hmac.sha256("", "")',
    '"b613679a0814d9ec772f95d778c35fc5ff1697c493715653c6c712144292c5ad"');
  is('crypto.hmac.sha512("", "")',
    '"b936cee86c9f87aa5d3c6f2e84cb5a4239a5fe50480a6ec66b70ab5b1f4ac6730c6c515421b327ec1d69402e53dfb49ad7381eb067b338fd7b0cb22247225d47"');
});

test('RFC 4231 / reference vectors over raw bytes, incl. long and empty keys', () => {
  const hiThere = bytes('Hi There');
  assert.equal(hex('sha256', new Array(20).fill(0x0b), hiThere),
    'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
  assert.equal(hex('sha512', new Array(20).fill(0x0b), hiThere),
    '87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854');
  assert.equal(hex('sha384', new Array(20).fill(0x0b), hiThere),
    'afd03944d84895626b0825f4ab46907f15f9dadbe4101ec682aa034c7cebc59cfaea9ea9076ede7f4af152e8b2fa9cb6');
  const jefe = bytes('Jefe');
  const want = bytes('what do ya want for nothing?');
  assert.equal(hex('md5', jefe, want), '750c783e6ab0b503eaa86e310a5db738');
  assert.equal(hex('sha1', jefe, want), 'effcdf6ae5eb2fa2d27416d5f184df9c259a7c79');
  assert.equal(hex('sha256', jefe, want),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  // Key longer than the block size (131 > 64 and > 128): hashed first.
  const longKey = new Array(131).fill(0xaa);
  const longMsg = bytes('Test Using Larger Than Block-Size Key - Hash Key First');
  assert.equal(hex('sha256', longKey, longMsg),
    '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54');
  assert.equal(hex('sha512', longKey, longMsg),
    '80b24263c7c1a3ebb71493c1dd7be8b49b46d1f41b4aeec1121b013783f8f3526b56d037e05f2598bd0fd2215d6a1e5295e64f73f63f0aec8b915a985d786598');
  assert.equal(hex('md5', [], []), '74e6f7298a9c2d168935f58c001bad88');
  assert.equal(hmac('sha384', jefe, want).length, 48);
  assert.equal(hmac('sha512', jefe, want).length, 64);
});

test('equal compares raw string bytes, no hex decoding', () => {
  is('crypto.hmac.equal("31b6db9e", "31b6db9e")', 'true');
  is('crypto.hmac.equal("31b6db9e", "31B6DB9E")', 'false');
  is('crypto.hmac.equal("not hex!", "not hex!")', 'true');
  is('crypto.hmac.equal("", "")', 'true');
  is('crypto.hmac.equal("abc", "abcd")', 'false');
  is('crypto.hmac.equal("abc", "abd")', 'false');
});

test('a non-string operand is an eval_type_error, operand 1 checked first', () => {
  fails('crypto.hmac.md5(input, "k")', 1, 'eval_type_error',
    'crypto.hmac.md5: operand 1 must be string but got number');
  fails('crypto.hmac.sha512("m", input)', null, 'eval_type_error',
    'crypto.hmac.sha512: operand 2 must be string but got null');
  fails('crypto.hmac.equal(input, "x")', ['a'], 'eval_type_error',
    'crypto.hmac.equal: operand 1 must be string but got array');
  fails('crypto.hmac.equal("x", input)', true, 'eval_type_error',
    'crypto.hmac.equal: operand 2 must be string but got boolean');
});
