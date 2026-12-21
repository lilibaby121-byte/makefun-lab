# L088-jwt-decode: `io.jwt.decode`

Implements `io.jwt.decode(token)` matching OPA v1.23.0 (`v1/topdown/tokens.go`
`builtinJWTDecode`). Nothing is verified; the signature is only decoded.

## Semantics

- The token must contain a period and split into exactly three sections:
  `encoded JWT had no period separators`, or
  `encoded JWT must have 3 sections, found <n>`.
- The answer is `[header, payload, signature]`: the header and payload as JSON
  objects, the signature's decoded bytes in lowercase hex.
- A header carrying `enc` (any value, `null` included) is a JWE:
  `JWT is a JWE object, which is not supported`.
- A header `cty` of exactly `"JWT"` means the payload text, trimmed of
  surrounding `"` and `'`, is itself a token; it is decoded recursively and
  the innermost token's triple stands, however deep the nesting. The outer
  signature is not read in that case.
- Each section decodes as OPA's `base64url.decode` does: a byte length of
  1 mod 4 fails as `illegal base64url string: <section>`; otherwise `=`
  padding is appended to a whole number of quanta and Go's URLEncoding reads
  it (CR and LF skipped, `=` only closing the last quantum), so padded and
  unpadded sections both decode and a bad byte fails as
  `illegal base64 data at input byte <n>`, `n` a byte offset. The failure is
  named for its section: `JWT header had invalid encoding: ...`, and likewise
  `payload` and `signature`.
- Header and payload bytes are read as a Go string (a malformed UTF-8 byte as
  U+FFFD) and parsed with L067's JSON machinery: duplicate keys keep the last
  value, bad JSON keeps Go's words. A bad header is
  `bad JWT header: invalid JSON: <go error>` or
  `bad JWT header: decoded JSON type was not an Object`; a bad payload is the
  same without the `bad JWT header:` prefix.
- A non-string operand is `eval_type_error`:
  `io.jwt.decode: operand 1 must be string but got <type>`. Every other
  failure is `eval_builtin_error` with the `io.jwt.decode: ` prefix.
