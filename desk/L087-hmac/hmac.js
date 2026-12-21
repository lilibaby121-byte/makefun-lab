// L087-hmac: crypto.hmac.md5, .sha1, .sha256, .sha512, crypto.hmac.equal. Its row is in
// DESIGN.md "Leaves".
//
// OPA (v1/topdown/crypto.go, hmacHelper) takes (message, key), both strings, HMACs the
// message's UTF-8 bytes under the key's UTF-8 bytes, and answers lowercase hex.
// builtinCryptoHmacEqual does NOT hex-decode: it hands the two strings' raw bytes to Go's
// hmac.Equal (subtle.ConstantTimeCompare), so any two equal strings are true, letter case
// matters, and unequal lengths are false; there is no hex error. MD5/SHA1/SHA256 digests
// come from L086's digest export; SHA-512 (and SHA-384, for L089's HS384) is this leaf's
// own, FIPS 180-4 over BigInt words. A lone surrogate is U+FFFD, as no Go string holds one.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { digest } from './hashes.js';

// The UTF-8 bytes of a string, walking code units so a surrogate pair joins and a lone
// surrogate becomes U+FFFD (three bytes, EF BF BD).
function utf8Bytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    let cp = s.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      const lo = s.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i += 1;
      } else cp = 0xfffd;
    } else if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 + (cp >> 6), 0x80 + (cp % 64));
    else if (cp < 0x10000) out.push(0xe0 + (cp >> 12), 0x80 + ((cp >> 6) % 64), 0x80 + (cp % 64));
    else {
      out.push(0xf0 + (cp >> 18), 0x80 + ((cp >> 12) % 64),
        0x80 + ((cp >> 6) % 64), 0x80 + (cp % 64));
    }
  }
  return out;
}

const MASK = (1n << 64n) - 1n;
const rotr64 = (x, n) => ((x >> BigInt(n)) | (x << BigInt(64 - n))) & MASK;

// FIPS 180-4 SHA-512 round constants: the fractional parts of the cube roots of the first
// 80 primes, as 64-bit words.
const K512 = [
  '428a2f98d728ae22', '7137449123ef65cd', 'b5c0fbcfec4d3b2f', 'e9b5dba58189dbbc',
  '3956c25bf348b538', '59f111f1b605d019', '923f82a4af194f9b', 'ab1c5ed5da6d8118',
  'd807aa98a3030242', '12835b0145706fbe', '243185be4ee4b28c', '550c7dc3d5ffb4e2',
  '72be5d74f27b896f', '80deb1fe3b1696b1', '9bdc06a725c71235', 'c19bf174cf692694',
  'e49b69c19ef14ad2', 'efbe4786384f25e3', '0fc19dc68b8cd5b5', '240ca1cc77ac9c65',
  '2de92c6f592b0275', '4a7484aa6ea6e483', '5cb0a9dcbd41fbd4', '76f988da831153b5',
  '983e5152ee66dfab', 'a831c66d2db43210', 'b00327c898fb213f', 'bf597fc7beef0ee4',
  'c6e00bf33da88fc2', 'd5a79147930aa725', '06ca6351e003826f', '142929670a0e6e70',
  '27b70a8546d22ffc', '2e1b21385c26c926', '4d2c6dfc5ac42aed', '53380d139d95b3df',
  '650a73548baf63de', '766a0abb3c77b2a8', '81c2c92e47edaee6', '92722c851482353b',
  'a2bfe8a14cf10364', 'a81a664bbc423001', 'c24b8b70d0f89791', 'c76c51a30654be30',
  'd192e819d6ef5218', 'd69906245565a910', 'f40e35855771202a', '106aa07032bbd1b8',
  '19a4c116b8d2d0c8', '1e376c085141ab53', '2748774cdf8eeb99', '34b0bcb5e19b48a8',
  '391c0cb3c5c95a63', '4ed8aa4ae3418acb', '5b9cca4f7763e373', '682e6ff3d6b2b8a3',
  '748f82ee5defb2fc', '78a5636f43172f60', '84c87814a1f0ab72', '8cc702081a6439ec',
  '90befffa23631e28', 'a4506cebde82bde9', 'bef9a3f7b2c67915', 'c67178f2e372532b',
  'ca273eceea26619c', 'd186b8c721c0c207', 'eada7dd6cde0eb1e', 'f57d4f7fee6ed178',
  '06f067aa72176fba', '0a637dc5a2c898a6', '113f9804bef90dae', '1b710b35131c471b',
  '28db77f523047d84', '32caab7b40c72493', '3c9ebe0a15c9bebc', '431d67c49c100d4c',
  '4cc5d4becb3e42b6', '597f299cfc657e2a', '5fcb6fab3ad6faec', '6c44198c4a475817',
].map((h) => BigInt(`0x${h}`));

// Initial hash values: fractional parts of square roots of the first 8 primes (SHA-512),
// and of primes 9-16 for SHA-384.
const IV512 = [
  '6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1',
  '510e527fade682d1', '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179',
].map((h) => BigInt(`0x${h}`));
const IV384 = [
  'cbbb9d5dc1059ed8', '629a292a367cd507', '9159015a3070dd17', '152fecd8f70e5939',
  '67332667ffc00b31', '8eb44a8768581511', 'db0c2e0d64f98fa7', '47b5481dbefa4fa4',
].map((h) => BigInt(`0x${h}`));

// One SHA-512-family digest: pad to a multiple of 128 with a 0x80, zeros and the 128-bit
// big-endian bit length, then 80 rounds per block. `outBytes` truncates (48 for SHA-384).
function sha512Family(bytes, iv, outBytes) {
  const data = [...bytes, 0x80];
  while (data.length % 128 !== 112) data.push(0);
  let bits = BigInt(bytes.length) * 8n;
  const lenBytes = new Array(16).fill(0);
  for (let k = 15; k >= 0 && bits > 0n; k -= 1) {
    lenBytes[k] = Number(bits & 0xffn);
    bits >>= 8n;
  }
  data.push(...lenBytes);
  const h = [...iv];
  for (let off = 0; off < data.length; off += 128) {
    const w = [];
    for (let i = 0; i < 80; i += 1) {
      if (i < 16) {
        let word = 0n;
        for (let k = 0; k < 8; k += 1) word = (word << 8n) | BigInt(data[off + i * 8 + k]);
        w.push(word);
      } else {
        const s0 = rotr64(w[i - 15], 1) ^ rotr64(w[i - 15], 8) ^ (w[i - 15] >> 7n);
        const s1 = rotr64(w[i - 2], 19) ^ rotr64(w[i - 2], 61) ^ (w[i - 2] >> 6n);
        w.push((w[i - 16] + s0 + w[i - 7] + s1) & MASK);
      }
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 80; i += 1) {
      const s1 = rotr64(e, 14) ^ rotr64(e, 18) ^ rotr64(e, 41);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + K512[i] + w[i]) & MASK;
      const s0 = rotr64(a, 28) ^ rotr64(a, 34) ^ rotr64(a, 39);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) & MASK;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) & MASK, c, b, a, (t1 + t2) & MASK];
    }
    const next = [a, b, c, d, e, f, g, hh];
    for (let i = 0; i < 8; i += 1) h[i] = (h[i] + next[i]) & MASK;
  }
  const out = [];
  for (const word of h) {
    for (let k = 7; k >= 0; k -= 1) out.push(Number((word >> BigInt(k * 8)) & 0xffn));
  }
  return Uint8Array.from(out.slice(0, outBytes));
}

// algorithm -> [block size, digest function over a byte array]
const ALGORITHMS = {
  md5: [64, (bytes) => digest('md5', bytes)],
  sha1: [64, (bytes) => digest('sha1', bytes)],
  sha256: [64, (bytes) => digest('sha256', bytes)],
  sha384: [128, (bytes) => sha512Family(bytes, IV384, 48)],
  sha512: [128, (bytes) => sha512Family(bytes, IV512, 64)],
};

// hmac(algorithm, key, message): the HMAC (a Uint8Array) of the bytes `message` under
// `key`, both Uint8Arrays or arrays of byte numbers. `algorithm` is 'md5', 'sha1',
// 'sha256', 'sha384' or 'sha512' (sha384 is exported for L089's verify_hs384; there is no
// crypto.hmac.sha384 builtin). A key longer than the block size is hashed first, a shorter
// one zero-padded, per RFC 2104. An unknown algorithm throws.
export function hmac(algorithm, key, message) {
  const entry = ALGORITHMS[algorithm];
  if (entry === undefined) throw new Error(`unknown hmac algorithm: ${algorithm}`);
  const [blockSize, hash] = entry;
  let keyBytes = [...key];
  if (keyBytes.length > blockSize) keyBytes = [...hash(keyBytes)];
  while (keyBytes.length < blockSize) keyBytes.push(0);
  const inner = hash([...keyBytes.map((b) => b ^ 0x36), ...message]);
  return hash([...keyBytes.map((b) => b ^ 0x5c), ...inner]);
}

const hexOf = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

for (const algorithm of ['md5', 'sha1', 'sha256', 'sha512']) {
  const name = `crypto.hmac.${algorithm}`;
  defineBuiltin(name, {
    fn: ([message, key]) => {
      const messageBytes = utf8Bytes(operandOf(name, 1, message, 'string'));
      const keyBytes = utf8Bytes(operandOf(name, 2, key, 'string'));
      return hexOf(hmac(algorithm, keyBytes, messageBytes));
    },
  });
}

// Go's hmac.Equal over the raw string bytes: constant-time in spirit (every byte is
// compared), false at once only on a length mismatch.
defineBuiltin('crypto.hmac.equal', {
  fn: ([mac1, mac2]) => {
    const a = utf8Bytes(operandOf('crypto.hmac.equal', 1, mac1, 'string'));
    const b = utf8Bytes(operandOf('crypto.hmac.equal', 2, mac2, 'string'));
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
    return diff === 0;
  },
});
