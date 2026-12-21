// L075-regex-split: regex.split. Its row is in DESIGN.md "Leaves". OPA's regex.go
// (builtinRegexSplit) checks two string operands, compiles the pattern with regexp.Compile
// and answers re.Split(text, -1): Go's regexp Split with no count limit, over L073's
// compileRegex exec contract. Capture groups never enter the answer.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileRegex } from './re2.js';

// The width in string indices of the code point at `pos`, Go's utf8.DecodeRuneInString
// step: a surrogate pair is one rune, anything else (a lone surrogate included) is one.
const runeWidth = (text, pos) => {
  const hi = text.charCodeAt(pos);
  const lo = text.charCodeAt(pos + 1);
  return hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff ? 2 : 1;
};

// Go's Regexp.matches walk: successive non-overlapping matches. An empty match at the
// search position advances one rune past it, and an empty match abutting the previous
// match's end is ignored; an empty match found ahead of the search position is yielded
// once, then re-found at its own position and ignored there.
function allMatches(program, text) {
  const matches = [];
  let pos = 0;
  let prevMatchEnd = -1;
  while (pos <= text.length) {
    const hit = program.exec(text, pos);
    if (hit === null) break;
    let accept = true;
    if (hit.end === pos) {
      if (hit.start === prevMatchEnd) accept = false;
      pos = pos < text.length ? pos + runeWidth(text, pos) : text.length + 1;
    } else {
      pos = hit.end;
    }
    prevMatchEnd = hit.end;
    if (accept) matches.push(hit);
  }
  return matches;
}

// Go's Regexp.Split(s, -1): the substrings between the matches. A match ending at 0
// (the empty match at the start) contributes no leading piece; the tail after the last
// match is kept whenever the last match started before the end, so a match at the very
// end leaves a trailing empty piece. A non-empty pattern on an empty string answers
// [""], while the empty pattern on an empty string answers [].
function splitText(pattern, program, text) {
  if (pattern.length > 0 && text.length === 0) return [''];
  const pieces = [];
  let beg = 0;
  let end = 0;
  for (const match of allMatches(program, text)) {
    end = match.start;
    if (match.end !== 0) pieces.push(text.slice(beg, end));
    beg = match.end;
  }
  if (end !== text.length) pieces.push(text.slice(beg));
  return pieces;
}

defineBuiltin('regex.split', {
  fn: ([pattern, text]) => {
    const pat = operandOf('regex.split', 1, pattern, 'string');
    const str = operandOf('regex.split', 2, text, 'string');
    let program;
    try {
      program = compileRegex(pat);
    } catch (err) {
      throw builtinError('regex.split', err.message);
    }
    return splitText(pat, program, str);
  },
});
