// L084-cidr-expand: net.cidr_expand. Expected outcomes are OPA v1.23.0's
// builtinNetCIDRExpand over Go's net.ParseCIDR, IPNet.Contains and IP.String.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const expand = (s) => valueOf(`net.cidr_expand(${JSON.stringify(s)})`);
const fails = (expr, data, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('IPv4: host and broadcast included, host bits masked, set order', () => {
  assert.equal(expand('192.168.1.1/30'),
    '["192.168.1.0","192.168.1.1","192.168.1.2","192.168.1.3"]');
  assert.equal(expand('172.16.100.255/30'),
    '["172.16.100.252","172.16.100.253","172.16.100.254","172.16.100.255"]');
  assert.equal(expand('192.168.1.1/32'), '["192.168.1.1"]');
  assert.equal(expand('10.0.0.254/31'), '["10.0.0.254","10.0.0.255"]');
  assert.equal(expand('255.255.255.255/32'), '["255.255.255.255"]');
});

test('IPv6: Go IP.String compression, longest zero run, single zero kept', () => {
  assert.equal(expand('2001:db8::/126'),
    '["2001:db8::","2001:db8::1","2001:db8::2","2001:db8::3"]');
  assert.equal(expand('::1/128'), '["::1"]');
  assert.equal(expand('::/127'), '["::","::1"]');
  assert.equal(expand('2001:0:0:1:0:0:0:1/128'), '["2001:0:0:1::1"]'); // longest run wins
  assert.equal(expand('2001:0:0:1:0:0:1:1/128'), '["2001::1:0:0:1:1"]'); // tie: first run
  assert.equal(expand('2001:db8:0:1:1:1:1:1/128'), '["2001:db8:0:1:1:1:1:1"]');
  assert.equal(expand('fe80::1ff:fe23:4567/128'), '["fe80::1ff:fe23:4567"]');
});

test('mapped: dotted strings; plain range stops at the mapped block', () => {
  assert.equal(expand('::ffff:1.2.3.0/126'),
    '["1.2.3.0","1.2.3.1","1.2.3.2","1.2.3.3"]');
  assert.equal(expand('::ffff:255.255.255.254/127'),
    '["255.255.255.254","255.255.255.255"]');
  // Just below the mapped block a plain network still expands in hex form.
  assert.equal(expand('::fffe:ffff:fffe/127'), '["::fffe:ffff:fffe","::fffe:ffff:ffff"]');
  assert.equal(expand('::ffff:0:0/128'), '["0.0.0.0"]');
});

test('errors verbatim: invalid CIDR and operand 1 type', () => {
  fails('net.cidr_expand("192.168.1.1/33")', {},
    'eval_builtin_error', 'net.cidr_expand: invalid CIDR address: 192.168.1.1/33');
  fails('net.cidr_expand("192.168.1.1")', {},
    'eval_builtin_error', 'net.cidr_expand: invalid CIDR address: 192.168.1.1');
  fails('net.cidr_expand("fe80::1%eth0/64")', {},
    'eval_builtin_error', 'net.cidr_expand: invalid CIDR address: fe80::1%eth0/64');
  fails('net.cidr_expand(data.a)', { a: 42 },
    'eval_type_error', 'net.cidr_expand: operand 1 must be string but got number');
  fails('net.cidr_expand(data.a)', { a: null },
    'eval_type_error', 'net.cidr_expand: operand 1 must be string but got null');
});
