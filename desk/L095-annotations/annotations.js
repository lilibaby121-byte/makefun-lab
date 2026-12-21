// L095-annotations: METADATA comment blocks: their YAML, scopes and placement, the annotation errors. Its row
// is in DESIGN.md "Leaves".
//   checked as OPA checks them;
// - the block attaches to the first statement below it (package, import or rule); an empty scope defaults by
//   that statement (rule, document for an entrypoint rule, package, the invalid 'import'), and a scope that
//   does not fit its statement, an unknown scope, and an entrypoint outside document/package scope are the
//   parse errors OPA gives;
// - a package, document or subpackages annotation redeclared for one path is a type error.
// Each annotation is kept on its module (`module.annotations`), on its rule (`rule.annotations`, document ones
// on every rule of their path, rule ones claimed by the first rule below them), and in `program.annotations`
// for L096-metadata: {all, byPackage, byDocument, bySubpackages}, keyed by the JSON of the target path.

import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { parseYAML, yamlTag, YamlError } from './annotations/yaml.js';

const err = (code, message) => ({ code, message });
const parseErr = (message) => err(CODES.parse, message);
const commentText = (c) => c.text.replace(/^#/, '');
const isMetadata = (c) => c.col === 1 && commentText(c).trim().startsWith('METADATA');

function metadataBlocks(comments) {
  const blocks = [];
  for (let i = 0; i < comments.length;) {
    if (!isMetadata(comments[i])) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < comments.length && comments[end].col === 1 && comments[end].line - 1 === comments[end - 1].line
      && !isMetadata(comments[end])) end++;
    blocks.push(comments.slice(i, end));
    i = end;
  }
  return blocks;
}

// The row a statement starts on. Rules carry theirs; the package and imports are found in the module text,
// whose first line is the package's, anchored by a rule's row when there is one.
function statementRows(module) {
  const offsetOf = (text) => {
    const at = module.text.indexOf(text);
    return at < 0 ? 0 : module.text.slice(0, at).split('\n').length - 1;
  };
  const rule = module.rules[0];
  const packageRow = rule === undefined ? 1 : rule.line - offsetOf(rule.text);
  const rows = [{ kind: 'package', node: module.package, row: packageRow }];
  for (const imp of module.imports) rows.push({ kind: 'import', node: imp, row: packageRow + offsetOf(imp.text) });
  for (const r of module.rules) rows.push({ kind: 'rule', node: r, row: r.line });
  return rows.sort((a, b) => a.row - b.row);
}

const unmarshalErr = (line, value, into) =>
  `yaml: unmarshal errors:\n  line ${line}: cannot unmarshal ${yamlTag(value)}${typeof value === 'string' ? ` \`${value}\`` : ''} into ${into}`;

function checkField(raw, keyLines, key, ok, into) {
  if (raw[key] === undefined || raw[key] === null || ok(raw[key])) return null;
  return unmarshalErr(keyLines.get(key) ?? 1, raw[key], into);
}

const isStr = (v) => typeof v === 'string';
const isBool = (v) => typeof v === 'boolean';
const isArr = (v) => Array.isArray(v);
const isMap = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

function fieldErrors(raw, keyLines) {
  const checks = [
    ['scope', isStr, 'string'], ['title', isStr, 'string'], ['description', isStr, 'string'],
    ['entrypoint', isBool, 'bool'],
    ['organizations', (v) => isArr(v) && v.every(isStr), '[]string'],
    ['related_resources', isArr, '[]interface {}'], ['authors', isArr, '[]interface {}'],
    ['schemas', (v) => isArr(v) && v.every(isMap), '[]map[string]interface {}'],
    ['compile', isMap, 'map[string]interface {}'], ['custom', isMap, 'map[string]interface {}'],
    ['labels', isMap, 'map[string]interface {}'],
  ];
  return checks.map(([k, ok, into]) => checkField(raw, keyLines, k, ok, into)).filter((m) => m !== null);
}

const goValue = (v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v));

function parseAuthor(v) {
  if (isStr(v)) {
    const parts = v.split(/\s+/).filter((p) => p !== '');
    if (parts.length === 0) return { error: 'author is an empty string' };
    const last = parts.at(-1);
    const email = last.length >= 2 && last.startsWith('<') && last.endsWith('>') ? last.slice(1, -1) : '';
    return { name: parts.slice(0, email === '' ? parts.length : -1).join(' '), email };
  }
  if (isMap(v)) {
    const name = isStr(v.name) ? v.name.trim() : '';
    const email = isStr(v.email) ? v.email.trim() : '';
    if (name !== '' || email !== '') return { name, email };
    return { error: "'name' and/or 'email' values required in object" };
  }
  return { error: 'invalid value type, must be string or map' };
}

function parseRelated(v) {
  if (isStr(v)) {
    if (v === '') return { error: 'ref URL may not be empty string' };
    if (/[\s\x00-\x1f]/.test(v) || /%(?![0-9a-fA-F]{2})/.test(v)) {
      return { error: `parse "${v}": invalid URI for request` };
    }
    return { ref: v };
  }
  if (isMap(v)) {
    const ref = isStr(v.ref) ? v.ref.trim() : '';
    if (ref === '') return { error: "'ref' value required in object" };
    if (/[\s\x00-\x1f]/.test(ref) || /%(?![0-9a-fA-F]{2})/.test(ref)) {
      return { error: `parse "${ref}": invalid URI for request` };
    }
    return { ref, description: isStr(v.description) ? v.description.trim() : '' };
  }
  return { error: 'invalid value type, must be string or map' };
}

const REF = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*|\["(?:[^"\\]|\\.)*"\])*$/;
const refPath = (text) => text.split('.').map((s) => s.replace(/^\["(.*)"\]$/, '$1'));

// The schemas, compile, authors and related_resources entries, checked as OPA checks them: {fields} or {error}.
function entryFields(raw) {
  const out = { authors: [], relatedResources: [], schemas: [], compile: null };
  for (const v of raw.related_resources ?? []) {
    const r = parseRelated(v);
    if (r.error) return { error: `invalid related-resource definition ${goValue(v)}: ${r.error}` };
    out.relatedResources.push(r);
  }
  const rest = compileAndSchemas(raw, out);
  if (rest.error) return rest;
  for (const v of raw.authors ?? []) {
    const a = parseAuthor(v);
    if (a.error) return { error: `invalid author definition ${goValue(v)}: ${a.error}` };
    out.authors.push(a);
  }
  return { fields: out };
}

function compileAndSchemas(raw, out) {
  if (isMap(raw.compile)) {
    out.compile = { unknowns: [], maskRule: null };
    if (isArr(raw.compile.unknowns)) {
      for (const u of raw.compile.unknowns) {
        if (!isStr(u)) continue;
        if (!REF.test(u)) return { error: `invalid unknowns element ${JSON.stringify(u)}: unexpected token` };
        out.compile.unknowns.push(refPath(u));
      }
    }
    const mask = raw.compile.mask_rule;
    if (isStr(mask)) {
      if (!REF.test(mask) && !/^"(?:[^"\\]|\\.)*"$/.test(mask)) {
        return { error: `invalid mask_rule annotation ${JSON.stringify(mask)}: unexpected token` };
      }
      out.compile.maskRule = mask.startsWith('"') ? [JSON.parse(mask)] : refPath(mask);
    }
  }
  for (const pair of raw.schemas ?? []) {
    const [k, v] = Object.entries(pair)[0] ?? ['', null];
    if (!REF.test(k)) return { error: 'invalid document reference' };
    if (isStr(v)) {
      if (v !== 'schema' && !v.startsWith('schema.')) return { error: 'invalid schema reference' };
      out.schemas.push({ path: refPath(k), schema: refPath(v) });
    } else if (isMap(v)) out.schemas.push({ path: refPath(k), definition: v });
    else return { error: `invalid schema declaration for path ${JSON.stringify(k)}` };
  }
  return {};
}

// One block's annotation, or the parse error its YAML or entries give.
function parseBlock(block) {
  const yaml = block.slice(1).map((c) => commentText(c).replace(/^ /, '')).join('\n');
  if (yaml.trim() === '') return { error: parseErr('expected METADATA block, found whitespace') };
  let parsed;
  try {
    parsed = parseYAML(yaml);
  } catch (e) {
    if (e instanceof YamlError) return { error: parseErr(e.message) };
    throw e;
  }
  if (!isMap(parsed.value) && parsed.value !== null) {
    return { error: parseErr(unmarshalErr(1, parsed.value, 'ast.rawAnnotation')) };
  }
  const raw = isMap(parsed.value) ? parsed.value : {};
  const bad = fieldErrors(raw, parsed.keyLines);
  if (bad.length > 0) return { error: parseErr(bad[0]) };
  const entries = entryFields(raw);
  if (entries.error) return { error: parseErr(entries.error) };
  return {
    annotation: {
      scope: raw.scope ?? '', title: raw.title ?? '', entrypoint: raw.entrypoint ?? false,
      description: raw.description ?? '', organizations: raw.organizations ?? [],
      ...entries.fields, custom: raw.custom ?? null, labels: raw.labels ?? null,
      line: block[0].line,
    },
  };
}

const packagePath = (module) => module.package.path.map((s) => s.value);
const rulePath = (module, rule) => [
  ...packagePath(module), rule.ref.head.name,
  ...rule.ref.path.filter((s) => s.kind === 'Scalar').map((s) => s.value),
];

// The scope and attachment errors of one annotation, defaulting its scope by its statement.
function scopeErrors(a) {
  const errors = [];
  if (a.scope === '') {
    if (a.nodeKind === 'rule') a.scope = a.entrypoint ? 'document' : 'rule';
    else if (a.nodeKind === 'package') a.scope = 'package';
    else if (a.nodeKind === 'import') a.scope = 'import';
  }
  const want = a.scope === 'rule' || a.scope === 'document' ? 'rule'
    : a.scope === 'package' || a.scope === 'subpackages' ? 'package' : null;
  if (want === null) {
    errors.push(parseErr(`invalid annotation scope '${a.scope}'. Use one of 'rule', 'document', 'package', or 'subpackages'`));
  } else if (a.nodeKind !== want) {
    const have = a.nodeKind === null ? '' : ` (have ${a.nodeKind})`;
    errors.push(parseErr(`annotation scope '${a.scope}' must be applied to ${want}${have}`));
  }
  if (a.entrypoint && a.scope !== 'document' && a.scope !== 'package') {
    errors.push(parseErr(`annotation entrypoint applied to non-document or package scope '${a.scope}'`));
  }
  return errors;
}

// Document annotations go to every rule of their path; a rule annotation is claimed by the first rule of its
// path below it that no earlier annotation claimed, as attachRuleAnnotations does.
function attachToRules(module, annotations) {
  const pending = new Map();
  for (const rule of module.rules) {
    rule.annotations = [];
    const path = JSON.stringify(rulePath(module, rule));
    for (const a of annotations) {
      if (JSON.stringify(a.path) !== path) continue;
      if (a.scope === 'document') rule.annotations.push(a);
      else if (a.scope === 'rule' && a.line < rule.line) {
        if (!pending.has(path)) pending.set(path, []);
        if (!pending.get(path).includes(a)) pending.get(path).push(a);
      }
    }
    const claimed = pending.get(path) ?? [];
    rule.annotations.push(...claimed);
    if (claimed.length > 0) pending.set(path, claimed.slice(0, -1));
  }
}

// The annotation set, with the redeclared errors of package/document/subpackages annotations.
function annotationSet(all, errors) {
  const seen = new Map();
  const set = { all, byPackage: new Map(), byDocument: new Map(), bySubpackages: new Map() };
  for (const a of all) {
    const table = a.scope === 'package' ? set.byPackage
      : a.scope === 'document' ? set.byDocument : a.scope === 'subpackages' ? set.bySubpackages : null;
    if (table === null || a.path === null) continue;
    const key = JSON.stringify(a.path);
    const seenKey = `${a.scope === 'package' ? 'package' : 'tree'}:${key}`;
    const other = seen.get(seenKey);
    if (other !== undefined) {
      errors.push(err(CODES.type, `${a.scope} annotation redeclared: module-${other.module}.rego:${other.line}`));
    } else {
      seen.set(seenKey, a);
      table.set(key, a);
    }
  }
  return set;
}

/** parseAnnotations(program): the `annotations` stage. */
export function parseAnnotations(program) {
  const errors = [];
  const all = [];
  for (const [index, module] of program.modules.entries()) {
    const rows = statementRows(module);
    module.annotations = [];
    for (const block of metadataBlocks(module.comments ?? [])) {
      const { annotation, error } = parseBlock(block);
      if (error) {
        errors.push(error);
        continue;
      }
      const stmt = rows.find((r) => r.row > block[0].line) ?? null;
      annotation.nodeKind = stmt?.kind ?? null;
      annotation.module = index;
      annotation.path = stmt?.kind === 'package' ? packagePath(module)
        : stmt?.kind === 'rule' ? rulePath(module, stmt.node) : null;
      errors.push(...scopeErrors(annotation));
      module.annotations.push(annotation);
      all.push(annotation);
    }
    attachToRules(module, module.annotations);
  }
  const set = annotationSet(all, errors);
  program.annotations = set;
  if (errors.length > 0) throw compileErrors(errors);
}

defineStage('annotations', parseAnnotations);
