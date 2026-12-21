// L095-annotations: the YAML of a METADATA block, as gopkg.in/yaml.v3 reads it into OPA's rawAnnotation.
// A block mapping of the annotation fields; values are block/flow mappings and sequences, plain, single- and
// double-quoted scalars, and literal/folded block scalars. Plain scalars resolve as yaml.v3 resolves them
// (null, booleans, numbers, else strings). Errors carry yaml.v3's wording for the shapes annotations take.

export class YamlError extends Error {}

const fail = (message) => {
  throw new YamlError(message);
};

// The tag yaml.v3 names a resolved plain scalar by, for its unmarshal errors.
export function yamlTag(value) {
  if (value === null) return '!!null';
  if (typeof value === 'boolean') return '!!bool';
  if (typeof value === 'number') return Number.isInteger(value) ? '!!int' : '!!float';
  if (Array.isArray(value)) return '!!seq';
  if (typeof value === 'object') return '!!map';
  return '!!str';
}

const NULLS = new Set(['', '~', 'null', 'Null', 'NULL']);
const BOOLS = { true: true, True: true, TRUE: true, false: false, False: false, FALSE: false };

// A plain scalar resolved as yaml.v3 resolves it.
function resolvePlain(text) {
  if (NULLS.has(text)) return null;
  if (Object.hasOwn(BOOLS, text)) return BOOLS[text];
  if (/^[-+]?[0-9][0-9_]*$/.test(text)) return Number(text.replaceAll('_', ''));
  if (/^0x[0-9a-fA-F_]+$/.test(text)) return Number.parseInt(text.replaceAll('_', ''), 16);
  if (/^0o[0-7_]+$/.test(text)) return Number.parseInt(text.slice(2).replaceAll('_', ''), 8);
  if (/^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9]+)?$/.test(text) && /[.eE]/.test(text)) {
    return Number(text.replaceAll('_', ''));
  }
  if (text === '.inf' || text === '.Inf' || text === '.INF' || text === '+.inf') return Infinity;
  if (text === '-.inf' || text === '-.Inf' || text === '-.INF') return -Infinity;
  if (text === '.nan' || text === '.NaN' || text === '.NAN') return NaN;
  return text;
}

// A double-quoted scalar's escapes, as YAML's.
function unescapeDouble(text) {
  const escapes = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0' };
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') {
      out += text[i];
      continue;
    }
    const c = text[++i];
    if (c === 'x' || c === 'u' || c === 'U') {
      const n = c === 'x' ? 2 : c === 'u' ? 4 : 8;
      out += String.fromCodePoint(Number.parseInt(text.slice(i + 1, i + 1 + n), 16) || 0);
      i += n;
    } else if (Object.hasOwn(escapes, c)) out += escapes[c];
    else fail(`yaml: unknown escape character ${JSON.stringify(c)}`);
  }
  return out;
}

// A flow value at `text` from `pos`: {value, end}. Mappings, sequences, quoted and plain scalars.
function flowValue(text, pos, line) {
  let i = pos;
  while (text[i] === ' ') i++;
  const c = text[i];
  if (c === '{' || c === '[') return flowCollection(text, i, line);
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < text.length && text[j] !== c) j += text[j] === '\\' && c === '"' ? 2 : 1;
    if (j >= text.length) fail(`yaml: line ${line}: found unexpected end of stream`);
    const raw = text.slice(i + 1, j);
    return { value: c === '"' ? unescapeDouble(raw) : raw.replaceAll("''", "'"), end: j + 1 };
  }
  let j = i;
  while (j < text.length && !',}]'.includes(text[j])) j++;
  const raw = text.slice(i, j).trim();
  const colon = raw.indexOf(': ');
  if (colon >= 0) return { value: raw.slice(0, colon), end: i + colon, key: true };
  return { value: resolvePlain(raw), end: j };
}

function flowCollection(text, pos, line) {
  const open = text[pos];
  const close = open === '{' ? '}' : ']';
  const items = [];
  const map = {};
  let i = pos + 1;
  for (;;) {
    while (text[i] === ' ') i++;
    if (text[i] === close) return { value: open === '{' ? map : items, end: i + 1 };
    if (i >= text.length) fail(`yaml: line ${line}: did not find expected ',' or '${close}'`);
    const first = flowValue(text, i, line);
    i = first.end;
    while (text[i] === ' ') i++;
    if (open === '{' || text[i] === ':') {
      if (text[i] !== ':') fail(`yaml: line ${line}: did not find expected ':'`);
      const v = flowValue(text, i + 1, line);
      map[String(first.value)] = v.value;
      i = v.end;
    } else items.push(first.value);
    while (text[i] === ' ') i++;
    if (text[i] === ',') i++;
    else if (text[i] !== close) fail(`yaml: line ${line}: did not find expected ',' or '${close}'`);
  }
}

// The lines of the block, each {indent, text, line} with blank and comment-only lines dropped outside block
// scalars (handled by the caller keeping raw lines).
function logicalLines(raw) {
  const lines = [];
  raw.forEach((text, idx) => {
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) fail('yaml: control characters are not allowed');
    if (text.includes('\t') && /^\s*\t/.test(text)) fail(`yaml: line ${idx + 1}: found character '\\t' that cannot start any token`);
    const indent = text.length - text.trimStart().length;
    const body = text.slice(indent);
    if (body !== '' && !body.startsWith('#')) lines.push({ indent, text: body, line: idx + 1, raw: text });
  });
  return lines;
}

// A block scalar (| or >) whose header is at lines[i], content more indented than `indent`.
function blockScalar(raw, startLine, indent, folded) {
  const parts = [];
  let blockIndent = null;
  let i = startLine;
  for (; i < raw.length; i++) {
    const text = raw[i];
    if (text.trim() === '') {
      parts.push('');
      continue;
    }
    const ind = text.length - text.trimStart().length;
    if (blockIndent === null) {
      if (ind <= indent) break;
      blockIndent = ind;
    }
    if (ind < blockIndent) break;
    parts.push(text.slice(blockIndent));
  }
  while (parts.length > 0 && parts.at(-1) === '') parts.pop();
  const joined = folded ? parts.join(' ').replaceAll('  ', '\n') : parts.join('\n');
  return { value: parts.length === 0 ? '' : `${joined}\n`, nextRaw: i };
}

// The value written after a key or dash on one line, or the nested block under it.
function inlineOrBlock(ctx, text, line, indent) {
  const trimmed = text.trim();
  if (trimmed === '|' || trimmed === '>' || trimmed === '|-' || trimmed === '>-') {
    const r = blockScalar(ctx.raw, line, indent, trimmed.startsWith('>'));
    ctx.skipRaw = r.nextRaw;
    return trimmed.endsWith('-') ? r.value.replace(/\n$/, '') : r.value;
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('"') || trimmed.startsWith("'")) {
    return flowValue(trimmed, 0, line).value;
  }
  return resolvePlain(trimmed.replace(/\s+#.*$/, ''));
}

// Parses the block node at lines[i] with at least `indent`: {value, next}.
function parseNode(ctx, i, indent) {
  const first = ctx.lines[i];
  if (first === undefined || first.indent < indent) return { value: null, next: i };
  if (first.text === '-' || first.text.startsWith('- ')) return parseSequence(ctx, i, first.indent);
  if (isMappingLine(first.text)) return parseMapping(ctx, i, first.indent);
  return { value: inlineOrBlock(ctx, first.text, first.line, first.indent), next: i + 1 };
}

function isMappingLine(text) {
  if (text.startsWith('{') || text.startsWith('[') || text.startsWith('"') || text.startsWith("'")) {
    return /^("[^"]*"|'[^']*')\s*:/.test(text);
  }
  return /^[^:\s][^:]*:(\s|$)/.test(text);
}

function splitKey(text) {
  if (text.startsWith('"') || text.startsWith("'")) {
    const q = text[0];
    const end = text.indexOf(q, 1);
    return { key: text.slice(1, end), rest: text.slice(end + 1).replace(/^\s*:\s?/, '') };
  }
  const colon = text.indexOf(':');
  return { key: text.slice(0, colon).trim(), rest: text.slice(colon + 1).replace(/^ /, '') };
}

function parseMapping(ctx, i, indent) {
  const map = {};
  while (i < ctx.lines.length && ctx.lines[i].indent === indent && isMappingLine(ctx.lines[i].text)) {
    const { key, rest } = splitKey(ctx.lines[i].text);
    const line = ctx.lines[i].line;
    ctx.keyLines.set(key, line);
    i++;
    if (rest.trim() !== '') map[key] = inlineOrBlock(ctx, rest, line, indent);
    else if (i < ctx.lines.length && ctx.lines[i].indent > indent) {
      const r = parseNode(ctx, i, indent + 1);
      map[key] = r.value;
      i = r.next;
    } else if (i < ctx.lines.length && ctx.lines[i].indent === indent && ctx.lines[i].text.startsWith('-')) {
      const r = parseSequence(ctx, i, indent);
      map[key] = r.value;
      i = r.next;
    } else map[key] = null;
    i = skipConsumed(ctx, i);
  }
  if (i < ctx.lines.length && ctx.lines[i].indent > indent) {
    fail(`yaml: line ${ctx.lines[i].line}: did not find expected key`);
  }
  return { value: map, next: i };
}

function parseSequence(ctx, i, indent) {
  const items = [];
  while (i < ctx.lines.length && ctx.lines[i].indent === indent && (ctx.lines[i].text === '-' || ctx.lines[i].text.startsWith('- '))) {
    const line = ctx.lines[i];
    const rest = line.text.slice(1).replace(/^ /, '');
    i++;
    if (rest.trim() === '') {
      if (i < ctx.lines.length && ctx.lines[i].indent > indent) {
        const r = parseNode(ctx, i, indent + 1);
        items.push(r.value);
        i = r.next;
      } else items.push(null);
    } else if (isMappingLine(rest)) {
      // A mapping starting on the dash line: its keys sit at indent + 2.
      const sub = { ...ctx, lines: [{ indent: indent + 2, text: rest, line: line.line }, ...ctx.lines.slice(i)] };
      const r = parseMapping(sub, 0, indent + 2);
      items.push(r.value);
      i += r.next - 1;
      ctx.skipRaw = sub.skipRaw;
    } else items.push(inlineOrBlock(ctx, rest, line.line, indent));
    i = skipConsumed(ctx, i);
  }
  return { value: items, next: i };
}

// Drops logical lines a block scalar already consumed from the raw text.
function skipConsumed(ctx, i) {
  if (ctx.skipRaw === undefined) return i;
  while (i < ctx.lines.length && ctx.lines[i].line <= ctx.skipRaw) i++;
  ctx.skipRaw = undefined;
  return i;
}

/** parseYAML(text): the YAML document's value, and the line each top-level key was written on. */
export function parseYAML(text) {
  const raw = text.split('\n');
  const ctx = { raw, lines: logicalLines(raw), keyLines: new Map(), skipRaw: undefined };
  if (ctx.lines.length === 0) return { value: null, keyLines: ctx.keyLines };
  const r = parseNode(ctx, 0, 0);
  if (r.next < ctx.lines.length) fail(`yaml: line ${ctx.lines[r.next].line}: did not find expected key`);
  return { value: r.value, keyLines: ctx.keyLines };
}
