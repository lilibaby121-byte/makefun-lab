// L070-base64-hex: base64.encode, .decode, .is_valid, base64url.encode, .encode_no_pad, .decode, hex.encode,
// .decode (UTF-8 bytes in strings). Its row is in DESIGN.md "Leaves".
//
// OPA's encodings (v1/topdown/encoding.go) are Go's: base64.StdEncoding for base64.*, base64.URLEncoding
// (padded) for base64url.encode, base64.RawURLEncoding for base64url.encode_no_pad, and a base64url.decode
// that takes either padded or unpadded text, with two error forms (see decodeUrl). hex.* is Go's encoding/hex, lowercase on encode. Strings are
// their UTF-8 bytes (a lone surrogate as U+FFFD, as no Go string holds one); decoded bytes read back as a
// Go string, each byte that starts no well-formed UTF-8 sequence as U+FFFD. A decode failure is Go's error
// in OPA's words: `illegal base64 data at input byte <n>` or `encoding/hex: ...`.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const REPLACEMENT = String.fromCodePoint(0xfffd);

// The UTF-8 bytes of a string, a lone surrogate written as U+FFFD.
function utf8Of(s) {
  const out = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    const n = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    const tail = [];
    for (let k = 1; k < n; k += 1) {
      tail.unshift(0x80 | (cp & 63));
      cp >>= 6;
    }
    out.push(n === 1 ? cp : ((0xff00 >> n) & 0xff) | cp, ...tail);
  }
  return out;
}

// The text of UTF-8 bytes, each byte that starts no well-formed sequence read as U+FFFD (Go's utf8.DecodeRune).
function textOf(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    const n = b < 0x80 ? 1 : b >= 0xc2 && b < 0xe0 ? 2 : b >= 0xe0 && b < 0xf0 ? 3 : b >= 0xf0 && b < 0xf5 ? 4 : 0;
    const tail = bytes.slice(i + 1, i + n);
    if (n === 0 || tail.length < n - 1 || tail.some((t) => (t & 0xc0) !== 0x80)) {
      out += REPLACEMENT;
      i += 1;
    } else {
      const cp = n === 1 ? b : tail.reduce((acc, t) => (acc << 6) | (t & 63), b & (0xff >> (n + 1)));
      const ok = (n === 2 || cp >= [0, 0, 0, 0x800, 0x10000][n]) && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff);
      out += ok ? String.fromCodePoint(cp) : REPLACEMENT;
      i += ok ? n : 1;
    }
  }
  return out;
}

// Go's base64 encode of `bytes` over `alphabet`, padded unless `pad` is false.
function encode64(bytes, alphabet, pad) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) out += alphabet[((b & 15) << 2) | (c >> 6)];
    else if (pad) out += '=';
    if (i + 2 < bytes.length) out += alphabet[c & 63];
    else if (pad) out += '=';
  }
  return out;
}

// The bytes of one quantum of 2-4 alphabet values.
function quantumBytes(vals) {
  const bytes = [(vals[0] << 2) | (vals[1] >> 4)];
  if (vals.length > 2) bytes.push(((vals[1] & 15) << 4) | (vals[2] >> 2));
  if (vals.length > 3) bytes.push(((vals[2] & 3) << 6) | vals[3]);
  return bytes;
}

// Go's base64 decode of `text` over `alphabet`: {bytes} or {error: <input byte index>}.
// CR and LF are skipped anywhere, error indices still counting them. With `pad`
// (StdEncoding/URLEncoding) the text must be whole 4-character quanta, '=' only
// closing the last one (xx== or xxx=); an unpadded tail errors at its quantum's
// start, a lone closing '=' (xx=) at the end of the string, and anything after a
// padded quantum at its own index. Without `pad` (RawURLEncoding) '=' is illegal
// and a final partial quantum of 2 or 3 characters is allowed.
function decode64(text, alphabet, pad) {
  const chars = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '\r' && text[i] !== '\n') chars.push([text[i], i]);
  }
  const bytes = [];
  let p = 0;
  while (p < chars.length) {
    const start = p;
    const vals = [];
    while (vals.length < 4) {
      if (p >= chars.length) {
        if (pad || vals.length === 1) return { error: chars[start][1] };
        bytes.push(...quantumBytes(vals));
        return { bytes };
      }
      const ch = chars[p][0];
      if (ch === '=' && pad) {
        if (vals.length < 2) return { error: chars[p][1] };
        if (vals.length === 2) {
          if (p + 1 >= chars.length) return { error: text.length };
          if (chars[p + 1][0] !== '=') return { error: chars[p][1] };
          p += 1;
        }
        p += 1;
        bytes.push(...quantumBytes(vals));
        return p < chars.length ? { error: chars[p][1] } : { bytes };
      }
      const v = alphabet.indexOf(ch);
      if (v < 0) return { error: chars[p][1] };
      vals.push(v);
      p += 1;
    }
    bytes.push(...quantumBytes(vals));
  }
  return { bytes };
}

// OPA's base64url decode: text ending in '=' goes through the padded URLEncoding
// and fails in Go's words; unpadded text goes through RawURLEncoding and fails as
// `illegal base64url string: <text>`. Returns {bytes} or {error: <message>}.
function decodeUrl(text) {
  const pad = text.endsWith('=');
  const r = decode64(text, URL, pad);
  if (r.error === undefined) return r;
  return { error: pad ? `illegal base64 data at input byte ${r.error}` : `illegal base64url string: ${text}` };
}

// base64UrlDecode(text): the bytes of the base64url `text`, padded or not, or null.
export function base64UrlDecode(text) {
  if (typeof text !== 'string') return null;
  const r = decodeUrl(text);
  return r.error === undefined ? r.bytes : null;
}

const stringArg = (name, x) => operandOf(name, 1, x, 'string');

defineBuiltin('base64.encode', { fn: ([x]) => encode64(utf8Of(stringArg('base64.encode', x)), STD, true) });
defineBuiltin('base64.decode', {
  fn: ([x]) => {
    const text = stringArg('base64.decode', x);
    const r = decode64(text, STD, true);
    if (r.error !== undefined) {
      throw builtinError('base64.decode', `illegal base64 data at input byte ${r.error}`);
    }
    return textOf(r.bytes);
  },
});
defineBuiltin('base64.is_valid', {
  fn: ([x]) => decode64(stringArg('base64.is_valid', x), STD, true).error === undefined,
});
defineBuiltin('base64url.encode', { fn: ([x]) => encode64(utf8Of(stringArg('base64url.encode', x)), URL, true) });
defineBuiltin('base64url.encode_no_pad', {
  fn: ([x]) => encode64(utf8Of(stringArg('base64url.encode_no_pad', x)), URL, false),
});
defineBuiltin('base64url.decode', {
  fn: ([x]) => {
    const text = stringArg('base64url.decode', x);
    const r = decodeUrl(text);
    if (r.error !== undefined) throw builtinError('base64url.decode', r.error);
    return textOf(r.bytes);
  },
});

const HEX = '0123456789abcdef';

defineBuiltin('hex.encode', {
  fn: ([x]) => utf8Of(stringArg('hex.encode', x)).map((b) => HEX[b >> 4] + HEX[b & 15]).join(''),
});
defineBuiltin('hex.decode', {
  fn: ([x]) => {
    const text = stringArg('hex.decode', x);
    const bytes = [];
    for (let i = 0; i + 1 < text.length; i += 2) {
      const pair = [HEX.indexOf(text[i].toLowerCase()), HEX.indexOf(text[i + 1].toLowerCase())];
      const bad = pair.findIndex((v) => v < 0);
      if (bad >= 0) {
        const ch = text[i + bad];
        const cp = ch.codePointAt(0);
        const shown = cp >= 0x20 && cp < 0x7f ? ` '${ch}'` : '';
        const hex = cp.toString(16).toUpperCase().padStart(4, '0');
        throw builtinError('hex.decode', `encoding/hex: invalid byte: U+${hex}${shown}`);
      }
      bytes.push((pair[0] << 4) | pair[1]);
    }
    if (text.length % 2 !== 0) throw builtinError('hex.decode', 'encoding/hex: odd length hex string');
    return textOf(bytes);
  },
});
