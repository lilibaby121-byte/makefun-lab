// L083-cidr-matches: net.cidr_contains_matches. Expected outcomes are OPA v1.23.0's
// builtinNetCIDRContainsMatches over cidr_contains pairs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr, data) => {
  const out = rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const fails = (expr, data, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, data: JSON.stringify(data ?? {}), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    });
};

test('index forms: string, array position, set element, object key', () => {
  assert.equal(valueOf('net.cidr_contains_matches("1.1.1.0/24", "1.1.1.1")'),
    '[["1.1.1.0/24","1.1.1.1"]]');
  assert.equal(valueOf('net.cidr_contains_matches(["1.1.2.0/24", "1.1.1.0/24"], ["1.1.1.1", "1.1.2.1"])'),
    '[[0,1],[1,0]]');
  assert.equal(valueOf('net.cidr_contains_matches([["1.1.2.0/24", 1], "1.1.1.0/24"], ["1.1.1.1", "1.1.2.1"])'),
    '[[0,1],[1,0]]'); // tuple element: first item is the cidr, index stays the position
  assert.equal(valueOf('net.cidr_contains_matches({"1.1.1.0/24", "1.1.2.0/24"}, {"1.1.1.1", "1.1.2.1"})'),
    '[["1.1.1.0/24","1.1.1.1"],["1.1.2.0/24","1.1.2.1"]]');
  assert.equal(valueOf('net.cidr_contains_matches({"k1": "1.1.1.1/24", "k2": ["1.1.1.2/24", 1]}, "1.1.1.128")'),
    '[["k1","1.1.1.128"],["k2","1.1.1.128"]]');
  assert.equal(valueOf('net.cidr_contains_matches("10.0.0.0/8", "192.168.1.1")'), '[]');
  assert.equal(valueOf('net.cidr_contains_matches(data.a, data.b)', { a: [], b: [1] }), '[]');
});

test('pair semantics are cidr_contains: mapped collapse, families, subnet second', () => {
  assert.equal(valueOf('net.cidr_contains_matches("::ffff:0:0/96", "1.2.3.4")'),
    '[["::ffff:0:0/96","1.2.3.4"]]');
  assert.equal(valueOf('net.cidr_contains_matches("::/0", "1.2.3.4")'), '[]');
  assert.equal(valueOf('net.cidr_contains_matches(["10.1.2.0/24"], ["10.1.2.3"])'), '[[0,0]]');
  assert.equal(valueOf('net.cidr_contains_matches("10.0.0.0/8", "10.1.0.0/24")'),
    '[["10.0.0.0/8","10.1.0.0/24"]]');
});

test('errors verbatim: element shape, invalid CIDR, neither IP nor CIDR, tuple type', () => {
  fails('net.cidr_contains_matches(["10.0.0.0/8"], [data.a])', { a: 1 },
    'eval_builtin_error', 'net.cidr_contains_matches: operand 2: element must be string or non-empty array');
  fails('net.cidr_contains_matches([data.a], ["10.1.2.3"])', { a: 1 },
    'eval_builtin_error', 'net.cidr_contains_matches: operand 1: element must be string or non-empty array');
  fails('net.cidr_contains_matches({[]}, "10.1.2.3")', {},
    'eval_builtin_error', 'net.cidr_contains_matches: operand 1: element must be string or non-empty array');
  fails('net.cidr_contains_matches("10.1.2.3", ["10.1.2.3"])', {},
    'eval_builtin_error', 'net.cidr_contains_matches: invalid CIDR address: 10.1.2.3');
  fails('net.cidr_contains_matches("10.0.0.0/8", "nope")', {},
    'eval_builtin_error',
    'net.cidr_contains_matches: not a valid textual representation of an IP address or CIDR: nope');
  fails('net.cidr_contains_matches([[data.a]], ["10.1.2.3"])', { a: 1 },
    'eval_type_error', 'net.cidr_contains_matches: operand 1 must be string but got number');
});
