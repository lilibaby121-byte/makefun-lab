# L093-time-arith: `time.add_date`, `time.diff`

Implements `time.add_date` and `time.diff`, matching OPA v1.23.0 (`v1/topdown/time.go`) in UTC,
over L090's `civilOf(ns)`.

## Semantics

- Both take OPA's `tzTime` operand: a nanosecond count, `[ns, tz]`, or `[ns, tz, layout]` (the
  layout element is type-checked and otherwise ignored here; cases pass only `"UTC"` or `""`).
  A count that is not an int64 integer raises `timestamp too big`; anything else raises
  `eval_type_error`: `operand 1 must be either number (ns) or [number (ns), string (tz)] but got
  <type>` — operand 1 even for `time.diff`'s second argument, as OPA's `tzTime` hard-codes it.
- `time.add_date(ns, years, months, days)` adds the fields and normalises as Go's
  `Time.AddDate` (that is, `time.Date`) does: overflow rolls forward, never clamps.
  2023-01-31 plus one month is 2023-03-03; 2024-02-29 plus one year is 2025-03-01; negative
  fields roll back the same way (2023-03-31 minus one month is 2023-03-03). The clock,
  nanoseconds included, is kept. A result outside int64 nanoseconds raises
  `time outside of valid range`.
- The year/month/day counts are OPA's `IntOperand`: an integer number as `util.Atoi64` reads its
  text (`1.0` counts, `1.5` and `1e3` do not), else `eval_type_error`:
  `operand <pos> must be integer number but got floating-point number`, or `must be number but
  got <type>` for a non-number.
- `time.diff(a, b)` answers `[years, months, days, hours, minutes, seconds]`: the operands are
  swapped so the earlier is first (the answer is never negative, whichever order they came in),
  then subtracted field by field, borrowing once per field — seconds and minutes borrow 60,
  hours 24, days the earlier date's month length, months 12. It is a calendar difference, not a
  duration: 2023-01-31 to 2023-03-01 is `[0, 1, 1, 0, 0, 0]`. Nanoseconds take no part, so two
  instants 999,999,999ns apart within one second differ by `[0, 0, 0, 0, 0, 0]`.
