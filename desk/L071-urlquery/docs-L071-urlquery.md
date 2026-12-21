# L071-urlquery: `urlquery.encode`, `.decode`, `.encode_object`, `.decode_object`

Implements the four urlquery builtins matching OPA v1.23.0
(`v1/topdown/encoding.go`), which is a thin skin over Go's `net/url`.

## Semantics

- `urlquery.encode(x)` is `url.QueryEscape`: alphanumerics and `-_.~` stand, a
  space becomes `+`, every other byte of the UTF-8 form becomes `%XX` in
  uppercase hex. A lone surrogate is U+FFFD, as no Go string holds one.
- `urlquery.decode(x)` is `url.QueryUnescape`: `+` is a space, `%XX` a byte
  (either hex case), decoded bytes read back as a Go string (a byte that starts
  no well-formed UTF-8 sequence is U+FFFD). A `%` not followed by two hex
  digits is an `eval_builtin_error` with Go's EscapeError text over the three
  bytes from the `%` (fewer at the end), `strconv.Quote`d:
  `urlquery.decode: invalid URL escape "%zz"`.
- `urlquery.encode_object(object)` runs the operand through `ast.JSON` into a
  map and answers `url.Values.Encode`: keys sorted (Go string order), each
  `key=value` QueryEscaped, joined with `&`. A string value contributes one
  pair; an array or set value one pair per element (a set in set order); an
  empty array or set contributes nothing. A non-string key becomes its own
  JSON text. A value that is none of string, array[string], set[string] is an
  `eval_type_error`: `urlquery.encode_object: operand 1 values must be string,
  array[string], or set[string]`; a non-object operand is `operand 1 must be
  object but got <type>`.
- `urlquery.decode_object(x)` is `url.ParseQuery`: `&`-separated `key=value`
  segments (no `=` means an empty value, an empty segment is skipped), each
  side QueryUnescaped, repeated keys collect into an array in order, so the
  answer is `object[string: array[string]]`. A segment holding `;` errors
  `invalid semicolon separator in query`; a bad escape errors as decode does.
  Go keeps the first escape error but a semicolon error overwrites whatever
  came before it, and OPA returns the error, dropping the partial values.
- A non-string operand to encode, decode or decode_object is an
  `eval_type_error`: `<name>: operand 1 must be string but got <type>`.

## Notes

- Keys of the encode_object map that collide after JSON-text conversion (such
  as `1` and `"1"`) are one key in Go's map, the winner depending on map
  iteration; here the later entry in compare order wins.
