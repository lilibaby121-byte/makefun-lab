// L089-jwt-hs: io.jwt.verify_hs256/.verify_hs384/.verify_hs512. Expected outcomes are
// OPA v1.23.0's (builtinJWTVerifyHS): only the three-section shape and the HMAC are
// checked; header and payload are never decoded, so alg and exp are ignored.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr) => {
  const out = rego({ query: `x := ${expr}` });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected) => assert.equal(valueOf(expr), expected, expr);
const fails = (expr, code, message, input) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, strict: true, input: JSON.stringify(input ?? null) }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    },
  );
};

const HS256 = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjoiYWxpY2UiLCJhenAiOiJhbGljZSIsInN1Ym9yZGluYXRlcyI6W10sImhyIjpmYWxzZX0.rz3jTY033z-NrKfwrK89_dcLF7TN4gwCMj-fVBDyLoM';

test('verify_hs256/384/512 accept a matching signature, reject a wrong one', () => {
  is(`io.jwt.verify_hs256("${HS256}", "secret")`, 'true');
  is(`io.jwt.verify_hs256("${HS256}", "wrong")`, 'false');
  is('io.jwt.verify_hs384("eyJhbGciOiJIUzM4NCJ9.eyJzdWIiOiJ4In0.U4tnVT8TvzRuY2ibQQUHWVehGoNQitcG2w4z8nG5GZxdOQ9kNuUhJT14LBF2h_na", "secret")', 'true');
  is(`io.jwt.verify_hs512("${HS256}", "secret")`, 'false');
  // Padded signature section decodes the same.
  is(`io.jwt.verify_hs256("${HS256}=", "secret")`, 'true');
  // Empty signature is a mismatch, not an error.
  is('io.jwt.verify_hs256("a.b.", "secret")', 'false');
});

test('alg, expiry and JSON validity are not checked', () => {
  // Header says alg "none" and the payload expired in 1970: still verifies.
  is('io.jwt.verify_hs256("eyJhbGciOiJub25lIn0.eyJleHAiOjF9.23Ue7L6roODoCM_dteoOd4Y7vv1K-z2Wi19ctAUgz6M", "secret")', 'true');
  // Header says HS512 but the signature is HS256: verify_hs256 accepts.
  is('io.jwt.verify_hs256("eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJ4In0.iMhY8FlGINAGZRiVQmWhzAAcOy8jVwuRYuPNwG_pS-E", "secret")', 'true');
  // Neither section is JSON at all.
  is('io.jwt.verify_hs256("bm90IGpzb24.YWxzbyBub3Q.oqPKmYhtn1pflGrKSmyQTYZuw_PrRVojOfzn82_tdI0", "secret")', 'true');
});

test('malformed tokens and signatures keep OPA words', () => {
  fails('io.jwt.verify_hs256("nodots", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs256: encoded JWT had no period separators');
  fails('io.jwt.verify_hs384("a.b", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs384: encoded JWT must have 3 sections, found 2');
  fails('io.jwt.verify_hs512("a.b.c.d", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs512: encoded JWT must have 3 sections, found 4');
  fails('io.jwt.verify_hs256("a.b.abcde", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs256: illegal base64url string: abcde');
  fails('io.jwt.verify_hs256("a.b.a!", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs256: illegal base64 data at input byte 1');
  fails('io.jwt.verify_hs256("a.b.ab=c", "secret")', 'eval_builtin_error',
    'io.jwt.verify_hs256: illegal base64 data at input byte 2');
});

test('operand types, token checked before secret', () => {
  fails('io.jwt.verify_hs256(input, "secret")', 'eval_type_error',
    'io.jwt.verify_hs256: operand 1 must be string but got number', 1);
  fails('io.jwt.verify_hs256("a.b.c", input)', 'eval_type_error',
    'io.jwt.verify_hs256: operand 2 must be string but got null', null);
  fails('io.jwt.verify_hs512(input, input)', 'eval_type_error',
    'io.jwt.verify_hs512: operand 1 must be string but got number', 1);
});
