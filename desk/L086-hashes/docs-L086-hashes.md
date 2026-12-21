# L086-hashes: `crypto.md5`, `crypto.sha1`, `crypto.sha256`

Implements the three hash builtins in plain JavaScript (RFC 1321, FIPS 180-4), matching
OPA v1.23.0 (`v1/topdown/crypto.go`), and exports `digest(algorithm, bytes)` for L087.

## Semantics

- Each builtin takes one string, hashes its UTF-8 bytes (a lone surrogate as U+FFFD, as
  no Go string holds one), and answers the digest as lowercase hex: 32 characters for
  md5, 40 for sha1, 64 for sha256.
- A non-string operand is an `eval_type_error`:
  `crypto.md5: operand 1 must be string but got <type>` (likewise sha1/sha256). There is
  no other failure mode; every string hashes.
- `digest(algorithm, bytes)` is the shared export: `algorithm` is `'md5'`, `'sha1'` or
  `'sha256'`, `bytes` a `Uint8Array` or an array of byte numbers, and the answer is the
  raw digest as a `Uint8Array` (16/20/32 bytes). An unknown algorithm throws. L087
  builds HMAC on it; SHA-512 is L087's own, as this leaf's contract names only the three.

## Notes

- MD5's round constants are computed as `floor(abs(sin(i + 1)) * 2^32)`, their RFC 1321
  definition, instead of a 64-entry table.
- Padding is the shared Merkle-Damgard form (0x80, zeros, 64-bit bit length), the
  length little-endian for MD5 and big-endian for SHA-1/SHA-256.
