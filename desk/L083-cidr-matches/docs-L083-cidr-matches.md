# L083-cidr-matches: `net.cidr_contains_matches`

Implements `net.cidr_contains_matches` matching OPA v1.23.0
(`v1/topdown/cidr.go` `builtinNetCIDRContainsMatches`), reusing L082's `parseCIDR`/`parseIP`.

## Semantics

- Each operand is a string, an array, a set or an object. Every element is a string or a
  non-empty array whose first element is taken as the CIDR/IP text (unchecked at that point, so
  a non-string first element fails as the pair's operand 1 type error). The result is the set
  of `[index1, index2]` pairs for which `net.cidr_contains` holds between the two elements:
  the first must be a CIDR, the second an IP or a CIDR, with Go's mapped-address collapse and
  family rules (see L082).
- An index is the string itself for a string operand, the position for an array, the element
  for a set (a tuple element indexes as the whole tuple), and the key for an object.
- An operand of any other type iterates nothing — the result is the empty set and the other
  operand is never examined — as does an empty array, set or object on either side.
- Errors in OPA's words, raised in iteration order (first operand outer, second inner): a bad
  element is `eval_builtin_error`: `net.cidr_contains_matches: operand <pos>: element must be
  string or non-empty array`; a pair failure aborts the call as `invalid CIDR address: <text>`
  or `not a valid textual representation of an IP address or CIDR: <text>`, and pair type
  errors name operand 1 for either side, as OPA hard-codes it.
