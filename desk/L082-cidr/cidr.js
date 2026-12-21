// L082-cidr: net.cidr_is_valid, net.cidr_contains, net.cidr_intersects (Go's net.ParseCIDR and
// ParseIP). Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/cidr.go) over Go's net: ParseCIDR/ParseIP go through netip.ParseAddr
// (a zone is parsed, then refused; IPv4 octets take no leading zero; an IPv4-mapped IPv6
// address is a 128-bit address), the mask is dtoi's decimal (leading zeros fine, no dotted
// netmask), and a failure is Go's `invalid CIDR address: <text>`. Both operands' type errors
// name operand 1: getNetFromOperand and the contains second operand hard-code the position.
// cidr_contains tries the second operand as an IP first, then as a CIDR, and a second operand
// that is neither fails as `not a valid textual representation of an IP address or CIDR: <text>`.
// Containment is Go's IPNet.Contains (an IPv4-mapped address or network collapses to 4 bytes,
// so ::ffff:0:0/96 contains IPv4 addresses and ::/0 contains none), with OPA's plain-IPv6
// prefix comparison where Contains would lose the last address to the mapped form.
// cidr_intersects is Contains of either network's (masked) address in the other.
// cidr_is_valid never throws: a non-string operand is false.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';

const V4_IN_V6 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff];

// Go netip's parseIPv4Fields over the whole string: four octets, no leading zero, each <= 255.
function parseIPv4(s) {
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  const out = [];
  for (const part of parts) {
    if (part.length === 0 || (part.length > 1 && part[0] === '0')) return null;
    let val = 0;
    for (const c of part) {
      if (c < '0' || c > '9') return null;
      val = val * 10 + (c.charCodeAt(0) - 48);
      if (val > 255) return null;
    }
    out.push(val);
  }
  return out;
}

const hexVal = (c) => {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
  if (c >= 'a' && c <= 'f') return c.charCodeAt(0) - 87;
  if (c >= 'A' && c <= 'F') return c.charCodeAt(0) - 55;
  return -1;
};

// One hex group at the head of `s`: its digit count and value, or null past 4 digits.
function scanGroup(s) {
  let off = 0;
  let acc = 0;
  while (off < s.length && hexVal(s[off]) >= 0) {
    acc = (acc << 4) + hexVal(s[off]);
    off += 1;
    if (off > 4) return null;
  }
  return { off, acc };
}

// Expand the :: ellipsis in place: shift the groups after it to the end, zero the gap. The
// ellipsis must stand for at least one zero group, and a short address needs one.
function expandEllipsis(ip, i, ellipsis) {
  if (i === 16) return ellipsis < 0;
  if (ellipsis < 0) return false;
  const n = 16 - i;
  for (let j = i - 1; j >= ellipsis; j -= 1) ip[j + n] = ip[j];
  for (let j = ellipsis; j < ellipsis + n; j += 1) ip[j] = 0;
  return true;
}

// An embedded IPv4 as the final two groups: only at byte 12, or after an ellipsis with room.
function embedIPv4(ip, i, ellipsis, s) {
  if ((ellipsis < 0 && i !== 12) || i + 4 > 16) return false;
  const v4 = parseIPv4(s);
  if (v4 === null) return false;
  ip.splice(i, 4, ...v4);
  return true;
}

// Go netip's parseIPv6: groups of at most 4 hex digits, one :: ellipsis standing for at least
// one zero group, an embedded IPv4 only as the final two groups, a %zone split off first.
function parseIPv6(text) {
  let s = text;
  let zone = '';
  const zi = s.indexOf('%');
  if (zi !== -1) {
    zone = s.slice(zi + 1);
    s = s.slice(0, zi);
    if (zone === '') return null;
  }
  const ip = new Array(16).fill(0);
  let ellipsis = -1;
  if (s.startsWith('::')) {
    ellipsis = 0;
    s = s.slice(2);
    if (s === '') return { bytes: ip, zone };
  }
  let i = 0;
  while (i < 16) {
    const group = scanGroup(s);
    if (group === null || group.off === 0) return null;
    if (s[group.off] === '.') {
      if (!embedIPv4(ip, i, ellipsis, s)) return null;
      i += 4;
      s = '';
      break;
    }
    ip[i] = group.acc >> 8;
    ip[i + 1] = group.acc & 0xff;
    i += 2;
    s = s.slice(group.off);
    if (s === '') break;
    if (s[0] !== ':' || s.length === 1) return null;
    s = s.slice(1);
    if (s[0] === ':') {
      if (ellipsis >= 0) return null;
      ellipsis = i;
      s = s.slice(1);
      if (s === '') break;
    }
  }
  if (s !== '' || !expandEllipsis(ip, i, ellipsis)) return null;
  return { bytes: ip, zone };
}

// netip.ParseAddr: the first '.', ':' or '%' decides the family; a dotted IPv4 is 32 bits and
// its 16-byte form is the IPv4-mapped one, an IPv6 (mapped included) is 128 bits.
function parseAddr(s) {
  for (const c of s) {
    if (c === '.') {
      const v4 = parseIPv4(s);
      return v4 === null ? null : { bytes: [...V4_IN_V6, ...v4], bits: 32, zone: '' };
    }
    if (c === ':') {
      const v6 = parseIPv6(s);
      return v6 === null ? null : { bytes: v6.bytes, bits: 128, zone: v6.zone };
    }
    if (c === '%') return null;
  }
  return null;
}

// parseIP(text): the address of the IP `text` ({bytes, bits, is4}, bytes the 16-byte form Go's
// ParseIP returns), or null. A zone makes it null, as ParseIP refuses one.
export function parseIP(text) {
  if (typeof text !== 'string') return null;
  const addr = parseAddr(text);
  if (addr === null || addr.zone !== '') return null;
  return { bytes: addr.bytes, bits: addr.bits, is4: addr.bits === 32 };
}

function maskBytes(ones, bits) {
  const mask = [];
  let n = ones;
  for (let i = 0; i < bits / 8; i += 1) {
    if (n >= 8) {
      mask.push(0xff);
      n -= 8;
    } else {
      mask.push((0xff << (8 - n)) & 0xff);
      n = 0;
    }
  }
  return mask;
}

// parseCIDR(text): the {ip, bits} prefix of the CIDR `text`, or null. `ip` is Go IPNet.IP, the
// address masked to the network (4 bytes for a dotted IPv4, 16 otherwise), `bits` the address
// length (32 or 128); `ones`, `mask` and the unmasked `addr` (16 bytes) ride along for the
// downstream leaves. The mask is dtoi's decimal: digits only, leading zeros allowed, a value
// reaching Go's big (0xffffff) refused, and at most `bits`.
export function parseCIDR(text) {
  if (typeof text !== 'string') return null;
  const slash = text.indexOf('/');
  if (slash < 0) return null;
  const addr = parseAddr(text.slice(0, slash));
  if (addr === null || addr.zone !== '') return null;
  const maskText = text.slice(slash + 1);
  if (maskText === '') return null;
  let ones = 0;
  for (const c of maskText) {
    if (c < '0' || c > '9') return null;
    ones = ones * 10 + (c.charCodeAt(0) - 48);
    if (ones >= 0xffffff) return null;
  }
  if (ones > addr.bits) return null;
  const mask = maskBytes(ones, addr.bits);
  const host = addr.bits === 32 ? addr.bytes.slice(12) : addr.bytes;
  const ip = host.map((b, i) => b & mask[i]);
  return { ip, bits: addr.bits, ones, mask, addr: addr.bytes };
}

// Go IP.To4: a 4-byte address is itself, an IPv4-mapped 16-byte one its last 4 bytes.
function to4(bytes) {
  if (bytes.length === 4) return bytes;
  if (bytes.length === 16 && V4_IN_V6.every((b, i) => bytes[i] === b)) return bytes.slice(12);
  return null;
}

// Go IPNet.Contains over networkNumberAndMask: a mapped network number collapses to 4 bytes
// with the mask's last 4, a mapped address to 4 bytes, and unlike lengths never contain.
function netContains(net, ipBytes) {
  const nn = to4(net.ip) ?? net.ip;
  let mask = net.mask;
  if (mask.length === 16 && nn.length === 4) mask = mask.slice(12);
  if (mask.length !== nn.length) return false;
  const ip = to4(ipBytes) ?? ipBytes;
  if (ip.length !== nn.length) return false;
  return nn.every((b, i) => (b & mask[i]) === (ip[i] & mask[i]));
}

const isPlainIPv6Net = (net) => net.ip.length === 16 && net.mask.length === 16 && to4(net.ip) === null;

// The last address of a network (OPA's getLastIP): the network address with every host bit set,
// packed to bits/8 bytes; a host route's last address is its own.
function lastIP(net) {
  if (net.ones === net.bits) return net.ip;
  let value = 0n;
  for (const b of net.ip) value = (value << 8n) | BigInt(b);
  value |= (1n << BigInt(net.bits - net.ones)) - 1n;
  const out = new Array(net.bits / 8).fill(0);
  for (let i = out.length - 1; i >= 0; i -= 1) {
    out[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  return out;
}

function containsNet(a, b) {
  if (isPlainIPv6Net(a) && isPlainIPv6Net(b)) {
    return a.ones <= b.ones && a.ip.every((byte, i) => byte === (b.ip[i] & a.mask[i]));
  }
  return netContains(a, b.ip) && netContains(a, lastIP(b));
}

// OPA's getNetFromOperand: the type error and the parse error both as written there, the
// position hard-coded to 1 for either operand.
function netOperand(name, x) {
  const s = operandOf(name, 1, x, 'string');
  const net = parseCIDR(s);
  if (net === null) throw builtinError(name, `invalid CIDR address: ${s}`);
  return net;
}

defineBuiltin('net.cidr_is_valid', {
  fn: ([x]) => typeName(x) === 'string' && parseCIDR(x) !== null,
});

defineBuiltin('net.cidr_contains', {
  fn: ([a, b]) => {
    const name = 'net.cidr_contains';
    const netA = netOperand(name, a);
    const bStr = operandOf(name, 1, b, 'string');
    const ip = parseIP(bStr);
    if (ip !== null) return netContains(netA, ip.bytes);
    const netB = parseCIDR(bStr);
    if (netB === null) {
      throw builtinError(name, `not a valid textual representation of an IP address or CIDR: ${bStr}`);
    }
    return containsNet(netA, netB);
  },
});

defineBuiltin('net.cidr_intersects', {
  fn: ([a, b]) => {
    const name = 'net.cidr_intersects';
    const netA = netOperand(name, a);
    const netB = netOperand(name, b);
    return netContains(netA, netB.ip) || netContains(netB, netA.ip);
  },
});
