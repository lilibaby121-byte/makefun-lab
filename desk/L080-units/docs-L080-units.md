# L080-units: `units.parse`, `units.parse_bytes`

Implements `units.parse` and `units.parse_bytes`, matching OPA v1.23.0
(`v1/topdown/parse_units.go`, `v1/topdown/parse_bytes.go`, sharing `extractNumAndUnit`).

## Semantics

- Double quotes are stripped from the string (`"100TI"` parses); `units.parse_bytes` also
  lower-cases the whole string first. An ASCII space anywhere is
  `spaces not allowed in resource strings`.
- The amount is the leading run of digits, dots, signs and `e`/`E`. An `e`/`E` not followed
  by a digit or a sign starts the unit instead, so `5E` is five exa while `5e+` is a bad
  amount. Scientific notation is supported (`1e3KB`, `3.2E2MiB`, `-3.5E2m`).
- An exponent of more than six digits is `exponent too large`, as is an amount outside
  `ast.NumberInRange`'s binary-exponent bound: value at least 2^100000 or below 2^-100001
  (so `1e30000` and `1e-30000` pass, `1e999999` and a 40000-digit integer do not).
- No amount at all (`""`, `"GB"`, `"foo"`) is `no amount provided` /
  `no byte amount provided`. The unit is checked before the amount is parsed:
  `unit <unit> not recognized` / `byte unit <unit> not recognized`, then a malformed amount
  is `could not parse amount to a number` / `could not parse byte amount to a number`.
  All of these are `eval_builtin_error` under the builtin's own name; a non-string operand
  is `eval_type_error`: `<name>: operand 1 must be string but got <type>`.
- `units.parse` keeps `m` and `M` apart (only the unit's tail is lower-cased): `m` is milli
  (the float64 0.001, exactly as a `big.Rat` holds it), `K`/`M`/`G`/`T`/`P`/`E` are powers
  of 1000, `Ki`/`Mi`/`Gi`/`Ti`/`Pi`/`Ei` powers of 1024, either case but for `m`/`M`. The
  product is an exact rational: an integer prints as itself, anything else in
  `big.Rat.FloatString(10)` form — ten digits after the point, halves away from zero, the
  sign kept even when the value rounds to zero.
- `units.parse_bytes` takes the same units with an optional trailing `b` (`k`/`kb`,
  `ki`/`kib`, `m`/`mb`, …, case-insensitive; `m` is mega, there is no milli) and answers an
  integer number of bytes: the amount as a `big.Float` of 64-bit precision (nearest even),
  times the unit, rounded to 64 bits again, truncated toward zero.
