# L084-cidr-expand: `net.cidr_expand`

Implements `net.cidr_expand` matching OPA v1.23.0 (`v1/topdown/cidr.go`
`builtinNetCIDRExpand`) over Go's `net.ParseCIDR`, `IPNet.Contains` and `IP.String`, reusing
L082's `parseCIDR`.

## Semantics

- The operand is a string, parsed as a CIDR; host bits are masked off, so
  `192.168.1.1/30` expands the `.0`–`.3` block, host and broadcast included. The answer is
  the set of address strings for the whole host range, with no size cap in OPA (only the
  evaluator's cancellation timeout, which this engine does not model).
- OPA's loop runs while `IPNet.Contains` holds, incrementing bytewise with wraparound.
  Contains collapses an IPv4-mapped network or address to 4 bytes, so a mapped network
  (`::ffff:1.2.3.0/126`) expands to dotted IPv4 strings (`1.2.3.0` … `1.2.3.3`), and a
  plain IPv6 network whose range reaches the mapped block stops before `::ffff:0.0.0.0`,
  mapped addresses never being contained in a 16-byte network number.
- Address strings are Go's `IP.String`: dotted decimal for 4-byte and IPv4-mapped
  addresses; otherwise lowercase hex groups with the longest run of at least two zero
  groups compressed to `::` (the first such run on a tie, a single zero group kept).
- Errors in OPA's and Go's words: a bad CIDR is `eval_builtin_error`:
  `net.cidr_expand: invalid CIDR address: <text>`; a non-string operand is
  `eval_type_error`: `net.cidr_expand: operand 1 must be string but got <type>`.
