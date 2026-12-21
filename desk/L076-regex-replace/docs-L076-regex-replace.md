# L076-regex-replace: `regex.replace`

Implements `regex.replace(string, pattern, replacement)` matching OPA v1.23.0
(`v1/topdown/regex.go` `builtinRegexReplace`) over Go's `Regexp.ReplaceAllString`,
walking L073's `compileRegex` exec contract.

## Semantics

- Every non-overlapping match is replaced. The walk is Go's `replaceAll`: unmatched
  text is copied, the expanded replacement is inserted unless the match is empty and
  immediately after another match, and the search always advances at least one rune
  past where it started. So `regex.replace("abc", "x*", "-")` is `"-a-b-c-"`,
  `regex.replace("ba", "a*", "-")` is `"-b-"`, and an empty pattern inserts between
  code points.
- The replacement expands as Go's `Expand`: `$name` and `${name}`, where the name is
  the longest run of Unicode letters, digits and underscores (`$1x` is `${1x}`, `$10`
  is `${10}`). A purely numeric name is that group (`$0` the whole match), unless it
  has a leading zero (`$01` is a name, not group 1); other names are the first group
  of that name that took part. Out-of-range, unmatched and unknown references expand
  to nothing.
- `$$` is a literal `$`. A malformed reference (`$` at the end, `$!`, `${}`,
  `${1`, `${-1}`) leaves the `$` as raw text and scanning continues after it.
  Backslashes mean nothing: `$\\1` is a raw `$` then `\\1`.
- Errors in OPA's and Go's words: a bad pattern is `eval_builtin_error`:
  `regex.replace: error parsing regexp: <desc>: \\`<expr>\\``; a non-string operand
  is `eval_type_error`: `regex.replace: operand <pos> must be string but got <type>`,
  checked string, pattern, replacement, before compiling.
