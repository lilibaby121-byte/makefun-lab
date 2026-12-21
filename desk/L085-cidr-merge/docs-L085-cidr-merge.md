# L085-cidr-merge: `net.cidr_merge`

Implements `net.cidr_merge` matching OPA v1.23.0 (`v1/topdown/cidr.go`
`builtinNetCIDRMerge` over `internal/cidr/merge`, Cilium's algorithm), reusing L082's
`parseIP`/`parseCIDR`.

## Semantics

- The operand is an array or set of strings; anything else is
  `net.cidr_merge: operand must be an array`, a non-string element
  `net.cidr_merge: element must be string`, both in iteration order. The empty input
  is the empty set, and the answer is a set of CIDR strings.
- Each element is tried as an IP first: an IPv4 (dotted or IPv4-mapped) becomes a
  network with Go's classful `DefaultMask` (A /8, B /16, C /24), host bits kept in
  the stored address, so a lone `192.0.2.112` answers `192.0.2.112/24`; a plain IPv6
  is refused with `net.cidr_merge: IPv6 invalid: needs prefix length`. Anything else
  must parse as a CIDR, failing as Go's `invalid CIDR address: <text>`.
- Every network becomes its [first, last] range as 16 bytes, IPv4 ranges in mapped
  form, so mapped and dotted forms merge together (`::ffff:10.0.0.0/104` plus
  `11.0.0.0/8` is `10.0.0.0/7`). Ranges sort by last then first address and merge
  backwards whenever one overlaps or abuts its predecessor.
- An unmerged range answers its original network's Go `IPNet.String` (a mapped /104
  prints as the dotted /8); a merged range is re-split into the smallest CIDR list
  covering it, by partitioning the spanning CIDR at both bounds.
