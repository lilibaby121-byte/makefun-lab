# L089-jwt-hs: `io.jwt.verify_hs256`, `.verify_hs384`, `.verify_hs512`

Implements the three HMAC JWT verification builtins matching OPA v1.23.0
(`v1/topdown/tokens.go`, `builtinJWTVerifyHS`), over L087's `hmac` export
(sha384 included). `io.jwt.decode_verify` and `io.jwt.encode_sign` are out of
scope (DESIGN.md), so there are no constraints objects here.

## Semantics

- `io.jwt.verify_hs256(token, secret)` (likewise 384/512): both operands are
  strings, the token checked before the secret. The answer is a boolean.
- The token must contain a period and split into exactly three sections:
  `encoded JWT had no period separators`, or
  `encoded JWT must have 3 sections, found <n>`.
- That is the whole structural check. The header and payload are never
  decoded: no `alg`, `kid`, `iss`, `aud`, `exp` or `nbf` validation. A token
  whose header says `"none"` or `"HS512"` verifies under `verify_hs256` when
  the HMAC matches, an expired token verifies, and sections that are not
  JSON at all verify. Claims checking is `io.jwt.decode_verify`'s job.
- The MAC is HMAC-SHA-256/384/512 over the raw bytes of `<header>.<payload>`
  under the secret's raw bytes (a lone surrogate as U+FFFD), compared with
  the signature section's decoded bytes as Go's `hmac.Equal` compares. A
  wrong or empty signature is `false`, never an error.
- The signature section decodes as OPA's `base64url.decode` does: unless it
  already ends in `=`, padding is appended to a whole number of quanta, a
  byte length of 1 mod 4 failing as `illegal base64url string: <section>`;
  then Go's URLEncoding reads it (CR and LF skipped, `=` only closing the
  last quantum), a bad byte failing as
  `illegal base64 data at input byte <n>`, `n` a byte offset. Unlike
  `io.jwt.decode`, the failure is not wrapped in a
  `JWT signature had invalid encoding:` prefix; it carries only the
  builtin's own name, as OPA returns it bare.
- A non-string operand is `eval_type_error`:
  `io.jwt.verify_hs256: operand 1 must be string but got <type>`, operand 2
  likewise for the secret. Every other failure is `eval_builtin_error` with
  the builtin's name as prefix.

## Notes

- OPA's inter-query JWT cache (`io_jwt`, disabled by default) is not
  modelled; every call verifies afresh, which is the uncached answer.
- L070's exported `base64UrlDecode` answers bytes or null and cannot carry
  the signature decoder's error messages, so the section decoder is mirrored
  in this leaf, as in L088.
