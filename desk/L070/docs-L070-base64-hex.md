# L070-base64-hex: `base64.*`, `base64url.*`, `hex.*`

Implements `base64.encode`, `base64.decode`, `base64.is_valid`, `base64url.encode`,
`base64url.encode_no_pad`, `base64url.decode`, `hex.encode`, and `hex.decode`, matching
OPA v1.23.0 (`v1/topdown/encoding.go`, Go's `encoding/base64` and `encoding/hex`), and
exports `base64UrlDecode(text)` for the JWT leaves.

## Semantics

- Strings are their UTF-8 bytes (a lone surrogate as U+FFFD); decoded bytes read back as a
  Go string, each byte that starts no well-formed UTF-8 sequence as U+FFFD.
- `base64.encode` is Go's `StdEncoding` (padded, `+`/`/`); `base64.decode` is the same
  padded decoding with no raw fallback (an unpadded tail is an error); `base64.is_valid`
  answers whether that padded standard decoding succeeds.
- `base64url.encode` is `URLEncoding` (padded, `-`/`_`); `encode_no_pad` is
  `RawURLEncoding`; `base64url.decode` takes either padded or unpadded text.
- Base64 decoding skips CR/LF anywhere, as Go does, error indices still counting them:
  an unpadded tail errors at its quantum's start, a lone closing `=` (`xx=`) at the end
  of the string, anything after a padded quantum at its own index. A failure raises
  `eval_builtin_error`: `<name>: illegal base64 data at input byte <n>`, except unpadded
  `base64url.decode` failures, which read `illegal base64url string: <text>`.
- `hex.encode` is lowercase hex of the UTF-8 bytes; `hex.decode` takes either case and
  raises `hex.decode: encoding/hex: invalid byte: U+XXXX 'c'` or
  `hex.decode: encoding/hex: odd length hex string`.
- A non-string operand raises `eval_type_error`:
  `<name>: operand 1 must be string but got <type>`.
- Base64 and UTF-8 are hand-written; no `Buffer`/`atob` or other forbidden global is used.
