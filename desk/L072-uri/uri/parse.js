// L072-uri: Go's net/url Parse (and the netip.ParseAddr it calls for a
// bracketed host), ported over bytes. The result keeps Go's fields the OPA
// builtin reads: scheme (lowercased), host (unescaped, port still attached),
// path (unescaped), rawPath (the original escaping, only when it differs
// from the default escaping of path), rawQuery (verbatim) and fragment
// (unescaped). An opaque part, userinfo and ForceQuery leave no field here,
// but their parsing still decides the errors. Every failure is an Error
// carrying Go's inner message; parseURL wraps it as url.Error does:
// `parse <quoted>: <inner>`, the quoted text without the fragment unless
// the fragment itself failed.

import { parseAddr } from './addr.js';
import { quoteBytes } from './bytes.js';

const fail = (message) => {
  throw new Error(message);
};
const isAlpha = (c) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
const isDigit = (c) => c >= 0x30 && c <= 0x39;
const isHex = (c) => isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
const unhex = (c) => (isDigit(c) ? c - 0x30 : (c & 0xdf) - 0x37);
const ascii = (bytes) => bytes.map((c) => String.fromCharCode(c)).join('');
const hasPrefix = (bytes, text) => text.split('').every((ch, i) => bytes[i] === ch.charCodeAt(0));
const indexOfSub = (bytes, text) => {
  for (let i = 0; i + text.length <= bytes.length; i += 1) {
    if (hasPrefix(bytes.slice(i), text)) return i;
  }
  return -1;
};

// Go's shouldEscape for the modes Parse reaches (path, host, zone,
// userPassword, fragment).
function shouldEscape(c, mode) {
  if (isAlpha(c) || isDigit(c)) return false;
  if ((mode === 'host' || mode === 'zone') && "!$&'()*+,;=:<[]>\"".includes(String.fromCharCode(c))) return false;
  if ('-_.~'.includes(String.fromCharCode(c))) return false;
  if ('$&+,/:;=?@'.includes(String.fromCharCode(c))) {
    if (mode === 'path') return c === 0x3f;
    if (mode === 'user') return '@/?:'.includes(String.fromCharCode(c));
    if (mode === 'fragment') return false;
    return true;
  }
  if (mode === 'fragment' && '!()*'.includes(String.fromCharCode(c))) return false;
  return true;
}

const escapeError = (slice) => fail(`invalid URL escape ${quoteBytes(slice)}`);

// One %-escape at `i` under `mode`, checked as Go's unescape checks it: the
// host may only escape non-ASCII bytes (and %25), the zone only bytes that
// could stand in a host (and %25 and space).
function checkEscape(bytes, i, mode) {
  if (i + 2 >= bytes.length || !isHex(bytes[i + 1]) || !isHex(bytes[i + 2])) {
    escapeError(bytes.slice(i, i + 3));
  }
  const slice = bytes.slice(i, i + 3);
  const pct25 = ascii(slice) === '%25';
  if (mode === 'host' && unhex(bytes[i + 1]) < 8 && !pct25) escapeError(slice);
  if (mode === 'zone') {
    const v = unhex(bytes[i + 1]) * 16 + unhex(bytes[i + 2]);
    if (!pct25 && v !== 0x20 && shouldEscape(v, 'host')) escapeError(slice);
  }
  return unhex(bytes[i + 1]) * 16 + unhex(bytes[i + 2]);
}

// Go's unescape: %XX a byte, '+' standing (no query mode here); in a host or
// zone a byte that should have been escaped is an InvalidHostError.
function unescape(bytes, mode) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const c = bytes[i];
    if (c === 0x25) {
      out.push(checkEscape(bytes, i, mode));
      i += 2;
    } else if ((mode === 'host' || mode === 'zone') && c < 0x80 && shouldEscape(c, mode)) {
      fail(`invalid character ${quoteBytes([c])} in host name`);
    } else out.push(c);
  }
  return out;
}

// The default escaping of a path, for setPath's RawPath decision.
function escapePath(bytes) {
  const out = [];
  for (const c of bytes) {
    if (!shouldEscape(c, 'path')) out.push(c);
    else out.push(0x25, ...ascii([c]).charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
      .split('').map((ch) => ch.charCodeAt(0)));
  }
  return out;
}

/** Go's validOptionalPort: empty, or ':' and ASCII digits only. */
export function validOptionalPort(bytes) {
  return bytes.length === 0 || (bytes[0] === 0x3a && bytes.slice(1).every(isDigit));
}

// A bracketed host: an IP literal (never IPv4), an optional %25 zone, and
// an optional port; anything before the '[' is dropped, as Go drops it.
function parseBracketHost(host, open, close) {
  const colonPort = host.slice(close + 1);
  if (!validOptionalPort(colonPort)) fail(`invalid port ${quoteBytes(colonPort)} after host`);
  const hostname = host.slice(open + 1, close);
  const zoneIdx = indexOfSub(hostname, '%25');
  const unescaped = zoneIdx >= 0
    ? [...unescape(hostname.slice(0, zoneIdx), 'host'), ...unescape(hostname.slice(zoneIdx), 'zone')]
    : unescape(hostname, 'host');
  let is4;
  try {
    is4 = parseAddr(unescaped);
  } catch (err) {
    fail(`invalid host: ${err.message}`);
  }
  if (is4) fail('invalid IP-literal');
  return [0x5b, ...unescaped, 0x5d, ...unescape(colonPort, 'host')];
}

// Go's parseHost. Several colons make the port start at the first of them
// (the strict default; postgres schemes keep the last), so the port check
// refuses them.
function parseHost(scheme, host) {
  const open = host.lastIndexOf(0x5b);
  if (open !== -1) {
    const close = host.lastIndexOf(0x5d);
    if (close < 0) fail("missing ']' in host");
    return parseBracketHost(host, open, close);
  }
  const first = host.indexOf(0x3a);
  if (first !== -1) {
    const last = host.lastIndexOf(0x3a);
    const i = last !== first && (scheme === 'postgresql' || scheme === 'postgres') ? last : first;
    const colonPort = host.slice(i);
    if (!validOptionalPort(colonPort)) fail(`invalid port ${quoteBytes(colonPort)} after host`);
  }
  return unescape(host, 'host');
}

const USERINFO_OK = "-._:~!$&'()*+,;=%@";
const validUserinfo = (bytes) => bytes.every(
  (c) => isAlpha(c) || isDigit(c) || USERINFO_OK.includes(String.fromCharCode(c)),
);

// Go's parseAuthority: the host is parsed before the userinfo is checked,
// and the userinfo itself is unescaped only for its errors.
function parseAuthority(scheme, authority) {
  const at = authority.lastIndexOf(0x40);
  const host = parseHost(scheme, at < 0 ? authority : authority.slice(at + 1));
  if (at < 0) return host;
  const userinfo = authority.slice(0, at);
  if (!validUserinfo(userinfo)) fail('net/url: invalid userinfo');
  const colon = userinfo.indexOf(0x3a);
  if (colon < 0) unescape(userinfo, 'user');
  else {
    unescape(userinfo.slice(0, colon), 'user');
    unescape(userinfo.slice(colon + 1), 'user');
  }
  return host;
}

// Go's getScheme: [scheme, rest], the scheme lowercased by the caller.
function getScheme(bytes) {
  for (let i = 0; i < bytes.length; i += 1) {
    const c = bytes[i];
    if (isAlpha(c)) continue;
    if (isDigit(c) || c === 0x2b || c === 0x2d || c === 0x2e) {
      if (i === 0) return ['', bytes];
    } else if (c === 0x3a) {
      if (i === 0) fail('missing protocol scheme');
      return [ascii(bytes.slice(0, i)).toLowerCase(), bytes.slice(i + 1)];
    } else return ['', bytes];
  }
  return ['', bytes];
}

const empty = () => ({ scheme: '', host: [], path: [], rawPath: [], rawQuery: [], fragment: [] });

// Go's parse (viaRequest false) over the fragmentless part.
function parseInner(u) {
  if (u.some((c) => c < 0x20 || c === 0x7f)) fail('net/url: invalid control character in URL');
  const url = empty();
  if (ascii(u) === '*') {
    url.path = u;
    return url;
  }
  const [scheme, afterScheme] = getScheme(u);
  url.scheme = scheme;
  let rest = afterScheme;
  const questions = rest.filter((c) => c === 0x3f).length;
  if (rest[rest.length - 1] === 0x3f && questions === 1) rest = rest.slice(0, -1);
  else {
    const q = rest.indexOf(0x3f);
    if (q >= 0) {
      url.rawQuery = rest.slice(q + 1);
      rest = rest.slice(0, q);
    }
  }
  if (rest[0] !== 0x2f) {
    if (scheme !== '') return url;
    const segment = rest.slice(0, rest.indexOf(0x2f) < 0 ? rest.length : rest.indexOf(0x2f));
    if (segment.includes(0x3a)) fail('first path segment in URL cannot contain colon');
  }
  if ((scheme !== '' || !hasPrefix(rest, '///')) && hasPrefix(rest, '//')) {
    let authority = rest.slice(2);
    rest = [];
    const slash = authority.indexOf(0x2f);
    if (slash >= 0) {
      rest = authority.slice(slash);
      authority = authority.slice(0, slash);
    }
    url.host = parseAuthority(scheme, authority);
  }
  url.path = unescape(rest, 'path');
  const escaped = escapePath(url.path);
  url.rawPath = rest.length === escaped.length && rest.every((c, i) => c === escaped[i]) ? [] : rest;
  return url;
}

/** Go's url.Parse over `raw` bytes; throws Error(`parse <quoted>: <inner>`). */
export function parseURL(raw) {
  const hash = raw.indexOf(0x23);
  const u = hash < 0 ? raw : raw.slice(0, hash);
  const frag = hash < 0 ? [] : raw.slice(hash + 1);
  let url;
  try {
    url = parseInner(u);
  } catch (err) {
    fail(`parse ${quoteBytes(u)}: ${err.message}`);
  }
  if (frag.length === 0) return url;
  try {
    url.fragment = unescape(frag, 'fragment');
  } catch (err) {
    fail(`parse ${quoteBytes(raw)}: ${err.message}`);
  }
  return url;
}
