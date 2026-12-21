// L096-metadata: rego.metadata.rule, rego.metadata.chain. Its row is in DESIGN.md "Leaves".
// OPA v1.23.0's compiler rewrites these calls in a rule body to the rule's annotation value
// (ast/compile.go rewriteRegoMetadataCalls over AnnotationSet.Chain, annotations.go toTerm);
// the builtin itself only ever runs in a query, where it is an error. This leaf does the same
// by standing in front of Call evaluation: a call owned by a rule answers from L095's
// program.annotations and the rule's own annotations, any other call falls through to the
// builtin, which throws OPA's scope error.

import { onStageError } from '../core/compile.js';
import { intercept, match } from '../core/eval.js';
import { num } from '../core/number.js';
import { builtinError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, objectOf } from '../core/value.js';

const NAMES = new Set(['rego.metadata.rule', 'rego.metadata.chain']);

// A plain YAML value (custom, labels, a schema definition) as a Rego value, as OPA's
// InterfaceToValue makes it: numbers are numbers, maps are objects with string keys.
function plainValue(v) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return num(String(v));
  if (Array.isArray(v)) return arrayOf(v.map(plainValue));
  return objectOf(Object.entries(v).map(([k, x]) => [k, plainValue(x)]));
}

const isEmptyMap = (v) => v === null || v === undefined || Object.keys(v).length === 0;

// One annotation as a value (annotations.go toTerm): empty fields are left out, and the
// compile annotation and the location never appear. An author with no email, a related
// resource with no description, likewise leave the field out.
function annotationValue(a) {
  const items = [['scope', a.scope]];
  if (a.title) items.push(['title', a.title]);
  if (a.entrypoint) items.push(['entrypoint', true]);
  if (a.description) items.push(['description', a.description]);
  if (a.organizations.length > 0) items.push(['organizations', arrayOf(a.organizations)]);
  if (a.relatedResources.length > 0) {
    items.push(['related_resources', arrayOf(a.relatedResources.map((r) => {
      const rr = [['ref', r.ref]];
      if (r.description) rr.push(['description', r.description]);
      return objectOf(rr);
    }))]);
  }
  if (a.authors.length > 0) {
    items.push(['authors', arrayOf(a.authors.map((au) => {
      const author = [];
      if (au.name) author.push(['name', au.name]);
      if (au.email) author.push(['email', au.email]);
      return objectOf(author);
    }))]);
  }
  if (a.schemas.length > 0) {
    items.push(['schemas', arrayOf(a.schemas.map((s) => {
      const schema = [['path', arrayOf(s.path)]];
      if (s.schema) schema.push(['schema', arrayOf(s.schema)]);
      if (s.definition) schema.push(['definition', plainValue(s.definition)]);
      return objectOf(schema);
    }))]);
  }
  if (!isEmptyMap(a.custom)) items.push(['custom', plainValue(a.custom)]);
  if (!isEmptyMap(a.labels)) items.push(['labels', plainValue(a.labels)]);
  return objectOf(items);
}

const packagePath = (module) => module.package.path.map((s) => s.value);
const rulePath = (module, rule) => [
  ...packagePath(module), rule.ref.head.name,
  ...rule.ref.path.filter((s) => s.kind === 'Scalar').map((s) => s.value),
];
const keyOfPath = (path) => JSON.stringify(path);

// The rule-scope annotations claimed by this rule (none in an else branch, whose rule OPA
// treats as its own), closest METADATA block first, as Chain orders them. A block is claimed
// by the first rule of its path below it in its module (attachRuleAnnotations), so it is
// recomputed from the annotation set rather than read off rule.annotations.
function ruleAnnotations(program, owner) {
  if (owner.inElse) return [];
  const moduleIndex = program.modules.indexOf(owner.module);
  const path = keyOfPath(rulePath(owner.module, owner.rule));
  const earlier = owner.module.rules.filter((r) => r !== owner.rule
    && r.line < owner.rule.line && keyOfPath(rulePath(owner.module, r)) === path);
  return (program.annotations?.all ?? [])
    .filter((a) => a.scope === 'rule' && a.module === moduleIndex
      && keyOfPath(a.path) === path && a.line < owner.rule.line
      && !earlier.some((r) => a.line < r.line))
    .sort((x, y) => y.line - x.line);
}

// rego.metadata.chain(): the rule entries (or one bare {path} entry when the rule has no
// rule-scope annotation), then the document entry, the package entry, and the subpackages
// entries from the closest package path out to the root.
function chainValue(program, owner) {
  const set = program.annotations;
  const pkg = packagePath(owner.module);
  const path = rulePath(owner.module, owner.rule);
  const annots = ruleAnnotations(program, owner);
  const entries = annots.length > 0
    ? annots.map((a) => objectOf([['path', arrayOf(a.path)], ['annotations', annotationValue(a)]]))
    : [objectOf([['path', arrayOf(path)]])];
  const link = (a) => {
    if (a !== undefined) {
      entries.push(objectOf([['path', arrayOf(a.path)], ['annotations', annotationValue(a)]]));
    }
  };
  link(set?.byDocument.get(keyOfPath(path)));
  link(set?.byPackage.get(keyOfPath(pkg)));
  for (let n = pkg.length; n >= 1; n--) link(set?.bySubpackages.get(keyOfPath(pkg.slice(0, n))));
  return arrayOf(entries);
}

// rego.metadata.rule(): the primary rule-scope annotation, or {} when there is none. OPA
// picks it with slices.MinFunc over annotation locations (getPrimaryRuleAnnotations), so of
// several stacked blocks the earliest declared, farthest from the rule, is the answer.
function ruleValue(program, owner) {
  const annots = ruleAnnotations(program, owner);
  if (annots.length === 0) return objectOf([]);
  return annotationValue(annots[annots.length - 1]);
}

// Which rule owns each metadata call in a program, by node identity: the evaluator hands a
// builtin no rule, so the call node itself is looked up in the modules' rule trees. An else
// branch is its own owner. Cached per program; a call in the query owns nothing.
const ownersByProgram = new WeakMap();

function collectOwners(program) {
  const owners = new Map();
  const walk = (node, owner, seen) => {
    if (node === null || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (node.kind === 'Call' && node.target?.kind === 'builtin' && NAMES.has(node.target.name)) {
      owners.set(node, owner);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'else' && key !== 'annotations') walk(value, owner, seen);
    }
  };
  for (const module of program.modules) {
    for (const rule of module.rules) {
      walk(rule, { module, rule, inElse: false }, new Set());
      for (let branch = rule.else; branch; branch = branch.else) {
        walk(branch, { module, rule, inElse: true }, new Set());
      }
    }
  }
  return owners;
}

function ownerOf(program, call) {
  if (!ownersByProgram.has(program)) ownersByProgram.set(program, collectOwners(program));
  return ownersByProgram.get(program).get(call);
}

function* evalMetadataCall(call, env, next) {
  const name = call.target?.kind === 'builtin' ? call.target.name : null;
  if (!NAMES.has(name)) {
    yield* next();
    return;
  }
  const owner = ownerOf(env.ctx.program, call);
  if (owner === undefined || call.args.length > 1) {
    yield* next();
    return;
  }
  const value = name === 'rego.metadata.chain'
    ? chainValue(env.ctx.program, owner)
    : ruleValue(env.ctx.program, owner);
  if (call.args.length === 0) {
    yield [value, env];
  } else {
    for (const e of match(call.args[0], value, env)) yield [true, e];
  }
}

// L095 attaches a block to the statement below it by row, taking a module with no rules to
// start its package on row 1; a package annotation above the package of such a module (the
// package-spanning-modules case) is then refused as unattached. That refusal is none of
// OPA's: repair the attachment here, in this leaf, when every error of the stage is that one.
const spuriousMessage = (a) => (a.scope === ''
  ? "invalid annotation scope ''. Use one of 'rule', 'document', 'package', or 'subpackages'"
  : `annotation scope '${a.scope}' must be applied to package`);
const tableOf = (set, scope) => (scope === 'package' ? set.byPackage : set.bySubpackages);

// The unattached annotations of rule-less modules whose block is the module's first
// comments, each with the scope it defaults to, or null when one cannot be a package
// annotation or its table already holds the path.
function repairable(program) {
  const found = [];
  for (const module of program.modules) {
    if (module.rules.length > 0) continue;
    for (const a of module.annotations ?? []) {
      if (a.nodeKind === null && a.line === module.comments?.[0]?.line) {
        found.push({ module, a, scope: a.scope === '' ? 'package' : a.scope });
      }
    }
  }
  const ok = ({ module, a, scope }) => (scope === 'package' || scope === 'subpackages')
    && !(a.entrypoint && scope !== 'package')
    && !tableOf(program.annotations, scope).has(keyOfPath(packagePath(module)));
  return found.every(ok) ? found : null;
}

function repairPackageAnnotations(stage, error, program) {
  if (stage !== 'annotations' || program.annotations === undefined) return false;
  const found = repairable(program);
  if (found === null || found.length === 0 || error.errors.length !== found.length) return false;
  if (!found.every(({ a }) => error.errors.some((e) => e.message === spuriousMessage(a)))) {
    return false;
  }
  for (const { module, a, scope } of found) {
    a.scope = scope;
    a.nodeKind = 'package';
    a.path = packagePath(module);
    tableOf(program.annotations, scope).set(keyOfPath(a.path), a);
  }
  return true;
}

onStageError(repairPackageAnnotations);

intercept('node', 'Call', evalMetadataCall);

const outsideRule = (name) => () => {
  throw builtinError(name, `the ${name} function must only be called within the scope of a rule`);
};

defineBuiltin('rego.metadata.rule', { fn: outsideRule('rego.metadata.rule') });
defineBuiltin('rego.metadata.chain', { fn: outsideRule('rego.metadata.chain') });
