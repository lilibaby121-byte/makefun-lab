// L085-cidr-merge: net.cidr_merge. Expected outcomes are OPA v1.23.0's
// builtinNetCIDRMerge over internal/cidr/merge and Go's net.ParseIP/ParseCIDR/IPNet.String.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const merge = (list) => valueOf(`net.cidr_merge(${JSON.stringify(list)})`);
const fails = (expr, data, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('merge: adjacent, contained, duplicate, partitioned ranges', () => {
  assert.equal(merge(['192.0.128.0/24', '192.0.129.0/24']), '["192.0.128.0/23"]');
  assert.equal(merge(['192.0.2.112/30', '192.0.2.116/32', '192.0.2.118/31']),
    '["192.0.2.112/30","192.0.2.116/32","192.0.2.118/31"]');
  assert.equal(merge(['10.0.0.1/32', '10.0.0.2/32']), '["10.0.0.1/32","10.0.0.2/32"]');
  assert.equal(merge(['0.0.0.0/25', '0.0.0.128/25']), '["0.0.0.0/24"]');
  assert.equal(merge(['2001:db8::/127', '2001:db8::2/127']), '["2001:db8::/126"]');
  assert.equal(merge(['2001:db8::1/128', '2001:db8::2/128']),
    '["2001:db8::1/128","2001:db8::2/128"]');
  assert.equal(merge(['::/127', '::2/127']), '["::/126"]');
  assert.equal(merge([]), '[]');
  assert.equal(valueOf('net.cidr_merge({"10.0.0.0/8", "11.0.0.0/8"})'), '["10.0.0.0/7"]');
});

test('bare IPs take the classful default mask, host bits kept when unmerged', () => {
  assert.equal(merge(['10.1.2.3']), '["10.1.2.3/8"]');
  assert.equal(merge(['172.16.1.2']), '["172.16.1.2/16"]');
  assert.equal(merge(['224.0.0.1']), '["224.0.0.1/24"]');
  assert.equal(merge(['192.0.128.0', '192.0.129.0']), '["192.0.128.0/23"]');
});

test('mapped forms collapse to dotted IPv4', () => {
  assert.equal(merge(['::ffff:10.0.0.0/104']), '["10.0.0.0/8"]');
  assert.equal(merge(['::ffff:10.1.2.3']), '["10.1.2.3/8"]');
  assert.equal(merge(['::ffff:10.0.0.0/104', '11.0.0.0/8']), '["10.0.0.0/7"]');
  assert.equal(merge(['fe80::/120', '192.0.2.0/24', '192.0.3.0/24']),
    '["192.0.2.0/23","fe80::/120"]');
});

test('errors verbatim: operand, element, bare IPv6, bad CIDR', () => {
  fails('net.cidr_merge(data.a)', { a: '10.0.0.0/8' },
    'eval_builtin_error', 'net.cidr_merge: operand must be an array');
  fails('net.cidr_merge(data.a)', { a: [42] },
    'eval_builtin_error', 'net.cidr_merge: element must be string');
  fails('net.cidr_merge(["fe80::1"])', {},
    'eval_builtin_error', 'net.cidr_merge: IPv6 invalid: needs prefix length');
  fails('net.cidr_merge(["foo"])', {},
    'eval_builtin_error', 'net.cidr_merge: invalid CIDR address: foo');
  fails('net.cidr_merge(["10.0.0.0/33"])', {},
    'eval_builtin_error', 'net.cidr_merge: invalid CIDR address: 10.0.0.0/33');
  fails('net.cidr_merge(["fe80::1%eth0/64"])', {},
    'eval_builtin_error', 'net.cidr_merge: invalid CIDR address: fe80::1%eth0/64');
});
