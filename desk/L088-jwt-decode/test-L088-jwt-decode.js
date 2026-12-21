// L088-jwt-decode: io.jwt.decode. Expected outcomes are OPA v1.23.0's
// builtinJWTDecode: [header, payload, signature hex], JWE refused, a cty of
// "JWT" unwrapping the nested token, and OPA's error words throughout.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const decode = (text) => valueOf(`io.jwt.decode(${JSON.stringify(text)})`);
const fails = (expr, code, message, data) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};
const badToken = (text, message) =>
  fails(`io.jwt.decode(${JSON.stringify(text)})`, 'eval_builtin_error', `io.jwt.decode: ${message}`);

test('io.jwt.decode: header, payload and signature hex', () => {
  assert.equal(
    decode('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwIiwiaXNzIjoib3BhIn0.c2ln'),
    '[{"alg":"HS256","typ":"JWT"},{"iss":"opa","sub":"0"},"736967"]');
  // Duplicate keys keep the last value, as Go's json.Unmarshal does.
  assert.equal(decode('e30.eyJhIjoxLCJhIjoyfQ.c2ln'), '[{},{"a":2},"736967"]');
  // Padded sections decode too, and an empty signature is empty hex.
  assert.equal(decode('e30=.e30=.ab='), '[{},{},"69"]');
  assert.equal(decode('e30.e30.'), '[{},{},""]');
  // A cty other than exactly "JWT" does not unwrap.
  assert.equal(decode('eyJjdHkiOiJqd3QifQ.eyJhIjoxfQ.c2ln'), '[{"cty":"jwt"},{"a":1},"736967"]');
});

test('io.jwt.decode: nested tokens unwrap to the innermost', () => {
  assert.equal(decode('eyJhbGciOiJIUzI1NiIsImN0eSI6IkpXVCJ9.ImV5SmhiR2NpT2lKSVV6STFOaUo5LmV5SnpkV0lpT2lJd0luMC5jMmxuIg.b3V0ZXI'), '[{"alg":"HS256"},{"sub":"0"},"736967"]');
  assert.equal(decode('eyJjdHkiOiJKV1QifQ.ImV5SmhiR2NpT2lKSVV6STFOaUlzSW1OMGVTSTZJa3BYVkNKOS5JbVY1U21oaVIyTnBUMmxLU1ZWNlNURk9hVW81TG1WNVNucGtWMGxwVDJsSmQwbHVNQzVqTW14dUlnLmIzVjBaWEki.b3V0ZXIy'), '[{"alg":"HS256"},{"sub":"0"},"736967"]');
});

test('io.jwt.decode: structural and encoding errors in OPA words', () => {
  badToken('', 'encoded JWT had no period separators');
  badToken('abcdef', 'encoded JWT had no period separators');
  badToken('a.b', 'encoded JWT must have 3 sections, found 2');
  badToken('a.b.c.d', 'encoded JWT must have 3 sections, found 4');
  badToken('eyJlbmMiOiJibGFoIn0.e30.c2ln', 'JWT is a JWE object, which is not supported');
  badToken('eyJlbmMiOm51bGx9.e30.c2ln', 'JWT is a JWE object, which is not supported');
  badToken('eyJhbGciOiJIU^%zI1NiI+sInR5cCI6IkpXVCJ9.e30.c2ln',
    'JWT header had invalid encoding: illegal base64 data at input byte 13');
  badToken('e30.eyJzdWIiOiIwIiwia/XNzIjoib3BhIn0.c2ln',
    'JWT payload had invalid encoding: illegal base64 data at input byte 17');
  badToken('e30.e30.a', 'JWT signature had invalid encoding: illegal base64url string: a');
  badToken('e30.e30.\u4e2d\u6587',
    'JWT signature had invalid encoding: illegal base64 data at input byte 0');
  fails('io.jwt.decode(data.num)', 'eval_type_error',
    'io.jwt.decode: operand 1 must be string but got number', { num: 1 });
  assert.equal(valueOf('io.jwt.decode("a.b")'), undefined);
});

test('io.jwt.decode: bad JSON and non-object sections', () => {
  badToken('..', 'bad JWT header: invalid JSON: EOF');
  badToken('bm90anNvbg.e30.c2ln',
    "bad JWT header: invalid JSON: invalid character 'o' in literal null (expecting 'u')");
  badToken('W10.e30.c2ln', 'bad JWT header: decoded JSON type was not an Object');
  badToken('e30.bm90anNvbg.c2ln',
    "invalid JSON: invalid character 'o' in literal null (expecting 'u')");
  badToken('e30.W10.c2ln', 'decoded JSON type was not an Object');
  badToken('e30.InRleHQi.c2ln', 'decoded JSON type was not an Object');
});
