// L085-cidr-merge: net.cidr_merge. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/cidr.go builtinNetCIDRMerge over internal/cidr/merge, itself
// Cilium's): the operand is an array or set of strings, anything else being
// `operand must be an array` and a non-string element `element must be string`, in
// iteration order. Each element is tried as an IP first: an IPv4 (dotted or mapped)
// becomes a network with Go's classful DefaultMask (A /8, B /16, C /24, host bits kept
// in the stored address), a plain IPv6 is `IPv6 invalid: needs prefix length`; otherwise
// it must parse as a CIDR, failing as Go's `invalid CIDR address: <text>`. Every network
// becomes its [first, last] range as 16 bytes (IPv4 ranges in mapped form); ranges sort
// by last then first address and merge backwards whenever the previous address of one
// overlaps the last of its predecessor. An unmerged range answers its original network's
// IPNet.String (a mapped /104 prints as the dotted /8, a bare 192.0.2.112 as
// `192.0.2.112/24`); a merged range is re-split into the smallest CIDR list covering it
// (spanning CIDR partitioned at both bounds). The answer is a set of those strings;
// the empty input is the empty set.

import { builtinError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isSet, setOf, typeName } from '../core/value.js';
import { parseCIDR, parseIP } from './cidr.js';

const NAME = 'net.cidr_merge';
const V4_IN_V6 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff];
const DEFAULT_V4 = [...V4_IN_V6, 0, 0, 0, 0];
const DEFAULT_V6 = new Array(16).fill(0);
const UPPER_V4 = [...V4_IN_V6, 255, 255, 255, 255];
const UPPER_V6 = new Array(16).fill(255);

const isMapped = (bytes) =>
  bytes.length === 16 && V4_IN_V6.every((b, i) => bytes[i] === b);

function to4(bytes) {
  if (bytes.length === 4) return bytes;
  return isMapped(bytes) ? bytes.slice(12) : null;
}

function cmpBytes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

const bytesValue = (bytes) => bytes.reduce((v, b) => (v << 8n) | BigInt(b), 0n);

function valueBytes(value, len) {
  const out = [];
  for (let v = value; v > 0n; v >>= 8n) out.unshift(Number(v & 0xffn));
  while (len !== undefined && out.length < len) out.unshift(0);
  return out;
}

const maskOf = (ones, bits) => {
  const mask = [];
  let n = ones;
  for (let i = 0; i < bits / 8; i += 1) {
    mask.push(n >= 8 ? 0xff : (0xff << (8 - n)) & 0xff);
    n = Math.max(0, n - 8);
  }
  return mask;
};

function maskIP(ip, mask) {
  let addr = ip;
  let m = mask;
  if (m.length === 16 && addr.length === 4 && m.slice(0, 12).every((b) => b === 0xff)) {
    m = m.slice(12);
  }
  if (m.length === 4 && isMapped(addr)) addr = addr.slice(12);
  if (addr.length !== m.length) return null;
  return addr.map((b, i) => b & m[i]);
}

function ipEqual(a, b) {
  if (a.length === b.length) return cmpBytes(a, b) === 0;
  const [short, long] = a.length === 4 ? [a, b] : [b, a];
  return short.length === 4 && isMapped(long) && cmpBytes(short, long.slice(12)) === 0;
}

function addressRange(net) {
  let first = maskIP(net.ip, net.mask) ?? [];
  let last = maskIP(net.ip, net.mask) ?? [];
  if (first.length === 4) first = [...V4_IN_V6, ...first];
  if (last.length === 4) last = [...V4_IN_V6, ...last];
  net.mask.forEach((b, i) => {
    last[15 - i] |= ~net.mask[net.mask.length - 1 - i] & 0xff;
  });
  return [first, last];
}

function previousIP(ip) {
  if (ipEqual(ip, DEFAULT_V4) || ipEqual(ip, DEFAULT_V6)) return ip;
  const out = [...ip];
  const bound = to4(ip) !== null ? 12 : 0;
  let overflow = false;
  for (let i = ip.length - 1; i >= bound; i -= 1) {
    if (overflow || i === ip.length - 1) out[i] = (out[i] - 1) & 0xff;
    overflow = ip[i] === 0 && out[i] === 255;
  }
  return out;
}

function nextIP(ip) {
  if (ipEqual(ip, UPPER_V4) || ipEqual(ip, UPPER_V6)) return ip;
  if (ip.length !== 4 && ip.length !== 16) return ip;
  const out = [...ip];
  for (let i = ip.length - 1; i >= 0; i -= 1) {
    out[i] = (out[i] + 1) & 0xff;
    if (out[i] > 0) break;
  }
  return out;
}

function spanningCIDR(first, last) {
  const is4 = to4(first) !== null;
  const bits = is4 ? 32 : 128;
  let size = bits;
  const lowest = bytesValue(first);
  let highest = bytesValue(last);
  while (size > 0 && lowest < highest) {
    size -= 1;
    highest &= -(1n << BigInt(bits - size));
  }
  const ip = is4
    ? [...new Array(10).fill(0), ...valueBytes(highest)]
    : valueBytes(highest, 16);
  return { ip, mask: maskOf(size, bits) };
}

const maskOnes = (mask) =>
  mask.reduce((n, b) => n + b.toString(2).split('1').length - 1, 0);

function partitionCIDR(target, exclude) {
  const targetIs4 = to4(target.ip) !== null;
  const [targetFirst, targetLast] = addressRange(target);
  const [excludeFirst, excludeLast] = addressRange(exclude);
  if (cmpBytes(excludeLast, targetFirst) < 0) return [[], [target]];
  if (cmpBytes(targetLast, excludeFirst) < 0) return [[target], []];
  const targetSize = maskOnes(target.mask);
  const excludeSize = maskOnes(exclude.mask);
  if (targetSize >= excludeSize) return [[], []];
  const bits = targetIs4 ? 32 : 128;
  const left = [];
  const right = [];
  let lower = bytesValue(targetFirst);
  let upper = lower + (1n << BigInt(bits - targetSize - 1));
  let matched = 0n;
  for (let size = targetSize + 1; excludeSize >= size; size += 1) {
    const lowerBytes = targetIs4
      ? [...new Array(10).fill(0), ...valueBytes(lower)]
      : valueBytes(lower, 16);
    const upperBytes = targetIs4
      ? [...new Array(10).fill(0), ...valueBytes(upper)]
      : valueBytes(upper, 16);
    if (cmpBytes(excludeFirst, upperBytes) >= 0) {
      left.push({ ip: lowerBytes, mask: maskOf(size, bits) });
      matched = upper;
    } else {
      right.push({ ip: upperBytes, mask: maskOf(size, bits) });
      matched = lower;
    }
    if (size + 1 > bits) break;
    lower = matched;
    upper = matched + (1n << BigInt(bits - size - 1));
  }
  return [left, right];
}

// merge.RangeToCIDRs: the smallest CIDR list covering [first, last].
function rangeToCIDRs(first, last) {
  let spanning = spanningCIDR(first, last);
  const [spanFirst, spanLast] = addressRange(spanning);
  let out = [];
  if (cmpBytes(spanFirst, first) < 0) {
    const prev = previousIP(first);
    const bits = to4(prev) !== null ? 32 : 128;
    const [, right] = partitionCIDR(spanning, { ip: prev, mask: maskOf(bits, bits) });
    out = right.slice(1);
    spanning = right[0];
  }
  if (cmpBytes(spanLast, last) > 0) {
    const next = nextIP(last);
    const bits = to4(next) !== null ? 32 : 128;
    const [left] = partitionCIDR(spanning, { ip: next, mask: maskOf(bits, bits) });
    out = [...out, ...left];
  } else {
    out = [...out, spanning];
  }
  return out;
}

// Go IP.String for a 16-byte non-mapped address (longest zero run of at least two
// groups compressed, first on a tie), dotted for 4-byte and mapped addresses.
function ipString(bytes) {
  if (bytes.length === 4 || isMapped(bytes)) return bytes.slice(-4).join('.');
  const groups = [];
  for (let i = 0; i < 16; i += 2) groups.push((bytes[i] << 8) | bytes[i + 1]);
  let best = -1;
  let bestLen = 0;
  let run = -1;
  let runLen = 0;
  groups.forEach((g, i) => {
    if (g === 0) {
      if (run < 0) run = i;
      runLen += 1;
      if (runLen > bestLen) [best, bestLen] = [run, runLen];
    } else {
      [run, runLen] = [-1, 0];
    }
  });
  if (bestLen < 2) best = -1;
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    if (i === best) {
      out += '::';
      i += bestLen - 1;
      if (i === 7) break;
      continue;
    }
    if (out !== '' && !out.endsWith(':')) out += ':';
    out += groups[i].toString(16);
  }
  return out === '' ? '::' : out;
}

// Go IPNet.String over networkNumberAndMask: a mapped network prints dotted with the
// mask's last four bytes as its prefix length.
function netString(net) {
  let nn = to4(net.ip);
  if (nn === null) {
    if (net.ip.length !== 16) return '<nil>';
    nn = net.ip;
  }
  let m = net.mask;
  if (m.length === 4 && nn.length !== 4) return '<nil>';
  if (m.length === 16 && nn.length === 4) m = m.slice(12);
  if (m.length !== 4 && m.length !== 16) return '<nil>';
  return `${ipString(nn)}/${maskOnes(m)}`;
}

// OPA's generateIPNet: a bare IPv4 takes its classful default mask, a bare IPv6 is
// refused, anything else must be a CIDR.
function generateIPNet(text) {
  const ip = parseIP(text);
  if (ip !== null) {
    const v4 = to4(ip.bytes);
    if (v4 === null) throw builtinError(NAME, 'IPv6 invalid: needs prefix length');
    const ones = v4[0] < 0x80 ? 8 : v4[0] < 0xc0 ? 16 : 24;
    return { ip: ip.bytes, mask: maskOf(ones, 32) };
  }
  const net = parseCIDR(text);
  if (net === null) throw builtinError(NAME, `invalid CIDR address: ${text}`);
  return { ip: net.ip, mask: net.mask };
}

// OPA's mergeCIDRs: sort by last then first, merge backwards on overlap or adjacency.
function mergeRanges(ranges) {
  const sorted = [...ranges].sort(
    (a, b) => cmpBytes(a.last, b.last) || cmpBytes(a.first, b.first));
  for (let i = sorted.length - 1; i > 0; i -= 1) {
    if (cmpBytes(previousIP(sorted[i].first), sorted[i - 1].last) <= 0) {
      const first = cmpBytes(sorted[i - 1].first, sorted[i].first) < 0
        ? sorted[i - 1].first
        : sorted[i].first;
      sorted[i - 1] = { first: [...first], last: [...sorted[i].last], network: null };
      sorted.splice(i, 1);
    }
  }
  return sorted;
}

defineBuiltin(NAME, {
  fn: ([x]) => {
    if (!Array.isArray(x) && !isSet(x)) throw builtinError(NAME, 'operand must be an array');
    const networks = [];
    for (const element of x) {
      if (typeName(element) !== 'string') throw builtinError(NAME, 'element must be string');
      networks.push(generateIPNet(element));
    }
    if (networks.length === 0) return setOf();
    const ranges = networks.map((network) => {
      const [first, last] = addressRange(network);
      return { first, last, network };
    });
    const out = [];
    for (const range of mergeRanges(ranges)) {
      if (range.network !== null) out.push(netString(range.network));
      else out.push(...rangeToCIDRs(range.first, range.last).map(netString));
    }
    return setOf(out);
  },
});
