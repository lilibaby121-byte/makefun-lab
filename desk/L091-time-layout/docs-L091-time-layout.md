# L091-time-layout: `time.parse_ns`, `time.format`

Implements `time.parse_ns` and `time.format`, matching OPA v1.23.0 (`v1/topdown/time.go`)
over Go's reference layouts in UTC, reusing `civilOf(ns)` from L090.

## Semantics

- A layout naming a Go constant — `ANSIC`, `UnixDate`, `RubyDate`, `RFC822`, `RFC822Z`,
  `RFC850`, `RFC1123`, `RFC1123Z`, `RFC3339`, `RFC3339Nano` — means that constant's layout in
  both builtins; any other layout is Go layout text, scanned by Go's `nextStdChunk` (so
  `Month` is a literal, `_2006` a literal underscore and the long year, and an unrecognized
  layout formats as itself).
- `time.parse_ns(layout, value)` is Go's `time.Parse` plus an int64-nanosecond range check
  (`time outside of valid range`). Omitted elements default to year 0, January, day 1,
  midnight UTC; two-digit years pivot at 69; a fractional second may follow the seconds field
  even when the layout does not name one, while a `.000` element demands exactly its width
  and a `.999` element takes any width or none. Month and weekday names match
  case-insensitively; the weekday is checked for syntax and otherwise ignored.
- Zones in parse: `Z`/`UTC` pin UTC and win over a numeric offset also present; a numeric
  offset (`-0700`, `-07:00`, `-07`, `-070000`, `-07:00:00`, and the `Z` forms) shifts the
  instant, offsets up to `+24:00`/`+23:60` included (Go tests `>`, not `>=`), except that an
  offset of exactly −1 second is Go's "absent" sentinel and shifts nothing. An unknown
  abbreviation (`MST` element) is a fabricated zone of zero offset; `GMT±n` carries its hour
  offset; a signed `+03` in the `MST` position carries none.
- Parse failures raise `eval_builtin_error` in Go's words:
  `parsing time "<v>" as "<layout>": cannot parse "<rest>" as "<elem>"`,
  `parsing time "<v>": <field> out of range` (month, hour, minute, second, time zone offset
  hour/minute/second, day, day-of-year), `...: day-of-year does not match month/day`, or
  `...: extra text: "<rest>"`, quoted as Go time's `quote` quotes. Field ranges are reported
  as soon as their field is read, ahead of a syntax failure in the same element; the
  day-of-year and day-of-month are validated only at the end.
- `time.format(x)` takes a nanosecond count, `[ns, tz]`, or `[ns, tz, layout]`; the layout
  defaults to `RFC3339Nano` and the zone is UTC (`"UTC"` or `""`). It is Go's
  `Time.Format`: `MST` prints `UTC`, the `Z` zone forms print `Z`, the numeric forms
  `+00:00` and kin, `_2`/`__2` space-pad, `002` zero-pads the day of year, and a fractional
  second prints at most nine digits however many the layout asks for (`.999` trimming
  trailing zeros and the separator with them).
- A count that is not an int64 integer (fractional, or out of range) raises
  `time.format: timestamp too big`; a wrong operand shape raises `eval_type_error`:
  `time.format: operand 1 must be either number (ns) or [number (ns), string (tz)] but got
  <type>`, and a non-string layout or value in `time.parse_ns` likewise by position.
