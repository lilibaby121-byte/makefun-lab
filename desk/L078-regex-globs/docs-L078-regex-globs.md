# L078-regex-globs: `regex.globs_match`

OPA's `builtinGlobsMatch`: two string operands, then
`gintersect.NonEmpty(glob1, glob2)` from
`github.com/yashtewari/glob-intersection` v0.2.0 (the version OPA v1.23.0
pins). That library's tokenizer, simplification, trimming and intersection
walk are ported as they stand, quirks included. L073's `compileRegex` exec
contract matches one pattern against a string and cannot decide whether two
patterns intersect, so this leaf imports nothing from it.

## Semantics

- The glob subset: literal runes, `.` for any rune, `[...]` sets with `-`
  ranges, one `+` or `*` flag after a token, and `\` escaping the next rune
  into a literal. Every other rune — `^`, `$`, `?`, `(`, `|`, `{`, `-`
  outside a set — is a literal. There is no negation, alternation, grouping
  or counted repetition.
- A set closes at the first unescaped `]`, even immediately (`[]` is the
  empty set); a range end may be escaped (`[a-\]]` is out of order, since
  `]` precedes `a`). Adjacent equal flagged tokens collapse, `+` winning.
- Intersection is the library's algorithm, not a language-theoretic one:
  matching unflagged prefixes/suffixes are trimmed (one token of each left
  standing), then the walk gobbles tokens across `*`/`+` flags. Its answers
  include `globs_match("", "")` true, `globs_match("a*", "")` false, and a
  dot matching the empty set (`globs_match("[]", ".")` true) while the empty
  set matches neither a character nor itself.
- Bad input is a builtin error in the library's words:
  `input:<glob>, pos:<rune index after the offending rune>, <what>: the
  input provided is invalid` — a stray `]`, a flag with nothing before it, a
  `-` range missing or misordering its ends, an unclosed `[`, or a trailing
  `\` (whose pos is the backslash itself). The first operand's error wins.
- A non-string operand is the usual operand type error, positions 1-2.
