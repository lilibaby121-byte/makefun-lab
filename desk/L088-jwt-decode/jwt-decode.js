// L088-jwt-decode: io.jwt.decode. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/tokens.go builtinJWTDecode): the token must contain a
// period and split into exactly three sections. The header is base64url-decoded
// and read as a JSON object; a header carrying `enc` is a JWE and refused. The
// payload is base64url-decoded, and when the header's `cty` is "JWT" the payload
// text, trimmed of surrounding quotes, is itself decoded as a token, however
// deeply nested, and that innermost result stands. Otherwise the payload is a
// JSON object and the signature's decoded bytes are answered in lowercase hex:
// [header, payload, signature]. Nothing is verified.
//
// Each section is decoded as OPA's base64url.decode decodes: a byte length of
// 1 mod 4 is `illegal base64url string: <section>`; otherwise '=' padding is
// appended to a whole number of quanta and Go's URLEncoding reads it (CR and LF
// skipped, '=' only closing the last quantum), failing as
// `illegal base64 data at input byte <n>` with n a byte offset. L070's exported
// base64UrlDecode answers bytes or null and cannot carry those messages, so the
// section decoder below mirrors that algorithm for its errors. Decoded header
// and payload bytes are read as a Go string (a byte starting no well-formed
// UTF-8 sequence as U+FFFD) and parsed by L067's json.unmarshal machinery, so
// duplicate keys keep the last value and bad JSON keeps Go's words.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isObject } from '../core/value.js';
import { unmarshal } from './json-unmarshal.js';

const NAME = 'io.jwt.decode';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const HEX = '0123456789abcdef';

/**
 * The bytes of a token section under OPA's base64url decode (see the header
 * comment), or throws an Error whose message is that decode's failure text.
 * Values feed a bit accumulator; '=' may only close the final quantum, as
 * xx== or xxx=, and anything after it fails at its own offset. Offsets count
 * UTF-8 bytes (a lone surrogate as U+FFFD's three), CR and LF included in the
 * count but skipped by the scan, as Go's decoder does.
 */
function sectionBytes(text) {
  const chars = [];
  let offset = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (ch !== '\r' && ch !== '\n') chars.push([ch, offset]);
    offset += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  if (offset % 4 === 1) throw new Error(`illegal base64url string: ${text}`);
  for (let k = (4 - (offset % 4)) % 4; k > 0; k -= 1) {
    chars.push(['=', offset]);
    offset += 1;
  }
  const bad = (at) => {
    throw new Error(`illegal base64 data at input byte ${at}`);
  };
  const bytes = [];
  let acc = 0;
  let bits = 0;
  let p = 0;
  while (p < chars.length) {
    const start = p;
    const vals = [];
    while (vals.length < 4) {
      if (p >= chars.length) bad(chars[start][1]);
      const [ch, at] = chars[p];
      if (ch === '=') {
        if (vals.length < 2) bad(at);
        if (vals.length === 2) {
          if (p + 1 >= chars.length) bad(offset);
          if (chars[p + 1][0] !== '=') bad(at);
          p += 1;
        }
        p += 1;
        if (p < chars.length) bad(chars[p][1]);
        return bytes;
      }
      const v = ALPHABET.indexOf(ch);
      if (v < 0) bad(at);
      vals.push(v);
      acc = (acc << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((acc >> bits) & 0xff);
      }
      p += 1;
    }
  }
  return bytes;
}

/** The text of UTF-8 `bytes` as a Go string reads them: a malformed byte is U+FFFD. */
function textOf(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i];
    const width = lead < 0x80 ? 1 : lead >= 0xc2 && lead < 0xe0 ? 2
      : lead >= 0xe0 && lead < 0xf0 ? 3 : lead >= 0xf0 && lead < 0xf5 ? 4 : 0;
    let cp = width === 0 ? -1 : lead & [0, 0x7f, 0x1f, 0x0f, 0x07][width];
    for (let k = 1; cp >= 0 && k < width; k += 1) {
      const tail = bytes[i + k];
      if (tail === undefined || (tail & 0xc0) !== 0x80) cp = -1;
      else cp = (cp << 6) | (tail & 63);
    }
    const floor = [0, 0, 0x80, 0x800, 0x10000][width];
    if (cp < floor || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      out += '�';
      i += 1;
    } else {
      out += String.fromCodePoint(cp);
      i += width;
    }
  }
  return out;
}

/** The decoded text of section `text`, its failure named for the section `what`. */
function sectionText(text, what) {
  try {
    return textOf(sectionBytes(text));
  } catch (e) {
    throw builtinError(NAME, `JWT ${what} had invalid encoding: ${e.message}`);
  }
}

/** The JSON object of `text` (OPA's extractJSONObject), in OPA's error words. */
function jsonObject(text) {
  let value;
  try {
    value = unmarshal(NAME, text);
  } catch (e) {
    const raw = e.message.startsWith(`${NAME}: `) ? e.message.slice(NAME.length + 2) : e.message;
    throw builtinError(NAME, `invalid JSON: ${raw}`);
  }
  if (!isObject(value)) throw builtinError(NAME, 'decoded JSON type was not an Object');
  return value;
}

/** The header object of its decoded `text`: a JSON object, and no `enc` (no JWE). */
function headerOf(text) {
  let header;
  try {
    header = jsonObject(text);
  } catch (e) {
    throw builtinError(NAME, `bad JWT header: ${e.message.slice(NAME.length + 2)}`);
  }
  if (header.get('enc') !== undefined) {
    throw builtinError(NAME, 'JWT is a JWE object, which is not supported');
  }
  return header;
}

/** [header, payload, signature hex] of the token `text`, nested tokens unwrapped. */
function decodeToken(text) {
  if (!text.includes('.')) throw builtinError(NAME, 'encoded JWT had no period separators');
  const parts = text.split('.');
  if (parts.length !== 3) {
    throw builtinError(NAME, `encoded JWT must have 3 sections, found ${parts.length}`);
  }
  const header = headerOf(sectionText(parts[0], 'header'));
  const payloadText = sectionText(parts[1], 'payload');
  const cty = header.get('cty');
  if (cty !== undefined) {
    if (typeof cty !== 'string') {
      throw builtinError(NAME, 'interface conversion: cty is not a string');
    }
    if (cty === 'JWT') return decodeToken(payloadText.replace(/^["']+|["']+$/g, ''));
  }
  const payload = jsonObject(payloadText);
  let signature;
  try {
    signature = sectionBytes(parts[2]);
  } catch (e) {
    throw builtinError(NAME, `JWT signature had invalid encoding: ${e.message}`);
  }
  const hex = signature.map((b) => HEX[b >> 4] + HEX[b & 15]).join('');
  return arrayOf([header, payload, hex]);
}

defineBuiltin(NAME, {
  fn: ([token]) => decodeToken(operandOf(NAME, 1, token, 'string')),
});
