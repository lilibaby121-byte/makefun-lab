// L072-uri byte plumbing: Go strings are bytes, so the parse runs on the
// UTF-8 form of the operand (a lone surrogate as U+FFFD, as no Go string
// holds one) and answers read back through Go's utf8 decoding, a byte that
// starts no well-formed sequence as U+FFFD. Quote is strconv.Quote, which
// net/url's errors use for the URL, the port and the bad escape.

const REPLACEMENT = 0xfffd;

/** The UTF-8 bytes of `s`. */
export function bytesOf(s) {
  const out = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = REPLACEMENT;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else {
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return out;
}

// Go's utf8.DecodeRune at `i`: [code point, size], a malformed, overlong,
// surrogate or out-of-range sequence as [U+FFFD, 1].
function decodeRune(bytes, i) {
  const lead = bytes[i];
  if (lead < 0x80) return [lead, 1];
  const size = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 0;
  if (size === 0 || lead > 0xf4 || i + size > bytes.length) return [REPLACEMENT, 1];
  let cp = lead & (0x7f >> size);
  for (let k = 1; k < size; k += 1) {
    const tail = bytes[i + k];
    if (tail < 0x80 || tail > 0xbf) return [REPLACEMENT, 1];
    cp = cp * 64 + (tail & 0x3f);
  }
  const floor = [0, 0, 0x80, 0x800, 0x10000][size];
  const bad = cp < floor || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff);
  return bad ? [REPLACEMENT, 1] : [cp, size];
}

/** The text of UTF-8 `bytes` as a Go string reads them. */
export function textOf(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const [cp, size] = decodeRune(bytes, i);
    out += String.fromCodePoint(cp);
    i += size;
  }
  return out;
}

const NAMED = new Map([[7, '\\a'], [8, '\\b'], [9, '\\t'], [10, '\\n'], [11, '\\v'], [12, '\\f'], [13, '\\r']]);
const PRINTABLE = /[\p{L}\p{M}\p{N}\p{P}\p{S}]/u;
const hex = (cp, width) => cp.toString(16).padStart(width, '0');

// One rune of strconv.Quote: printable runes (and the ASCII space) stand,
// the rest escape as Go writes them, a malformed byte as \x of itself.
function quoteRune(bytes, i, cp, size) {
  const ch = String.fromCodePoint(cp);
  if (size === 1 && bytes[i] >= 0x80) return `\\x${hex(bytes[i], 2)}`;
  if (ch === '"' || ch === '\\') return `\\${ch}`;
  if (NAMED.has(cp)) return NAMED.get(cp);
  if (cp === 0x20 || PRINTABLE.test(ch)) return ch;
  if (cp < 0x80) return `\\x${hex(cp, 2)}`;
  return cp < 0x10000 ? `\\u${hex(cp, 4)}` : `\\U${hex(cp, 8)}`;
}

/** strconv.Quote of a byte string. */
export function quoteBytes(bytes) {
  let out = '"';
  for (let i = 0; i < bytes.length;) {
    const [cp, size] = decodeRune(bytes, i);
    out += quoteRune(bytes, i, cp, size);
    i += size;
  }
  return `${out}"`;
}
