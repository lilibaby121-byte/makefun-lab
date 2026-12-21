// L074-regex-find: regex.find_n, regex.find_all_string_submatch_n. Its row is in
// DESIGN.md "Leaves". OPA's regex.go (builtinRegexFindN and
// builtinRegexFindAllStringSubmatchN) checks pattern and string operands and an integer
// count, compiles the pattern with regexp.Compile and answers Go's FindAllString /
// FindAllStringSubmatch over L073's compileRegex exec contract: the whole match first,
// then each capture group, an unmatched group as "" (Go's index form has -1 there).

import { builtinError, operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileRegex } from './re2.js';

// builtins.IntOperand over util.Atoi64: an integer number's text, a fraction of zeros
// allowed (2.0 counts, 1e3 does not), at most 19 characters after the sign, and a
// magnitude past int64 refused. Answers a bigint, or null.
function atoi64(text) {
  const m = /^(-?)([0-9]+)(?:\.0+)?$/.exec(text);
  if (m === null || text.length - m[1].length > 19) return null;
  const magnitude = BigInt(m[2]);
  const cap = m[1] === '-' ? 1n << 63n : (1n << 63n) - 1n;
  return magnitude > cap ? null : m[1] === '-' ? -magnitude : magnitude;
}

function countOperand(name, value) {
  operandOf(name, 3, value, 'number');
  const n = atoi64(value.text);
  if (n === null) {
    throw operandError(name, 3, 'must be integer number but got floating-point number');
  }
  return n;
}

// Go's FindAll walk, at most `limit` matches (a negative limit is all of them, zero is
// none): successive non-overlapping matches, an empty match at the search position
// advancing one rune past it, and an empty match abutting the previous match's end
// ignored. The same walk L075's split and L076's replace use, written recursively.
function findAll(program, text, limit) {
  const walk = (at, prevEnd, found) => {
    if (at > text.length || (limit >= 0n && BigInt(found.length) >= limit)) return found;
    const hit = program.exec(text, at);
    if (hit === null) return found;
    const emptyHere = hit.end === at;
    const step = emptyHere
      ? at + (at < text.length && text.codePointAt(at) > 0xffff ? 2 : 1)
      : hit.end;
    const keep = !(emptyHere && hit.start === prevEnd);
    return walk(step, hit.end, keep ? [...found, hit] : found);
  };
  return walk(0, -1, []);
}

// The shared operand checks and compile, in OPA's order: pattern, string, count, then
// the pattern compiles or throws Go's parse words under this builtin's name.
function prepare(name, pattern, text, count) {
  const pat = operandOf(name, 1, pattern, 'string');
  const str = operandOf(name, 2, text, 'string');
  const limit = countOperand(name, count);
  try {
    return { program: compileRegex(pat), text: str, limit };
  } catch (err) {
    throw builtinError(name, err.message);
  }
}

defineBuiltin('regex.find_n', {
  fn: ([pattern, text, count]) => {
    const { program, text: str, limit } = prepare('regex.find_n', pattern, text, count);
    return findAll(program, str, limit).map((hit) => str.slice(hit.start, hit.end));
  },
});

defineBuiltin('regex.find_all_string_submatch_n', {
  fn: ([pattern, text, count]) => {
    const name = 'regex.find_all_string_submatch_n';
    const { program, text: str, limit } = prepare(name, pattern, text, count);
    return findAll(program, str, limit).map((hit) => [
      str.slice(hit.start, hit.end),
      ...hit.groups.map((group) => (group ? str.slice(group[0], group[1]) : '')),
    ]);
  },
});
