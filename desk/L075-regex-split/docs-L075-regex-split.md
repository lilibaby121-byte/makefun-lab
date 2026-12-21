# L075-regex-split: `regex.split`

Implements `regex.split(pattern, string)` matching OPA v1.23.0 (`v1/topdown/regex.go`
`builtinRegexSplit`) over Go's `Regexp.Split(s, -1)`, walking L073's `compileRegex` exec
contract. There is no count operand: OPA always splits without limit.

## Semantics

- The answer is the array of substrings between successive non-overlapping matches, in
  order. Capture groups never enter the answer: `regex.split("(a)(b)?", "xabxax")` is
  `["x", "x", "x"]`.
- The match walk is Go's: an empty match at the search position advances one rune past
  it, and an empty match abutting the previous match's end is ignored, so
  `regex.split("a*", "ba")` is `["b", ""]` and `regex.split("z*", "pizza")` is
  `["p", "i", "a"]`.
- A match ending at 0 contributes no leading piece, so the empty pattern splits into
  code points: `regex.split("", "abc")` is `["a", "b", "c"]`. The tail after the last
  match is kept whenever that match started before the end, so a separator at the very
  end leaves a trailing empty piece (`regex.split("a", "banana")` ends with `""`), while
  an empty match at the end does not (`regex.split("$", "ab")` is `["ab"]`).
- A non-empty pattern on an empty string answers `[""]`; the empty pattern on an empty
  string answers `[]`. No match answers the whole string as the single piece.
- Errors in OPA's and Go's words: a bad pattern is `eval_builtin_error`:
  `regex.split: error parsing regexp: <desc>: \`<expr>\``; a non-string operand is
  `eval_type_error`: `regex.split: operand <pos> must be string but got <type>`, the
  pattern checked before the string.
