// L073-re2: The RE2 engine, Go's regexp syntax and leftmost-first matching, regex.match, regex.is_valid. Its
// row is in DESIGN.md "Leaves". The engine is parse.js (Go's regexp/syntax with Perl flags), classes.js
// (character classes as predicates, Go's error words and escapes), compile.js (the Thompson NFA program) and
// exec.js (the Pike VM). OPA's regex.go: regex.is_valid answers false for a bad pattern and for a non-string
// operand alike, never throwing; regex.match compiles with regexp.Compile and a failure is a builtin error
// in Go's words.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compileTree } from './re2/compile.js';
import { execProgram } from './re2/exec.js';
import { parsePattern } from './re2/parse.js';

/**
 * compileRegex(pattern): the compiled RE2 program of `pattern`, or an Error of Go's parse message
 * ("error parsing regexp: <desc>: `<expr>`") for the caller to wrap in its own builtin name.
 *
 * The program is {exec, groupCount, names}. groupCount is the number of capture groups; names[i] is group
 * i+1's name, '' when unnamed (Go's SubexpNames without the whole match). exec(text, from) searches `text`
 * at or after the JavaScript string index `from` (default 0) and returns null, or {start, end, groups,
 * names}: start and end are the whole match's string indices, groups[i] is group i+1's [start, end] index
 * pair or null when the group took no part, and names is the program's names. Indices are string indices,
 * not byte offsets; an empty match has start === end. Assertions see the whole text, so ^ anchors at the
 * text's start (or a line's, under (?m)) wherever `from` points, and \b looks at the character before
 * `from`. Advancing past an empty match when walking matches is the caller's business, as in Go's FindAll.
 */
export function compileRegex(pattern) {
  const { tree, groupCount, names } = parsePattern(pattern);
  const prog = compileTree(tree, pattern);
  return {
    groupCount,
    names,
    exec(text, from = 0) {
      const hit = execProgram(prog, text, from, groupCount);
      if (hit === null) return null;
      const groups = [];
      for (let i = 1; i <= groupCount; i++) {
        const [start, end] = [hit.caps[i * 2], hit.caps[i * 2 + 1]];
        groups.push(start < 0 || end < 0 ? null : [start, end]);
      }
      return { start: hit.start, end: hit.end, groups, names };
    },
  };
}

defineBuiltin('regex.match', {
  fn: ([pattern, text]) => {
    const pat = operandOf('regex.match', 1, pattern, 'string');
    const str = operandOf('regex.match', 2, text, 'string');
    let program;
    try {
      program = compileRegex(pat);
    } catch (err) {
      throw builtinError('regex.match', err.message);
    }
    return program.exec(str) !== null;
  },
});

defineBuiltin('regex.is_valid', {
  fn: ([pattern]) => {
    if (typeof pattern !== 'string') return false;
    try {
      compileRegex(pattern);
      return true;
    } catch {
      return false;
    }
  },
});
