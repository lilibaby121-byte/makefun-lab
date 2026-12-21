// L084-cidr-expand: net.cidr_expand. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/cidr.go builtinNetCIDRExpand): the operand is a string (operand 1 in
// the type error) parsed by Go's net.ParseCIDR, a failure being `invalid CIDR address: <text>`.
// The answer is the set of ip.String() for every address from the masked network address while
// IPNet.Contains holds, incremented bytewise with wraparound; there is no size cap (only the
// evaluator's cancellation, which this engine does not model). Contains is Go's: an
// IPv4-mapped network or address collapses to 4 bytes, so a mapped network expands to dotted
// IPv4 strings, and a plain IPv6 network whose range reaches the mapped block
// (::ffff:0.0.0.0) stops there, the mapped addresses never being contained. Address strings
// are Go's IP.String: dotted for 4-byte and mapped addresses, otherwise hex groups with the
// longest run of at least two zero groups compressed to :: (the first such run on a tie).

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { setOf } from '../core/value.js';
import { parseCIDR } from './cidr.js';

const NAME = 'net.cidr_expand';
const V4_IN_V6 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff];
const MAPPED_FIRST = 0xffffn << 32n; // ::ffff:0.0.0.0 as a 128-bit integer

const isMapped = (bytes) =>
  bytes.length === 16 && V4_IN_V6.every((b, i) => bytes[i] === b);

const dotted = (bytes) => bytes.join('.');

// Go IP.String for a 16-byte non-mapped address: the longest zero-group run of length at
// least two becomes ::, other groups lowercase hex without leading zeros.
function ipv6String(bytes) {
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
      if (runLen > bestLen) {
        best = run;
        bestLen = runLen;
      }
    } else {
      run = -1;
      runLen = 0;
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

const ipString = (bytes) =>
  bytes.length === 4 || isMapped(bytes) ? dotted(bytes.slice(-4)) : ipv6String(bytes);

function bytesValue(bytes) {
  let value = 0n;
  for (const b of bytes) value = (value << 8n) | BigInt(b);
  return value;
}

// How many addresses OPA's loop emits: the whole host range, except a plain IPv6 network
// whose range reaches the mapped block stops before ::ffff:0.0.0.0, Contains refusing every
// mapped address for a 16-byte network number.
function expandCount(net) {
  const count = 1n << BigInt(net.bits - net.ones);
  if (net.bits !== 128 || isMapped(net.ip)) return count;
  const first = bytesValue(net.ip);
  if (first < MAPPED_FIRST && first + count > MAPPED_FIRST) return MAPPED_FIRST - first;
  return count;
}

// incIP: increment from the last byte, wrapping past the top to all zeros.
function incIP(bytes) {
  for (let j = bytes.length - 1; j >= 0; j -= 1) {
    bytes[j] = (bytes[j] + 1) & 0xff;
    if (bytes[j] > 0) break;
  }
}

defineBuiltin(NAME, {
  fn: ([x]) => {
    const s = operandOf(NAME, 1, x, 'string');
    const net = parseCIDR(s);
    if (net === null) throw builtinError(NAME, `invalid CIDR address: ${s}`);
    const out = [];
    const ip = [...net.ip];
    for (let left = expandCount(net); left > 0n; left -= 1n) {
      out.push(ipString(ip));
      incIP(ip);
    }
    return setOf(out);
  },
});
