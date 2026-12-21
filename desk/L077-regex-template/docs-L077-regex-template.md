# L077-regex-template: `regex.template_match`

OPA's `builtinRegexMatchTemplate` with `generateRegexTemplate` (forked from
gorilla/mux), over L073's `compileRegex` exec contract. Four string operands:
template, value, start delimiter, end delimiter.

## Semantics

- Each delimiter must be exactly one byte long (so one ASCII character); a
  longer one is `start delimiter has to be exactly one character long but is
  <n> long`, and the end-delimiter message names the start delimiter's length
  too, as OPA writes it.
- Delimited stretches nest by level counting; only the first level is a
  placeholder, so `{{.*}}` is one placeholder whose pattern is `{.*}`.
  Unbalanced delimiters are `unbalanced braces in "<template>"` with Go `%q`
  quoting. The same character for both delimiters never closes.
- The generated pattern is `^` + literal stretches passed through Go's
  `regexp.QuoteMeta` + each placeholder as a capture group + `$`: the whole
  value must match, a trailing newline included in the failure.
- Each placeholder pattern is first validated alone as `^<patt>$`, so a bad
  stretch reports Go's parse error for that stretch; the assembled pattern is
  then compiled whole, so flag groups keep Go's group scoping.
- A non-string operand is the usual operand type error, positions 1-4.
