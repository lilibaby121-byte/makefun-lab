// L072-uri: uri.parse, uri.is_valid (Go's net/url). Its row is in DESIGN.md
// "Leaves".
//
// OPA (v1/topdown/uri.go) is a thin skin over url.Parse. uri.parse answers
// an object of the non-empty fields among scheme, hostname, port, path,
// raw_path, raw_query and fragment; raw_path stands whenever path does,
// the original escaping or, where Go left RawPath empty, the path itself.
// Userinfo, an opaque part and ForceQuery have no field. A parse failure
// is Go's url.Error verbatim. uri.is_valid answers false for a non-string
// and for the empty string (a valid relative reference OPA rejects for
// policy use), and otherwise whether url.Parse succeeds.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isString, objectOf } from '../core/value.js';
import { bytesOf, textOf } from './uri/bytes.js';
import { parseURL, validOptionalPort } from './uri/parse.js';

// Go's splitHostPort: a valid numeric port comes off the last colon, and
// square brackets around the rest (an IPv6 literal) come off too.
function splitHostPort(host) {
  let name = host;
  let port = [];
  const colon = host.lastIndexOf(0x3a);
  if (colon !== -1 && validOptionalPort(host.slice(colon))) {
    name = host.slice(0, colon);
    port = host.slice(colon + 1);
  }
  if (name[0] === 0x5b && name[name.length - 1] === 0x5d) name = name.slice(1, -1);
  return [name, port];
}

function parseObject(text) {
  let url;
  try {
    url = parseURL(bytesOf(text));
  } catch (err) {
    throw builtinError('uri.parse', err.message);
  }
  const [hostname, port] = splitHostPort(url.host);
  const pairs = [];
  const put = (key, bytes) => {
    if (bytes.length > 0) pairs.push([key, textOf(bytes)]);
  };
  if (url.scheme !== '') pairs.push(['scheme', url.scheme]);
  put('hostname', hostname);
  put('port', port);
  if (url.path.length > 0) {
    put('path', url.path);
    put('raw_path', url.rawPath.length > 0 ? url.rawPath : url.path);
  }
  put('raw_query', url.rawQuery);
  put('fragment', url.fragment);
  return objectOf(pairs);
}

function isValid(x) {
  if (!isString(x) || x === '') return false;
  try {
    parseURL(bytesOf(x));
    return true;
  } catch {
    return false;
  }
}

defineBuiltin('uri.parse', {
  fn: ([x]) => parseObject(operandOf('uri.parse', 1, x, 'string')),
});
defineBuiltin('uri.is_valid', { fn: ([x]) => isValid(x) });
