// L071-urlquery: urlquery.encode, .decode, .encode_object, .decode_object (Go's net/url). Its row is in DESIGN.md
// "Leaves".
//
// OPA (v1/topdown/encoding.go) is a thin skin over net/url: encode is url.QueryEscape,
// decode is url.QueryUnescape, decode_object is url.ParseQuery (its error returned,
// the partial values dropped), and encode_object runs the operand through ast.JSON
// into a map, fills url.Values (a string value Set, an array or set value Added
// element by element) and answers Values.Encode, keys sorted. A non-string object
// key reaches that map as its own JSON text, as ast.JSON writes it. Strings are
// their UTF-8 bytes (a lone surrogate as U+FFFD, as no Go string holds one); decoded
// bytes read back as a Go string, a byte that starts no well-formed UTF-8 sequence
// as U+FFFD.

import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import {
  arrayOf, compareStrings, isArray, isObject, isSet, isString, objectOf,
} from '../core/value.js';

const HEX = '0123456789ABCDEF';
const REPLACEMENT = 0xfffd;

// The UTF-8 bytes of `s`, a lone surrogate written as U+FFFD: each code point
// fills its sequence from the tail, six bits at a time, behind a lead byte.
const LEAD_BYTES = [0, 0, 0xc0, 0xe0, 0xf0];

function bytesOf(s) {
  const out = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = REPLACEMENT;
    const size = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    const seq = new Array(size);
    for (let k = size - 1; k > 0; k -= 1) {
      seq[k] = 0x80 + (cp % 64);
      cp = Math.floor(cp / 64);
    }
    seq[0] = LEAD_BYTES[size] + cp;
    out.push(...seq);
  }
  return out;
}

// Go's utf8.DecodeRune over `bytes` at `i`: [code point, size], a malformed or
// truncated sequence as [U+FFFD, 1]. The second byte's range is what rejects
// overlong forms, surrogates and values past U+10FFFF.
function decodeRune(bytes, i) {
  const b = bytes[i];
  if (b < 0x80) return [b, 1];
  const ranges = [
    [0xc2, 0xdf, 0x80, 0xbf, 2], [0xe0, 0xe0, 0xa0, 0xbf, 3], [0xe1, 0xec, 0x80, 0xbf, 3],
    [0xed, 0xed, 0x80, 0x9f, 3], [0xee, 0xef, 0x80, 0xbf, 3], [0xf0, 0xf0, 0x90, 0xbf, 4],
    [0xf1, 0xf3, 0x80, 0xbf, 4], [0xf4, 0xf4, 0x80, 0x8f, 4],
  ];
  const row = ranges.find(([lo, hi]) => b >= lo && b <= hi);
  if (row === undefined || i + row[4] > bytes.length) return [REPLACEMENT, 1];
  const second = bytes[i + 1];
  if (second < row[2] || second > row[3]) return [REPLACEMENT, 1];
  let cp = b % (2 ** (8 - row[4]));
  for (let k = 1; k < row[4]; k += 1) {
    const tail = bytes[i + k];
    if (tail < 0x80 || tail > 0xbf) return [REPLACEMENT, 1];
    cp = cp * 64 + (tail % 64);
  }
  return [cp, row[4]];
}

// The text of UTF-8 `bytes` as a Go string reads them.
function textOf(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const [cp, size] = decodeRune(bytes, i);
    out += String.fromCodePoint(cp);
    i += size;
  }
  return out;
}

const NAMED_ESCAPES = { 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n', 11: '\\v', 12: '\\f', 13: '\\r' };
const PRINTABLE = /[\p{L}\p{M}\p{N}\p{P}\p{S}]/u;

// Go's strconv.Quote of a byte string: printable runes stand, the rest escape as
// \x, \u or \U, a malformed byte as \x of itself. EscapeError quotes its slice so.
function quoteBytes(bytes) {
  let out = '"';
  for (let i = 0; i < bytes.length;) {
    const [cp, size] = decodeRune(bytes, i);
    const ch = String.fromCodePoint(cp);
    if (cp === REPLACEMENT && size === 1 && bytes[i] >= 0x80) {
      out += `\\x${bytes[i].toString(16).padStart(2, '0')}`;
    } else if (ch === '"' || ch === '\\') out += `\\${ch}`;
    else if (NAMED_ESCAPES[cp] !== undefined) out += NAMED_ESCAPES[cp];
    else if (cp === 0x20 || PRINTABLE.test(ch)) out += ch;
    else if (cp < 0x80) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (cp < 0x10000) out += `\\u${cp.toString(16).padStart(4, '0')}`;
    else out += `\\U${cp.toString(16).padStart(8, '0')}`;
    i += size;
  }
  return `${out}"`;
}

// url.QueryEscape: alphanumerics and -_.~ stand, a space is '+', every other byte
// of the UTF-8 form is %XX in uppercase hex.
function queryEscape(s) {
  let out = '';
  for (const b of bytesOf(s)) {
    const alnum = (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a);
    if (alnum || b === 0x2d || b === 0x5f || b === 0x2e || b === 0x7e) out += String.fromCharCode(b);
    else if (b === 0x20) out += '+';
    else out += `%${HEX[b >> 4]}${HEX[b % 16]}`;
  }
  return out;
}

const hexValue = (b) => {
  if (b >= 0x30 && b <= 0x39) return b - 0x30;
  if (b >= 0x41 && b <= 0x46) return b - 0x37;
  if (b >= 0x61 && b <= 0x66) return b - 0x57;
  return -1;
};

// url.QueryUnescape of `s` under builtin `name`: '+' is a space, %XX a byte; a '%'
// not followed by two hex digits is Go's EscapeError over the three bytes from it
// (fewer at the end of the string), quoted.
function queryUnescape(name, s) {
  const bytes = bytesOf(s);
  const out = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0x2b) out.push(0x20);
    else if (b !== 0x25) out.push(b);
    else {
      const hi = i + 2 < bytes.length ? hexValue(bytes[i + 1]) : -1;
      const lo = i + 2 < bytes.length ? hexValue(bytes[i + 2]) : -1;
      if (hi < 0 || lo < 0) {
        throw builtinError(name, `invalid URL escape ${quoteBytes(bytes.slice(i, i + 3))}`);
      }
      out.push(hi * 16 + lo);
      i += 2;
    }
  }
  return textOf(out);
}

// The JSON text of a value, as ast.JSON plus Go's encoder write it: a non-string
// object key becomes this text, object keys sorted, <, > and & escaped.
const JSON_ESCAPES = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '<': '\\u003c', '>': '\\u003e', '&': '\\u0026',
  '\u2028': '\\u2028', '\u2029': '\\u2029' };

function jsonText(v) {
  if (v === null || v === true || v === false) return String(v);
  if (isString(v)) {
    let out = '"';
    for (const ch of v) {
      if (JSON_ESCAPES[ch] !== undefined) out += JSON_ESCAPES[ch];
      else if (ch === '"' || ch === '\\') out += `\\${ch}`;
      else if (ch < ' ') out += `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`;
      else out += ch;
    }
    return `${out}"`;
  }
  if (isArray(v) || isSet(v)) {
    const parts = [];
    for (const item of isSet(v) ? v.values() : v) parts.push(jsonText(item));
    return `[${parts.join(',')}]`;
  }
  if (isObject(v)) {
    const fields = new Map();
    for (const [k, x] of v.entries()) fields.set(isString(k) ? k : jsonText(k), x);
    const parts = [...fields.keys()].sort(compareStrings)
      .map((k) => `${jsonText(k)}:${jsonText(fields.get(k))}`);
    return `{${parts.join(',')}}`;
  }
  return v.text;
}

const ENCODE_OBJECT = 'urlquery.encode_object';

// The string values of one encode_object entry: a string alone, an array's or a
// set's elements in order (a set in set order); anything else, or a non-string
// element, is OPA's operand error.
function entryValues(value) {
  if (isString(value)) return [value];
  if (isArray(value) || isSet(value)) {
    const items = isSet(value) ? value.values() : value;
    if (items.every(isString)) return items;
  }
  throw operandError(ENCODE_OBJECT, 1, 'values must be string, array[string], or set[string]');
}

function encodeObject(x) {
  const obj = operandOf(ENCODE_OBJECT, 1, x, 'object');
  const byKey = new Map();
  for (const [k, v] of obj.entries()) {
    byKey.set(isString(k) ? k : jsonText(k), entryValues(v));
  }
  const pairs = [];
  for (const key of [...byKey.keys()].sort(compareStrings)) {
    for (const v of byKey.get(key)) pairs.push(`${queryEscape(key)}=${queryEscape(v)}`);
  }
  return pairs.join('&');
}

const DECODE_OBJECT = 'urlquery.decode_object';

// url.ParseQuery as OPA gives it: '&'-separated key=value (no '=' an empty value,
// an empty segment skipped), each side QueryUnescaped, repeated keys an array in
// order. A segment holding ';' and a bad escape are errors; Go keeps the first
// escape error but a semicolon error overwrites whatever came before it, and OPA
// returns the error, dropping the values parsed so far.
function decodeObject(s) {
  const byKey = new Map();
  let failure = null;
  for (const segment of s.split('&')) {
    if (segment.includes(';')) {
      failure = builtinError(DECODE_OBJECT, 'invalid semicolon separator in query');
      continue;
    }
    if (segment === '') continue;
    const eq = segment.indexOf('=');
    const rawKey = eq < 0 ? segment : segment.slice(0, eq);
    const rawValue = eq < 0 ? '' : segment.slice(eq + 1);
    try {
      const key = queryUnescape(DECODE_OBJECT, rawKey);
      const value = queryUnescape(DECODE_OBJECT, rawValue);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(value);
    } catch (err) {
      if (failure === null) failure = err;
    }
  }
  if (failure !== null) throw failure;
  return objectOf([...byKey].map(([k, vs]) => [k, arrayOf(vs)]));
}

defineBuiltin('urlquery.encode', {
  fn: ([x]) => queryEscape(operandOf('urlquery.encode', 1, x, 'string')),
});
defineBuiltin('urlquery.decode', {
  fn: ([x]) => queryUnescape('urlquery.decode', operandOf('urlquery.decode', 1, x, 'string')),
});
defineBuiltin(ENCODE_OBJECT, { fn: ([x]) => encodeObject(x) });
defineBuiltin(DECODE_OBJECT, {
  fn: ([x]) => decodeObject(operandOf(DECODE_OBJECT, 1, x, 'string')),
});
