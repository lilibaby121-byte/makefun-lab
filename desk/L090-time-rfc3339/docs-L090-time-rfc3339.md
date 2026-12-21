# L090-time-rfc3339: `time.parse_rfc3339_ns`

Implements `time.parse_rfc3339_ns`, matching OPA v1.23.0 (`v1/topdown/time.go`: Go's
`time.Parse(time.RFC3339, s)`, then an int64-nanosecond range check), and exports `civilOf(ns)`.

## Semantics

- The instant is read in its stated zone (`Z`, `+08:00`, `-05:30`, …) and returned as UTC
  nanoseconds since the epoch. Fractional seconds of any length are truncated past nine digits.
- Go's `Parse` tries a strict RFC 3339 fast path first and falls back to its generic layout
  parser, so the generic parser's wider acceptance is OPA's too: a one-digit hour
  (`2020-01-01T1:00:00Z`), a comma fractional separator (`…,5Z`), and zone offsets up to `+24:00`
  / `+23:60` (Go tests `>`, not `>=`) all parse. Lowercase `t`/`z`, a missing zone, a missing `T`,
  and trailing text do not.
- Failures raise `eval_builtin_error` in Go's words, quoted as Go time's `quote` quotes (non-ASCII
  and control bytes as `\xNN`):
  `parsing time "<s>" as "2006-01-02T15:04:05Z07:00": cannot parse "<rest>" as "<elem>"`,
  `parsing time "<s>": <field> out of range` (month, hour, minute, second, time zone offset hour
  or minute, day), or `parsing time "<s>": extra text: "<rest>"`. Month/hour/minute/second and
  zone-offset ranges are reported as soon as their field is read, in layout order; the day
  (leap years and month ends included) is validated only at the end, after the zone and any
  extra text.
- An instant outside int64 nanoseconds (before `1677-09-21T00:12:43.145224192Z` or after
  `2262-04-11T23:47:16.854775807Z`) raises `time outside of valid range`, OPA's own words.
- A non-string operand raises `eval_type_error`:
  `time.parse_rfc3339_ns: operand 1 must be string but got <type>`.
- `civilOf(ns)` is the UTC civil time of a bigint nanosecond count:
  `{year, month, day, hour, minute, second, nanos, weekday, yday}`, weekday Sunday 0 and yday
  1-based as in Go, proleptic Gregorian, converted by hand (days-from-civil); no `Date` anywhere.
