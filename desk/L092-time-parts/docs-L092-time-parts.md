# L092-time-parts: `time.date`, `time.clock`, `time.weekday`

Implements `time.date`, `time.clock` and `time.weekday`, matching OPA v1.23.0
(`v1/topdown/time.go`) in UTC, over L090's `civilOf(ns)` — no second calendar conversion.

## Semantics

- The operand is OPA's `tzTime`: a nanosecond count, `[ns, tz]`, or `[ns, tz, layout]`
  (the layout element is type-checked and otherwise ignored here; elements past the third
  are ignored; cases pass only `"UTC"` or `""` for the zone). A count that is not an int64
  integer — fractional, or outside ±2^63 — raises `timestamp too big`; anything else raises
  `eval_type_error`: `operand 1 must be either number (ns) or [number (ns), string (tz)]
  but got <type>`, with the array elements checked as `must be number` / `must be string`,
  all naming operand 1 as OPA's `tzTime` hard-codes it.
- `time.date(ns)` answers Go's `Time.Date` as `[year, month, day]`, month 1-based:
  the epoch is `[1970, 1, 1]`, the int64 ends are `[1677, 9, 21]` and `[2262, 4, 11]`.
- `time.clock(ns)` answers Go's `Time.Clock` as `[hour, minute, second]` — three fields,
  no nanosecond field, so 23:59:59.999999999 reads `[23, 59, 59]` and one nanosecond
  before the epoch reads `[23, 59, 59]` of the previous day.
- `time.weekday(ns)` answers Go's `Time.Weekday().String()`: the English name
  (`"Sunday"` … `"Saturday"`, Go's Sunday-0 numbering), the epoch being `"Thursday"`.
