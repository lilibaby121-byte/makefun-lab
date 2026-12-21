# L081-semver: `semver.is_valid`, `semver.compare`

Implements the two SemVer builtins, matching OPA v1.23.0
(`v1/topdown/semver.go` over `internal/semver`).

## Semantics

- Parsing is strict SemVer 2.0.0 with one leniency: a single leading `v`
  is trimmed (`v1.2.3` valid; `V1.2.3`, `vv1.2.3`, `1.2` not). Major,
  minor and patch are numeric identifiers without leading zeroes, each
  fitting a signed 64-bit integer. A pre-release is dot-separated
  `[0-9A-Za-z-]+` identifiers, its numeric ones without leading zeroes
  (`1.2.3-0a` valid, `1.2.3-01` not); build metadata is the same
  identifier shape with leading zeroes allowed. Empty pre-release or
  metadata sections are invalid.
- `semver.is_valid(x)` answers whether `x` parses; a non-string answers
  `false`, never an error.
- `semver.compare(a, b)` answers -1, 0 or 1 by spec item 11: core fields
  numerically; a version without a pre-release above one with;
  pre-release identifiers left to right, numeric below alphanumeric,
  numeric by value, alphanumeric in ASCII order, a longer set above a
  shorter prefix. Build metadata is ignored.
- Errors: both operands are type-checked first
  (`semver.compare: operand 1 must be string but got number`,
  `eval_type_error`), then operand 1 is parsed before operand 2, an
  invalid one being `eval_builtin_error`
  `semver.compare: operand 1: string "1" is not a valid SemVer`, the
  string Go-quoted.

## Notes

- A numeric pre-release identifier past int64 is still valid; in
  comparison Go's `strconv.Atoi` clamps it to the largest int, so two
  such identifiers tie and the next one decides. That clamp is kept.
- The core fields are compared as `BigInt`s, so the int64 ceiling is
  exact rather than rounded through a double.
