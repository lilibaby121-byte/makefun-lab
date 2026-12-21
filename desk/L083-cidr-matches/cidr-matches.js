// L083-cidr-matches: net.cidr_contains_matches. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (v1/topdown/cidr.go builtinNetCIDRContainsMatches): each operand is a string, an
// array, a set or an object; every element is a string or a non-empty array whose first element
// is taken (unchecked here, so a non-string first element fails later as cidr_contains' operand
// 1 type error). The answer is the set of [index1, index2] pairs whose cidr_contains holds,
// where an index is the string itself for a string operand, the position for an array, the
// element for a set and the key for an object. An operand of any other type (number, boolean,
// null) iterates nothing, so the answer is the empty set and the other operand is never looked
// at; likewise an empty collection short-circuits the inner loop. Element shape errors are
// `operand <pos>: element must be string or non-empty array`, raised in iteration order (the
// first operand outer, the second inner), and a pair's contains failure (invalid CIDR, or a
// second element neither IP nor CIDR) aborts the whole call in OPA's words.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray, isObject, isSet, setOf } from '../core/value.js';
import { parseCIDR, parseIP } from './cidr.js';

const NAME = 'net.cidr_contains_matches';
const V4_IN_V6 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff];

// Go IP.To4 over the byte forms parseCIDR/parseIP hand back.
function to4(bytes) {
  if (bytes.length === 4) return bytes;
  if (bytes.length === 16 && V4_IN_V6.every((b, i) => bytes[i] === b)) return bytes.slice(12);
  return null;
}

// Go IPNet.Contains: a mapped network or address collapses to 4 bytes, unlike lengths never
// contain (see L082 for the full account).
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

// The network's last address: host bits all set, a host route's is its own.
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

// One pair, exactly builtinNetCIDRContains: first a CIDR, second an IP or a CIDR, both type
// errors naming operand 1 as OPA hard-codes it.
function pairContains(a, b) {
  const aStr = operandOf(NAME, 1, a, 'string');
  const netA = parseCIDR(aStr);
  if (netA === null) throw builtinError(NAME, `invalid CIDR address: ${aStr}`);
  const bStr = operandOf(NAME, 1, b, 'string');
  const ip = parseIP(bStr);
  if (ip !== null) return netContains(netA, ip.bytes);
  const netB = parseCIDR(bStr);
  if (netB === null) {
    throw builtinError(NAME, `not a valid textual representation of an IP address or CIDR: ${bStr}`);
  }
  if (isPlainIPv6Net(netA) && isPlainIPv6Net(netB)) {
    return netA.ones <= netB.ones && netA.ip.every((byte, i) => byte === (netB.ip[i] & netA.mask[i]));
  }
  return netContains(netA, netB.ip) && netContains(netA, lastIP(netB));
}

// The [element, index] pairs an operand iterates, unvalidated: a string is its own index, an
// array counts positions, a set yields its elements, an object its keys; anything else none.
function entriesOf(x) {
  if (typeof x === 'string') return [[x, x]];
  if (isArray(x)) return x.map((v, i) => [v, num(i)]);
  if (isSet(x)) return x.values().map((v) => [v, v]);
  if (isObject(x)) return x.entries().map(([k, v]) => [v, k]);
  return [];
}

// getCIDRMatchTerm: a string stands, a non-empty array contributes its first element, anything
// else is the element error naming the operand it came from.
function matchTerm(pos, v) {
  if (typeof v === 'string') return v;
  if (isArray(v) && v.length > 0) return v[0];
  throw builtinError(NAME, `operand ${pos}: element must be string or non-empty array`);
}

defineBuiltin(NAME, {
  fn: ([a, b]) => {
    const out = [];
    for (const [elem1, index1] of entriesOf(a)) {
      const cidr1 = matchTerm(1, elem1);
      for (const [elem2, index2] of entriesOf(b)) {
        if (pairContains(cidr1, matchTerm(2, elem2))) out.push(arrayOf([index1, index2]));
      }
    }
    return setOf(out);
  },
});
