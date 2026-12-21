// L076-regex-replace: regex.replace with Go's `$1` and `${name}` expansion. Its row is in
// DESIGN.md "Leaves". OPA's regex.go (builtinRegexReplace) checks three string operands
// (string, pattern, replacement), compiles the pattern with regexp.Compile and answers
// re.ReplaceAllString(text, replacement): Go's replaceAll walk and expand, over L073's
// compileRegex exec contract.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileRegex } from './re2.js';

// The width in string indices of the code point at `pos`, Go's utf8.DecodeRuneInString
// step: a surrogate pair is one rune, anything else (a lone surrogate included) is one,
// and past the end it is 0.
const runeWidth = (text, pos) => {
  if (pos >= text.length) return 0;
  const hi = text.charCodeAt(pos);
  const lo = text.charCodeAt(pos + 1);
  return hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff ? 2 : 1;
};

// Go's extract: the name from a leading "name" or "{name}" in `str` (the $ already
// removed), the longest run of Unicode letters, digits and underscores. A purely numeric
// name is its number, unless it has a leading zero or overflows Go's 1e8 cap, when it is
// a name like any other. An empty name or a missing closing brace is malformed.
const NAME_CHAR = /[\p{L}\p{Nd}_]/u;
function extract(str) {
  if (str === '') return null;
  const brace = str[0] === '{';
  const body = brace ? str.slice(1) : str;
  let i = 0;
  while (i < body.length) {
    const width = runeWidth(body, i);
    if (!NAME_CHAR.test(body.slice(i, i + width))) break;
    i += width;
  }
  if (i === 0) return null;
  const name = body.slice(0, i);
  if (brace) {
    if (body[i] !== '}') return null;
    i++;
  }
  let num = 0;
  for (const ch of name) {
    if (ch < '0' || ch > '9' || num >= 1e8) {
      num = -1;
      break;
    }
    num = num * 10 + (ch.charCodeAt(0) - 48);
  }
  if (name[0] === '0' && name.length > 1) num = -1;
  return { name, num, rest: body.slice(i) };
}

// The text a $ reference expands to for one match: group `num` (0 is the whole match),
// or the first group named `name` that took part. Out of range, unmatched and unknown
// references expand to nothing.
function reference(program, text, hit, name, num) {
  if (num >= 0) {
    if (num === 0) return text.slice(hit.start, hit.end);
    const group = hit.groups[num - 1];
    return group ? text.slice(group[0], group[1]) : '';
  }
  for (let i = 0; i < program.names.length; i++) {
    const group = hit.groups[i];
    if (program.names[i] === name && group) return text.slice(group[0], group[1]);
  }
  return '';
}

// Go's expand: $$ is a literal $, a malformed $ is raw text, and $name / ${name} expand
// by reference above. Backslashes mean nothing here.
function expand(program, text, hit, template) {
  let out = '';
  let rest = template;
  for (;;) {
    const at = rest.indexOf('$');
    if (at < 0) return out + rest;
    out += rest.slice(0, at);
    rest = rest.slice(at + 1);
    if (rest[0] === '$') {
      out += '$';
      rest = rest.slice(1);
      continue;
    }
    const got = extract(rest);
    if (got === null) {
      out += '$';
      continue;
    }
    out += reference(program, text, hit, got.name, got.num);
    rest = got.rest;
  }
}

// Go's replaceAll walk: copy the unmatched text before each match, insert the expanded
// replacement unless the match is empty and immediately after another match, and always
// advance the search at least one rune past where it started.
function replaceAll(program, text, replacement) {
  let out = '';
  let lastMatchEnd = 0;
  let searchPos = 0;
  while (searchPos <= text.length) {
    const hit = program.exec(text, searchPos);
    if (hit === null) break;
    out += text.slice(lastMatchEnd, hit.start);
    if (hit.end > lastMatchEnd || hit.start === 0) {
      out += expand(program, text, hit, replacement);
    }
    lastMatchEnd = hit.end;
    const width = runeWidth(text, searchPos);
    if (searchPos + width > hit.end) searchPos += width;
    else if (searchPos + 1 > hit.end) searchPos++;
    else searchPos = hit.end;
  }
  return out + text.slice(lastMatchEnd);
}

defineBuiltin('regex.replace', {
  fn: ([text, pattern, replacement]) => {
    const str = operandOf('regex.replace', 1, text, 'string');
    const pat = operandOf('regex.replace', 2, pattern, 'string');
    const repl = operandOf('regex.replace', 3, replacement, 'string');
    let program;
    try {
      program = compileRegex(pat);
    } catch (err) {
      throw builtinError('regex.replace', err.message);
    }
    return replaceAll(program, str, repl);
  },
});
