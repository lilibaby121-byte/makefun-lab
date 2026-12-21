// L096-metadata: rego.metadata.rule, rego.metadata.chain. Expected outcomes are OPA
// v1.23.0's: the compiler rewrites the calls in a rule to that rule's annotation value
// (AnnotationSet.Chain, Annotations.toTerm); in a query the builtin itself errors.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (modules, query = 'data.t.p = x') => {
  const rows = JSON.parse(rego({ modules, query }));
  return rows[0]?.bindings.x;
};

test('chain: rule, document, package, then subpackages closest first', () => {
  const modules = [
    '# METADATA\n# scope: subpackages\n# title: Root\npackage t\n',
    '# METADATA\n# scope: subpackages\n# title: Mid\npackage t.u\n',
    '# METADATA\n# title: Pkg\npackage t.u.v\n\n'
      + '# METADATA\n# scope: document\n# title: Doc\np := 1 if { false }\n\n'
      + '# METADATA\n# title: Rule\np := rego.metadata.chain()\n',
  ];
  assert.deepEqual(valueOf(modules, 'data.t.u.v.p = x'), [
    { path: ['t', 'u', 'v', 'p'], annotations: { scope: 'rule', title: 'Rule' } },
    { path: ['t', 'u', 'v', 'p'], annotations: { scope: 'document', title: 'Doc' } },
    { path: ['t', 'u', 'v'], annotations: { scope: 'package', title: 'Pkg' } },
    { path: ['t', 'u'], annotations: { scope: 'subpackages', title: 'Mid' } },
    { path: ['t'], annotations: { scope: 'subpackages', title: 'Root' } },
  ]);
});

test('no annotations: chain has one bare path entry, rule is {}', () => {
  assert.deepEqual(valueOf(['package t\np := rego.metadata.chain()\n']), [{ path: ['t', 'p'] }]);
  assert.deepEqual(valueOf(['package t\np := rego.metadata.rule()\n']), {});
});

test('stacked rule blocks: chain closest first, rule() the earliest declared', () => {
  const mod = 'package t\n\n# METADATA\n# title: Far\n\n# METADATA\n# title: Near\n'
    + 'p := rego.metadata.chain()\nq := rego.metadata.rule()\n';
  // Both blocks are claimed by p, the first rule below them; q gets none.
  assert.deepEqual(valueOf([mod]).map((e) => e.annotations.title), ['Near', 'Far']);
  assert.deepEqual(valueOf([mod], 'data.t.q = x'), {});
  const mod2 = 'package t\n\n# METADATA\n# title: Far\n\n# METADATA\n# title: Near\n'
    + 'p := rego.metadata.rule()\n';
  assert.deepEqual(valueOf([mod2]), { scope: 'rule', title: 'Far' });
});

test('rich fields: empties omitted, compile and location never appear', () => {
  const mod = 'package t\n\n# METADATA\n# title: T\n# entrypoint: true\n'
    + '# organizations: [Acme]\n# authors:\n# - Jane <jane@example.com>\n# - Bob\n'
    + '# related_resources:\n# - https://example.com/a\n'
    + '# - ref: https://example.com/b\n#   description: Bee\n'
    + '# schemas:\n# - input.x: schema.defs.y\n# - input.z:\n#     type: string\n'
    + '# compile:\n#   unknowns: [input.x]\n'
    + '# custom:\n#   n: 1.5\n#   tags: [a, b]\n# labels:\n#   team: core\n'
    + 'p := rego.metadata.chain()\n';
  assert.deepEqual(valueOf([mod])[1].annotations, {
    scope: 'document',
    title: 'T',
    entrypoint: true,
    organizations: ['Acme'],
    related_resources: [
      { ref: 'https://example.com/a' },
      { ref: 'https://example.com/b', description: 'Bee' },
    ],
    authors: [{ name: 'Jane', email: 'jane@example.com' }, { name: 'Bob' }],
    schemas: [
      { path: ['input', 'x'], schema: ['schema', 'defs', 'y'] },
      { path: ['input', 'z'], definition: { type: 'string' } },
    ],
    custom: { n: 1.5, tags: ['a', 'b'] },
    labels: { team: 'core' },
  });
});

test('else branch and function rules', () => {
  const mod = 'package t\n\n# METADATA\n# title: T\n'
    + 'p := 1 if { false } else := rego.metadata.rule() if { true }\n'
    + 'f(x) := rego.metadata.chain() if { x > 0 }\n';
  assert.deepEqual(valueOf([mod]), {});
  assert.deepEqual(valueOf([mod], 'data.t.f(1) = x'), [{ path: ['t', 'f'] }]);
});

test('output argument form binds the value', () => {
  const mod = 'package t\np if { rego.metadata.chain(x); x[0].path == ["t", "p"] }\n';
  assert.deepEqual(valueOf([mod]), true);
});

test('in a query: builtin error, undefined unless strict', () => {
  assert.equal(rego({ query: 'x := rego.metadata.rule()' }), '[]');
  assert.throws(
    () => rego({ query: 'x := rego.metadata.chain()', strict: true }),
    (err) => {
      assert.equal(err.code, 'eval_builtin_error');
      assert.equal(err.message,
        'rego.metadata.chain: the rego.metadata.chain function must only be called '
        + 'within the scope of a rule');
      return true;
    },
  );
});
