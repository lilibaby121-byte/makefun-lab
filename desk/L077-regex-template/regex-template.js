// L077-regex-template: regex.template_match. Its row is in DESIGN.md "Leaves". OPA's
// regex.go (builtinRegexMatchTemplate) checks four string operands and one-byte
// delimiters, then regex_template.go's generateRegexTemplate turns the template into
// an anchored pattern: literal stretches are regexp.QuoteMeta'd, each delimited
// stretch becomes a capture group holding its own regular expression, validated on
// its own first. Matching runs over L073's compileRegex exec contract.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileRegex } from './re2.js';

const NAME = 'regex.template_match';

// Go's len(s): UTF-8 bytes, a lone surrogate counting as the 3-byte U+FFFD Go's
// string would hold in its place.
function byteLength(text) {
  let n = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return n;
}

// Go's %q for the unbalanced-delimiters message: a double-quoted Go string literal,
// printable characters as themselves, the usual escapes, anything else \x, \u or \U.
function quoteGo(text) {
  let out = '"';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') out += '\\' + ch;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (cp >= 0x20 && cp !== 0x7f && !/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/u.test(ch)) out += ch;
    else if (cp < 0x100) out += '\\x' + cp.toString(16).padStart(2, '0');
    else if (cp < 0x10000) out += '\\u' + cp.toString(16).padStart(4, '0');
    else out += '\\U' + cp.toString(16).padStart(8, '0');
  }
  return out + '"';
}

// Go's regexp.QuoteMeta: backslash before every regex metacharacter.
const quoteMeta = (raw) => raw.replace(/[\\.+*?()|[\]{}^$]/g, '\\$&');

// delimiterIndices: the first-level [start, end) index pairs of the delimited
// stretches, nesting counted. Delimiters are single bytes in Go, so the scan is by
// character here only because a one-byte delimiter is one ASCII character and no
// multi-byte character contains an ASCII byte. The same character for both
// delimiters never closes, as in Go's switch, whose start case wins.
function delimiterIndices(tpl, start, end) {
  const idxs = [];
  let level = 0;
  let idx = 0;
  for (let i = 0; i < tpl.length; i++) {
    if (tpl[i] === start) {
      level++;
      if (level === 1) idx = i;
    } else if (tpl[i] === end) {
      level--;
      if (level === 0) idxs.push(idx, i + 1);
      else if (level < 0) return null;
    }
  }
  return level === 0 ? idxs : null;
}

// generateRegexTemplate: '^' + quoted literals and '(patt)' groups + '$'. Each
// delimited pattern is validated alone as '^patt$' first, so a bad stretch reports
// Go's parse error for that stretch, not for the assembled pattern; the assembled
// pattern is then compiled whole, flag groups inside a stretch carrying over the
// literal text after it, as they do in Go.
function templateProgram(tpl, start, end) {
  const idxs = delimiterIndices(tpl, start, end);
  if (idxs === null) throw builtinError(NAME, `unbalanced braces in ${quoteGo(tpl)}`);
  let pattern = '^';
  let at = 0;
  for (let i = 0; i < idxs.length; i += 2) {
    const raw = tpl.slice(at, idxs[i]);
    at = idxs[i + 1];
    const patt = tpl.slice(idxs[i] + 1, at - 1);
    try {
      compileRegex('^' + patt + '$');
    } catch (err) {
      throw builtinError(NAME, err.message);
    }
    pattern += quoteMeta(raw) + '(' + patt + ')';
  }
  pattern += quoteMeta(tpl.slice(at)) + '$';
  try {
    return compileRegex(pattern);
  } catch (err) {
    throw builtinError(NAME, err.message);
  }
}

defineBuiltin(NAME, {
  fn: ([template, value, startDelim, endDelim]) => {
    const tpl = operandOf(NAME, 1, template, 'string');
    const match = operandOf(NAME, 2, value, 'string');
    const start = operandOf(NAME, 3, startDelim, 'string');
    const end = operandOf(NAME, 4, endDelim, 'string');
    if (byteLength(start) !== 1) {
      throw builtinError(NAME, `start delimiter has to be exactly one character long but is ${byteLength(start)} long`);
    }
    if (byteLength(end) !== 1) {
      // OPA's message names len(start) here too, so a good start delimiter makes
      // this read "but is 1 long"; kept as OPA writes it.
      throw builtinError(NAME, `end delimiter has to be exactly one character long but is ${byteLength(start)} long`);
    }
    return templateProgram(tpl, start, end).exec(match) !== null;
  },
});
