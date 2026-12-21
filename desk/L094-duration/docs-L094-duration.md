# L094-duration: `time.parse_duration_ns`

Implements `time.parse_duration_ns`, matching OPA v1.23.0
(`v1/topdown/time.go` `parseExtendedDuration`, over Go's `time.ParseDuration`).

## Semantics

- A string containing no `d`, `w` or `y` anywhere is Go's `time.ParseDuration` as it stands:
  an optional sign, then segments of a decimal number (integer, fraction, or both, as in `1.5h`,
  `.5s`, `5.s`) and a unit — `ns`, `us`, `µs` (U+00B5), `μs` (U+03BC), `ms`, `s`, `m`, `h`.
  The bare string `0` (signed or not) is zero; any other unitless number is an error.
- A string containing `d`, `w` or `y` must match OPA's duration PEG: an optional sign, then
  segments of `[0-9.]+` and a unit (`ms`, `us`, `µs`, `ns`, or one lowercase letter). Each
  `d`/`w`/`y` segment is rewritten to hours — `strconv.ParseFloat(digits)` times 24, 168 or 8760,
  printed shortest in `f` form — and the rewritten string goes through `time.ParseDuration`.
  So `1d` is 24h, `1w` is 168h and `1y` is 8760h (365 days, leap days ignored), and float
  rounding in the rewrite is observable, as in OPA.
- The result is int64 nanoseconds: `9223372036854775807ns` and `-9223372036854775808ns` are the
  extremes, and anything past them (in one segment or accumulated) is an error, never a wrap.
  A fraction's contribution is Go's float64 truncation, digits past the uint64 accumulation
  dropped as Go drops them.
- Failures raise `eval_builtin_error` in Go's words, with the original string quoted as
  `strconv.Quote` quotes it: `time: invalid duration "<s>"`,
  `time: missing unit in duration "<s>"`, or
  `time: unknown unit "<u>" in duration "<s>"`. For an extended duration the quoted string is
  the user's original, never the rewritten hours form; a string the PEG refuses, or whose
  `d`/`w`/`y` digits are not a finite float64, is simply `time: invalid duration "<s>"`.
- A non-string operand raises `eval_type_error`:
  `time.parse_duration_ns: operand 1 must be string but got <type>`.
