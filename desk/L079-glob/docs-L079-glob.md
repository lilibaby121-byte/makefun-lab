# L079-glob: `glob.match`, `glob.quote_meta`

OPA's `builtinGlobMatch` / `builtinGlobQuoteMeta` (v1/topdown/glob.go) over
gobwas/glob v1.1.0, the version OPA v1.23.0 pins. The library's lexer and
stack parser are ported as they stand; the matcher tree is run as a Thompson
NFA, which decides the same language as its backtracking walk.

## Semantics

- Operands: pattern string, delimiters, match string. Delimiters `null`
  means none, an empty array means the default `['.']`, otherwise an array
  of one-rune strings. A non-array/non-null delimiters operand is a type
  error (`one of {array, null}`); a non-string element or an element that
  is not exactly one rune is an element type error (`array of strings` /
  `array of runes`).
- Terms: `*` any run of non-separator runes, `**` any run at all (a run of
  three stars is `**` then `*`), `?` one non-separator rune, `{a,b,c}`
  alternatives (nesting, empty alternatives), literal runes, and `\`
  escaping the next rune into a literal. `}`, `,` and `]` outside the
  construct that gives them meaning are literals.
- Classes: `[abc]` a set, `[a-c]` a range (only when `-` is the second
  rune; `[-a]` is a set containing `-`, while `[a-]` reads as the range `a` to `]` and then wants a close), `[!...]` negated. A
  class matches one rune and does not exclude separators. Escapes resolve
  inside a set (`[\]]`); the range ends are raw runes. `[]` and `[!]` are
  syntax errors, as is `[a-cx]` (a range must close right after its hi).
- `glob.quote_meta` backslash-escapes `* ? \ [ ] { }` only; `,`, `!` and
  `-` are context-only meta and stay bare.
- A malformed pattern is a builtin error in gobwas's words:
  `glob: syntax error at <byte offset>: <reason>` — `unclosed \`{\``,
  `unexpected end of input`, `expected close range character`,
  `range hi character is less than lo`, `could not parse range`,
  `trailing backslash`. The offset is where the lexer stopped after the
  batch that produced the offending token, so `[z-a]` reports 5, past the
  closing bracket.
