// L089-jwt-hs: io.jwt.verify_hs256, .verify_hs384, .verify_hs512. Its row is in
// DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/tokens.go builtinJWTVerifyHS): both operands are
// strings, the token first and the secret second, checked in that order. The
// token must contain a period and split into exactly three sections. That is
// the whole structural check: the header and payload are never decoded, so
// there is no alg, kid, iss, aud, exp or nbf validation here (that is
// io.jwt.decode_verify, out of scope) -- a token whose header says "none" or
// "HS512" still verifies under verify_hs256 when the HMAC matches, and an
// expired token verifies too. The MAC is HMAC (L087's export) over the raw
// bytes of "<header>.<payload>" under the secret's raw bytes, and the answer
// is whether it equals the signature section's decoded bytes, compared as
// Go's hmac.Equal compares. A wrong signature is false, never an error.
//
// The signature section decodes as OPA's base64url.decode decodes: unless it
// already ends in '=', padding is appended to a whole number of quanta, a byte
// length of 1 mod 4 failing as `illegal base64url string: <section>`; then
// Go's URLEncoding reads it (CR and LF skipped, '=' only closing the last
// quantum), a bad byte failing as `illegal base64 data at input byte <n>`
// with n a byte offset. Unlike io.jwt.decode, that failure is not wrapped in
// a "JWT signature had invalid encoding" prefix: OPA returns it bare, so here
// it carries only the builtin's own name. L070's exported base64UrlDecode
// answers bytes or null and cannot carry those messages, so the decoder below
// mirrors the algorithm for its errors. A lone surrogate is U+FFFD, as no Go
// string holds one.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { hmac } from './hmac.js';

// The UTF-8 bytes of a string: each code point's bytes by successive division,
// a lone surrogate read as U+FFFD.
function utf8Bytes(text) {
  const bytes = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) {
      bytes.push(cp);
    } else {
      const width = cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      const tail = [];
      for (let k = 1; k < width; k += 1) {
        tail.unshift(0x80 + (cp % 64));
        cp = Math.floor(cp / 64);
      }
      bytes.push([0, 0, 0xc0, 0xe0, 0xf0][width] + cp, ...tail);
    }
  }
  return bytes;
}

const VALUES = {};
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  .split('')
  .forEach((ch, i) => {
    VALUES[ch] = i;
  });

/**
 * The signature bytes of section `text` under OPA's base64url decode (see the
 * header comment), or throws the builtin error carrying that decode's failure
 * text. Offsets count UTF-8 bytes, CR and LF included in the count (and in
 * the length the padding decision reads) but skipped by the scan, as Go's
 * decoder does; appended '=' padding sits at the section's byte length.
 */
function signatureBytes(name, text) {
  const fail = (message) => {
    throw builtinError(name, message);
  };
  const byteLength = utf8Bytes(text).length;
  if (!text.endsWith('=') && byteLength % 4 === 1) {
    fail(`illegal base64url string: ${text}`);
  }
  const scan = [];
  let offset = 0;
  for (const ch of text) {
    if (ch !== '\r' && ch !== '\n') scan.push({ ch, at: offset });
    offset += utf8Bytes(ch).length;
  }
  if (!text.endsWith('=')) {
    for (let k = (4 - (byteLength % 4)) % 4; k > 0; k -= 1) {
      scan.push({ ch: '=', at: byteLength });
    }
  }
  const bytes = [];
  for (let p = 0; p < scan.length; p += 4) {
    const quad = scan.slice(p, p + 4);
    const vals = [];
    let closed = false;
    quad.forEach(({ ch, at }, j) => {
      if (closed && !(ch === '=' && j === 3 && vals.length === 2)) {
        fail(`illegal base64 data at input byte ${at}`);
      }
      if (ch === '=') {
        // '=' closes the quantum as xx== or xxx=, and nothing may follow it.
        if (j < 2) fail(`illegal base64 data at input byte ${at}`);
        if (j === 2 && (quad.length < 4 || quad[3].ch !== '=')) {
          fail(`illegal base64 data at input byte ${quad.length < 4 ? byteLength : at}`);
        }
        closed = true;
      } else if (VALUES[ch] === undefined) {
        fail(`illegal base64 data at input byte ${at}`);
      } else {
        vals.push(VALUES[ch]);
      }
    });
    if (quad.length < 4 && !closed) {
      fail(`illegal base64 data at input byte ${quad[0].at}`);
    }
    if (closed && p + 4 < scan.length) {
      fail(`illegal base64 data at input byte ${scan[p + 4].at}`);
    }
    const joined = vals.reduce((acc, v) => acc * 64 + v, 0) * 64 ** (4 - vals.length);
    bytes.push(Math.floor(joined / 65536) % 256);
    if (vals.length > 2) bytes.push(Math.floor(joined / 256) % 256);
    if (vals.length > 3) bytes.push(joined % 256);
  }
  return bytes;
}

/** Whether `token`'s signature is the `algorithm` HMAC of its head under `secret`. */
function verify(name, algorithm, token, secret) {
  if (!token.includes('.')) {
    throw builtinError(name, 'encoded JWT had no period separators');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw builtinError(name, `encoded JWT must have 3 sections, found ${parts.length}`);
  }
  const mac = hmac(algorithm, utf8Bytes(secret), utf8Bytes(`${parts[0]}.${parts[1]}`));
  const signature = signatureBytes(name, parts[2]);
  if (signature.length !== mac.length) return false;
  let diff = 0;
  signature.forEach((b, i) => {
    diff |= b ^ mac[i];
  });
  return diff === 0;
}

for (const [suffix, algorithm] of [['256', 'sha256'], ['384', 'sha384'], ['512', 'sha512']]) {
  const name = `io.jwt.verify_hs${suffix}`;
  defineBuiltin(name, {
    fn: ([token, secret]) => verify(
      name,
      algorithm,
      operandOf(name, 1, token, 'string'),
      operandOf(name, 2, secret, 'string'),
    ),
  });
}
