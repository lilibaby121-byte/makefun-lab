# L074-regex-find: `regex.find_n`, `regex.find_all_string_submatch_n`

Implements both builtins matching OPA v1.23.0 (`v1/topdown/regex.go`) over Go's
`Regexp.FindAllString` / `FindAllStringSubmatch`, walking L073's `compileRegex` exec
contract. OPA answers substrings, not indices: Go's index form
(`FindAllStringSubmatchIndex`) puts the whole match in the first two slots and `-1, -1`
for a group that took no part, which is `""` here.

## Semantics

- `regex.find_n(pattern, string, n)` answers the array of whole matches;
  `regex.find_all_string_submatch_n(pattern, string, n)` answers an array of arrays,
  each the whole match followed by every capture group in opening-parenthesis order,
  `""` for a group that took no part:
  `regex.find_all_string_submatch_n("(a)|(b)", "ab", -1)` is
  `[["a", "a", ""], ["b", "", "b"]]`.
- The count is Go's FindAll `n`: at most `n` matches for `n >= 0` (zero answers `[]`),
  all of them for any negative `n`, and a huge `n` simply runs out of matches. The
  count operand is OPA's IntOperand over `util.Atoi64`, so `2.0` counts and `1e3` is
  refused as a floating-point number.
- The match walk is Go's, the same one L075's split and L076's replace use: successive
  non-overlapping matches, an empty match at the search position advancing one rune
  past it, and an empty match abutting the previous match's end ignored. So
  `regex.find_n("", "abc", -1)` is `["", "", "", ""]` and
  `regex.find_n("a*", "ba", -1)` is `["", "a"]`. No match answers `[]`.
- Errors in OPA's and Go's words, operands checked pattern, string, count before the
  pattern compiles: a bad pattern is `eval_builtin_error`:
  `regex.find_n: error parsing regexp: <desc>: \`<expr>\``; a non-string operand is
  `eval_type_error`: `regex.find_n: operand <pos> must be string but got <type>`; a bad
  count is `regex.find_n: operand 3 must be number but got <type>` or
  `regex.find_n: operand 3 must be integer number but got floating-point number`.
