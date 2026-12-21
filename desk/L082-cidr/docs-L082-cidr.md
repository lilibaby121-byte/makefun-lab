# L082-cidr: `net.cidr_is_valid`, `net.cidr_contains`, `net.cidr_intersects`

Implements the three CIDR builtins matching OPA v1.23.0 (`v1/topdown/cidr.go`) over Go's
`net.ParseCIDR` / `net.ParseIP` / `IPNet.Contains`, and exports `parseCIDR(text)` and
`parseIP(text)` for L083–L085.

## Semantics

- Parsing is Go's, through `netip.ParseAddr`: the first `.`, `:` or `%` decides the family;
  IPv4 octets take no leading zero and are at most 255; IPv6 groups are at most 4 hex digits,
  one `::` stands for at least one zero group, and an embedded IPv4 is only the final two
  groups. A `%zone` is parsed and then refused, so `fe80::1%eth0/64` is invalid. An
  IPv4-mapped IPv6 address (`::ffff:1.2.3.0`) is a 128-bit address, a dotted IPv4 32-bit.
  The mask is `dtoi`'s decimal — digits only, leading zeros allowed (`/08` is `/8`), no
  dotted netmask, at most the address length. Host bits are masked off, not refused.
- `net.cidr_is_valid` never throws: a non-string operand, or a string `ParseCIDR` refuses
  (a bare IP included), is `false`.
- `net.cidr_contains(cidr, cidr_or_ip)`: the first operand must be a CIDR; the second is
  tried as an IP first, then as a CIDR. Containment is Go's `IPNet.Contains`, where an
  IPv4-mapped address or network collapses to 4 bytes — `::ffff:0:0/96` contains IPv4
  addresses, `::/0` contains none, and unlike families never contain — with OPA's plain-IPv6
  prefix comparison (`ones` and the masked network address) when both networks are plain
  IPv6, where `Contains` would lose a last address of mapped form (`::/80` contains itself).
- `net.cidr_intersects(cidr1, cidr2)` is either network's masked address contained in the
  other, so host bits never widen a network.
- Errors in OPA's and Go's words: a bad CIDR is `eval_builtin_error`:
  `<name>: invalid CIDR address: <text>`; a `cidr_contains` second operand that is neither
  IP nor CIDR is `<name>: not a valid textual representation of an IP address or CIDR:
  <text>`. Type errors name operand 1 for either operand, as OPA hard-codes the position:
  `<name>: operand 1 must be string but got <type>`.

## Exports

- `parseCIDR(text)` answers `{ip, bits, ones, mask, addr}` or `null`: `ip` is Go's
  `IPNet.IP`, the masked network address (4 bytes for a dotted IPv4, 16 otherwise), `bits`
  the address length (32 or 128), `ones` the prefix length, `mask` the mask bytes, and
  `addr` the unmasked address in 16-byte form.
- `parseIP(text)` answers `{bytes, bits, is4}` or `null`: `bytes` is the 16-byte form Go's
  `ParseIP` returns (IPv4-mapped for a dotted IPv4), `bits` 32 for a dotted IPv4 and 128
  otherwise.
