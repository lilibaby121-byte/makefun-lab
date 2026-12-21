// L082-cidr: net.cidr_is_valid, net.cidr_contains, net.cidr_intersects. Expected outcomes are
// OPA v1.23.0's over Go's net.ParseCIDR/ParseIP and IPNet.Contains.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { parseCIDR, parseIP } from '../src/builtins/cidr.js';

const valueOf = (query, input) => {
  const out = rego(input === undefined ? { query } : { query, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const q = (s) => JSON.stringify(s);
const contains = (a, b) => valueOf(`x := net.cidr_contains(${q(a)}, ${q(b)})`);
const intersects = (a, b) => valueOf(`x := net.cidr_intersects(${q(a)}, ${q(b)})`);
const isValid = (a) => valueOf(`x := net.cidr_is_valid(${q(a)})`);
const fails = (query, input, code, message) => {
  assert.throws(
    () => rego({ query, input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, code, query);
      assert.equal(err.message, message, query);
      return true;
    });
};

test('cidr_is_valid: Go ParseCIDR acceptance, never throws', () => {
  assert.equal(isValid('192.168.1.0/24'), 'true');
  assert.equal(isValid('192.168.1.77/24'), 'true'); // host bits are masked, not refused
  assert.equal(isValid('10.0.0.0/08'), 'true'); // dtoi mask: leading zeros fine
  assert.equal(isValid('10.0.0.0/0000000008'), 'true');
  assert.equal(isValid('::ffff:1.2.3.0/120'), 'true'); // mapped is a 128-bit address
  assert.equal(isValid('::ffff:1.2.3.0/32'), 'true');
  assert.equal(isValid(''), 'false');
  assert.equal(isValid('192.168.1.2'), 'false'); // bare IP is not a CIDR
  assert.equal(isValid('010.0.0.0/8'), 'false'); // octet leading zero
  assert.equal(isValid('256.0.0.0/8'), 'false');
  assert.equal(isValid('10.0.0.0/33'), 'false');
  assert.equal(isValid('10.0.0.0/255.0.0.0'), 'false'); // no dotted netmask
  assert.equal(isValid('10.0.0.0/-1'), 'false');
  assert.equal(isValid('10.0.0.0/'), 'false');
  assert.equal(isValid('10.0.0.0/8/8'), 'false');
  assert.equal(isValid('fe80::1%eth0/64'), 'false'); // zone refused
  assert.equal(isValid('1:2:3:4:5:6:7:8:9/64'), 'false');
  assert.equal(isValid('1::2::3/64'), 'false');
  assert.equal(isValid('12345::/64'), 'false');
  assert.equal(valueOf('x := net.cidr_is_valid(input)', 42), 'false');
  assert.equal(valueOf('x := net.cidr_is_valid(input)', null), 'false');
});

test('cidr_contains: IP, subnet, families and the mapped collapse', () => {
  assert.equal(contains('10.0.0.0/8', '10.1.2.3'), 'true');
  assert.equal(contains('10.0.0.0/8', '10.1.0.0/24'), 'true');
  assert.equal(contains('10.1.0.0/24', '10.0.0.0/8'), 'false');
  assert.equal(contains('::/0', '1.2.3.4'), 'false'); // all of IPv6 holds no IPv4
  assert.equal(contains('0.0.0.0/0', '::1'), 'false');
  assert.equal(contains('::ffff:0:0/96', '1.2.3.4'), 'true'); // mapped net collapses to 4 bytes
  assert.equal(contains('::ffff:1.2.3.0/120', '1.2.3.4'), 'true');
  assert.equal(contains('::ffff:1.2.3.0/120', '::ffff:1.2.3.4'), 'true');
  assert.equal(contains('10.0.0.0/8', '::ffff:10.1.2.3'), 'true');
  assert.equal(contains('::/80', '::/80'), 'true'); // plain IPv6 prefix comparison
  assert.equal(contains('2001:db8::/32', '2001:db8:1::/48'), 'true');
  assert.equal(contains('2001:db8::/32', '2001:db9::/48'), 'false');
});

test('cidr_intersects: either masked address in the other', () => {
  assert.equal(intersects('192.168.1.0/25', '192.168.1.64/25'), 'true');
  assert.equal(intersects('192.168.1.0/25', '192.168.1.128/25'), 'false');
  assert.equal(intersects('10.1.2.3/24', '10.1.0.0/16'), 'true'); // host bits masked first
  assert.equal(intersects('0.0.0.0/0', '::/0'), 'false');
  assert.equal(intersects('::ffff:0:0/96', '1.2.3.0/24'), 'true');
  assert.equal(intersects('fd00::/8', 'fd00:1::/32'), 'true');
});

test('errors: Go and OPA wording verbatim, positions hard-coded to operand 1', () => {
  fails('x := net.cidr_contains(input, "10.0.0.0/8")', '10.1.2.3',
    'eval_builtin_error', 'net.cidr_contains: invalid CIDR address: 10.1.2.3');
  fails('x := net.cidr_contains("10.0.0.0/8", input)', 'not-a-cidr',
    'eval_builtin_error',
    'net.cidr_contains: not a valid textual representation of an IP address or CIDR: not-a-cidr');
  fails('x := net.cidr_contains("10.0.0.0/8", input)', 'fe80::1%eth0',
    'eval_builtin_error',
    'net.cidr_contains: not a valid textual representation of an IP address or CIDR: fe80::1%eth0');
  fails('x := net.cidr_intersects("10.0.0.0/8", input)', '10.1.2.3',
    'eval_builtin_error', 'net.cidr_intersects: invalid CIDR address: 10.1.2.3');
  fails('x := net.cidr_contains(input, "10.0.0.0/8")', 42,
    'eval_type_error', 'net.cidr_contains: operand 1 must be string but got number');
  // The second operand's type error also names operand 1, as OPA hard-codes it.
  fails('x := net.cidr_contains("10.0.0.0/8", input)', 42,
    'eval_type_error', 'net.cidr_contains: operand 1 must be string but got number');
  fails('x := net.cidr_intersects("10.0.0.0/8", input)', true,
    'eval_type_error', 'net.cidr_intersects: operand 1 must be string but got boolean');
});

test('exports: parseCIDR and parseIP shapes for the downstream leaves', () => {
  assert.deepEqual(parseCIDR('192.168.1.77/24'), {
    ip: [192, 168, 1, 0],
    bits: 32,
    ones: 24,
    mask: [255, 255, 255, 0],
    addr: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 192, 168, 1, 77],
  });
  assert.equal(parseCIDR('::ffff:1.2.3.0/120').ip.length, 16);
  assert.equal(parseCIDR('nope'), null);
  assert.deepEqual(parseIP('1.2.3.4'), {
    bytes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 1, 2, 3, 4],
    bits: 32,
    is4: true,
  });
  assert.equal(parseIP('::ffff:1.2.3.4').bits, 128);
  assert.equal(parseIP('fe80::1%eth0'), null);
  assert.equal(parseIP(42), null);
});
