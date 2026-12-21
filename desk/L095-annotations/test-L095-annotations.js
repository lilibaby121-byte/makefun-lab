// L095-annotations: METADATA blocks, scopes, placement and errors.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (module, query = 'data.test.p = x') => rego({ modules: [module], query });
const fails = (module, code, message) => assert.throws(
  () => run(module),
  (e) => e.code === code && e.message === message,
);

test('valid package and rule annotations compile', () => {
  const out = run('# METADATA\n# title: pkg\npackage test\n\n# METADATA\n# title: My rule\n# authors:\n# - John Doe <john@example.com>\n# custom:\n#  number: 42\np := 1\n');
  assert.match(out, /"x":1/);
});

test('rich YAML: block scalar, lists, nested maps, schemas', () => {
  const out = run('package test\n# METADATA\n# description: |\n#  line one\n#  line two\n# organizations:\n# - Acme\n# schemas:\n# - input: {"type": "string"}\np := 1\n');
  assert.match(out, /"x":1/);
});

test('scope and placement errors', () => {
  fails('package test\n# METADATA\n# scope: deadbeef\np := 1\n', 'rego_parse_error',
    "invalid annotation scope 'deadbeef'. Use one of 'rule', 'document', 'package', or 'subpackages'");
  fails('# METADATA\n# scope: rule\npackage test\np := 1\n', 'rego_parse_error',
    "annotation scope 'rule' must be applied to rule (have package)");
  fails('package test\n# METADATA\n# title: imp\nimport input.foo\np := 1\n', 'rego_parse_error',
    "invalid annotation scope 'import'. Use one of 'rule', 'document', 'package', or 'subpackages'");
  fails('package test\n# METADATA\n', 'rego_parse_error', 'expected METADATA block, found whitespace');
});

test('entrypoint and redeclared errors', () => {
  fails('package test\n# METADATA\n# scope: rule\n# entrypoint: true\np := 1\n', 'rego_parse_error',
    "annotation entrypoint applied to non-document or package scope 'rule'");
  fails('package test\n# METADATA\n# scope: document\np := 1\n# METADATA\n# scope: document\np := 2\n',
    'rego_type_error', 'document annotation redeclared: module-0.rego:2');
});
