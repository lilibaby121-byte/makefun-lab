// L072-uri: netip.ParseAddr over bytes, as Go's net/url calls it for a
// bracketed host. Only the verdict matters here (parses or not, IPv4 or
// not), so the address bytes are not kept; the errors are netip's verbatim,
// quoting the whole input and, where Go gives one, the unparsed remainder.

import { quoteBytes } from './bytes.js';

const fail = (message) => {
  throw new Error(message);
};
const isDigit = (c) => c >= 0x30 && c <= 0x39;
const isHex = (c) => isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
const unhex = (c) => (isDigit(c) ? c - 0x30 : (c & 0xdf) - 0x37);
const hasPrefix = (bytes, text) => text.split('').every((ch, i) => bytes[i] === ch.charCodeAt(0));

const addrError = (input, msg, at) => fail(
  `ParseAddr(${quoteBytes(input)}): ${msg}${at === undefined ? '' : ` (at ${quoteBytes(at)})`}`,
);

// netip's parseIPv4Fields over input[off:end], filling fields; `input` is the
// whole address, which the error quotes.
function ipv4Fields(input, off, end, fields) {
  const s = input.slice(off, end);
  let val = 0;
  let pos = 0;
  let digLen = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (isDigit(c)) {
      if (digLen === 1 && val === 0) addrError(input, 'IPv4 field has octet with leading zero');
      val = val * 10 + c - 0x30;
      digLen += 1;
      if (val > 255) addrError(input, 'IPv4 field has value >255');
    } else if (c === 0x2e) {
      if (i === 0 || i === s.length - 1 || s[i - 1] === 0x2e) {
        addrError(input, 'IPv4 field must have at least one digit', s.slice(i));
      }
      if (pos === 3) addrError(input, 'IPv4 address too long');
      fields[pos] = val;
      pos += 1;
      val = 0;
      digLen = 0;
    } else addrError(input, 'unexpected character', s.slice(i));
  }
  if (pos < 3) addrError(input, 'IPv4 address too short');
  fields[3] = val;
}

// One hex group at the head of `s`: [value, digits], netip's errors.
function hexGroup(input, s) {
  let acc = 0;
  let off = 0;
  while (off < s.length && isHex(s[off])) {
    acc = acc * 16 + unhex(s[off]);
    off += 1;
    if (off > 4) addrError(input, 'each group must have 4 or less digits', s);
    if (acc > 0xffff) addrError(input, 'IPv6 field has value >=2^16', s);
  }
  if (off === 0) addrError(input, 'each colon-separated field must have at least one digit', s);
  return [acc, off];
}

// The zone split off an IPv6 address: [address, zone], the zone non-empty
// when the '%' stands.
function splitZone(input) {
  const pct = input.indexOf(0x25);
  if (pct === -1) return [input, []];
  const zone = input.slice(pct + 1);
  if (zone.length === 0) addrError(input, 'zone must be a non-empty string');
  return [input.slice(0, pct), zone];
}

// netip's parseIPv6, answering only whether it parses (the address itself
// is not read).
function parseIPv6(input) {
  let [s, zone] = splitZone(input);
  let ellipsis = -1;
  if (hasPrefix(s, '::')) {
    ellipsis = 0;
    s = s.slice(2);
    if (s.length === 0) return;
  }
  let i = 0;
  while (i < 16) {
    const [, off] = hexGroup(input, s);
    if (s[off] === 0x2e) {
      if (ellipsis < 0 && i !== 12) {
        addrError(input, 'embedded IPv4 address must replace the final 2 fields of the address', s);
      }
      if (i + 4 > 16) addrError(input, 'too many hex fields to fit an embedded IPv4 at the end of the address', s);
      const end = input.length - (zone.length > 0 ? zone.length + 1 : 0);
      ipv4Fields(input, end - s.length, end, [0, 0, 0, 0]);
      s = [];
      i += 4;
      break;
    }
    i += 2;
    s = s.slice(off);
    if (s.length === 0) break;
    if (s[0] !== 0x3a) addrError(input, 'unexpected character, want colon', s);
    if (s.length === 1) addrError(input, 'colon must be followed by more characters', s);
    s = s.slice(1);
    if (s[0] === 0x3a) {
      if (ellipsis >= 0) addrError(input, 'multiple :: in address', s);
      ellipsis = i;
      s = s.slice(1);
      if (s.length === 0) break;
    }
  }
  if (s.length !== 0) addrError(input, 'trailing garbage after address', s);
  if (i < 16 && ellipsis < 0) addrError(input, 'address string too short');
  if (i >= 16 && ellipsis >= 0) addrError(input, 'the :: must expand to at least one field of zeros');
}

/** netip.ParseAddr, answering whether the address is IPv4. */
export function parseAddr(bytes) {
  for (const c of bytes) {
    if (c === 0x2e) {
      ipv4Fields(bytes, 0, bytes.length, [0, 0, 0, 0]);
      return true;
    }
    if (c === 0x3a) {
      parseIPv6(bytes);
      return false;
    }
    if (c === 0x25) addrError(bytes, 'missing IPv6 address');
  }
  return addrError(bytes, 'unable to parse IP');
}

