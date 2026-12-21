# L073-re2: the RE2 engine, `regex.match`, `regex.is_valid`

Go's `regexp/syntax` with Perl flags (`ClassNL | OneLine | PerlX | UnicodeGroups`), as OPA's
`regexp.Compile` runs it, matched leftmost-first by a Thompson NFA and Pike VM. The parser is
`src/builtins/re2/parse.js`, character classes and Go's error words `re2/classes.js`, the program
builder `re2/compile.js`, the VM `re2/exec.js`.

## The exec contract (L074-L078 build on this)

`compileRegex(pattern)` returns the compiled program, or throws an `Error` whose message is Go's
parse message, `error parsing regexp: <desc>: \`<expr>\``, for the caller to wrap in its own
builtin name (`builtinError(name, err.message)`).

The program is `{exec, groupCount, names}`. `groupCount` is the number of capture groups;
`names[i]` is group `i+1`'s name, `''` when unnamed (Go's `SubexpNames` without the whole match).

`exec(text, from)` searches `text` at or after the JavaScript string index `from` (default 0) and
returns `null`, or `{start, end, groups, names}`: `start` and `end` are the whole match's string
indices, `groups[i]` is group `i+1`'s `[start, end]` index pair or `null` when the group took no
part, and `names` is the program's names. Indices are string indices, not byte offsets; an empty
match has `start === end`. Assertions see the whole text, so `^` anchors at the text's start (or a
line's, under `(?m)`) wherever `from` points, and `\b` looks at the character before `from`.
Advancing past an empty match when walking matches is the caller's business, as in Go's `FindAll`.

## Semantics

- No backreferences, lookahead or lookbehind, atomic groups, possessive quantifiers or conditional
  groups: each is a parse error in Go's words, the `<expr>` slice Go's parser reports.
- `^` and `$` are text anchors unless `(?m)`; `$` does not match before a final newline. `\A`,
  `\z`, ASCII `\b` and `\B`; `.` excludes `\n` unless `(?s)`; negated classes include `\n`.
- Named groups `(?P<name>...)` and `(?<name>...)`, flag groups `(?imsU)` and `(?imsU:...)` with
  `-` negation, scoped to the enclosing group. `(?i)` folds by Unicode simple fold.
- Character classes nest only as POSIX `[:name:]` (the twelve ASCII classes, `[:^name:]` negated);
  Perl classes `\d \s \w` are ASCII; `\p{...}` and `\P{...}` take a Go category or script name
  (or `Any`, a leading `^` negating), one-letter names included. `\Q...\E` quotes literals.
- Repetition `* + ? {n} {n,} {n,m}`, lazy with a trailing `?`, counts at most 1000 and nested
  counted repetitions multiplying to at most 1000 copies. A brace that is no valid count (`{01}`,
  `{,5}`) is a literal.
- `regex.is_valid` answers `false` for a bad pattern and for a non-string operand alike, never
  throwing. `regex.match` takes two strings; a compile failure is
  `eval_builtin_error: regex.match: error parsing regexp: ...`.
- Unicode class tables and simple fold are JavaScript's, which DESIGN.md says agree with Go's on
  every character a case uses; the names a `\p{...}` may use are Go's (no `Cn`).
