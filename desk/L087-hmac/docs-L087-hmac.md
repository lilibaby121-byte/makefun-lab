# L087-hmac: `crypto.hmac.md5`, `.sha1`, `.sha256`, `.sha512`, `crypto.hmac.equal`

Implements the five HMAC builtins matching OPA v1.23.0 (`v1/topdown/crypto.go`,
`hmacHelper` and `builtinCryptoHmacEqual`), and exports `hmac(algorithm, key, message)`
for L089.

## Semantics

- `crypto.hmac.<alg>(message, key)`: message first, key second, both strings. The HMAC
  is over the message's UTF-8 bytes under the key's UTF-8 bytes (a lone surrogate as
  U+FFFD, as no Go string holds one), answered as lowercase hex: 32 characters for md5,
  40 for sha1, 64 for sha256, 128 for sha512. There is no `crypto.hmac.sha384` builtin.
- `crypto.hmac.equal(mac1, mac2)` does **not** hex-decode. OPA hands the two strings'
  raw bytes to Go's `hmac.Equal` (`subtle.ConstantTimeCompare`): any two equal strings
  are `true` (hex or not), letter case matters (`"31b6"` vs `"31B6"` is `false`), and
  unequal lengths are `false`. There is no hex error to report.
- A non-string operand is an `eval_type_error`, operand 1 checked before operand 2:
  `crypto.hmac.md5: operand 1 must be string but got <type>`,
  `crypto.hmac.equal: operand 2 must be string but got <type>`, and so on. There is no
  other failure mode; every pair of strings MACs/compares.
- `hmac(algorithm, key, message)` is the shared export: `algorithm` is `'md5'`, `'sha1'`,
  `'sha256'`, `'sha384'` or `'sha512'` (sha384 exists only here, for L089's
  `verify_hs384`), `key` and `message` are `Uint8Array`s or arrays of byte numbers, and
  the answer is the raw MAC as a `Uint8Array` (16/20/32/48/64 bytes). A key longer than
  the block size (64, or 128 for sha384/sha512) is hashed first, a shorter one
  zero-padded (RFC 2104). An unknown algorithm throws.

## Notes

- MD5/SHA1/SHA256 digests come from L086's `digest` export; SHA-512/SHA-384 is this
  leaf's own FIPS 180-4 implementation over BigInt 64-bit words (128-byte blocks, 128-bit
  big-endian bit length; SHA-384 is its own initial values truncated to 48 bytes).
