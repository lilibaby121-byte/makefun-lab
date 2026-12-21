// L079-glob: glob.match with delimiters, glob.quote_meta. Its row is in
// DESIGN.md "Leaves". OPA's builtinGlobMatch (v1/topdown/glob.go) checks a
// string pattern, a null-or-array delimiters operand (empty array means the
// default ['.'], null means none) and a string to match, then compiles with
// gobwas/glob v1.1.0 (the version OPA v1.23.0 pins) and matches. That
// library's lexer and stack parser are ported here as they stand, error
// offsets included; the matcher tree is then run as a Thompson NFA, which
// decides the same language as gobwas's backtracking walk: a sequence of
// terms, '{a,b}' alternatives, '*' any run of non-separator runes, '**' any
// run at all, '?' one non-separator rune, '[abc]'/'[!a-c]' one rune from a
// set or range (separators not excluded there), '\' escaping the next rune
// into a literal, and every other rune a literal -- '}', ',' and ']' too,
// outside the construct that gives them meaning.

import { builtinError, operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';
import { parsePattern, runesOf } from './glob/parse.js';

// Compile the tree to NFA instructions {op, test, x, y}: char consumes one
// rune its test accepts, split/jmp are epsilon moves, match accepts.
function compile(node, sep, prog) {
  const emit = (ins) => { prog.push(ins); return prog.length - 1; };
  const char = (test) => emit({ op: 'char', test });
  if (node.kind === 'seq') { for (const kid of node.kids) compile(kid, sep, prog); }
  else if (node.kind === 'alt') {
    const jmps = [];
    node.kids.forEach((kid, i) => {
      if (i < node.kids.length - 1) {
        const split = emit({ op: 'split' });
        prog[split].x = prog.length;
        compile(kid, sep, prog);
        jmps.push(emit({ op: 'jmp' }));
        prog[split].y = prog.length;
      } else compile(kid, sep, prog);
    });
    for (const jmp of jmps) prog[jmp].x = prog.length;
  } else if (node.kind === 'text') {
    for (const cp of node.cps) char((r) => r === cp);
  } else if (node.kind === 'star') {
    const split = emit({ op: 'split' });
    prog[split].x = prog.length;
    char((r) => node.sup || !sep.has(r));
    emit({ op: 'jmp', x: split });
    prog[split].y = prog.length;
  } else if (node.kind === 'single') char((r) => !sep.has(r));
  else if (node.kind === 'set') char((r) => node.chars.has(r) !== node.not);
  else if (node.kind === 'range') {
    char((r) => (node.lo <= r && r <= node.hi) !== node.not);
  }
  // void emits nothing: it matches the empty string.
}

function matchPattern(root, sep, text) {
  const prog = [];
  compile(root, sep, prog);
  prog.push({ op: 'match' });
  const closure = (pcs, pc) => {
    if (pcs.has(pc)) return;
    pcs.add(pc);
    const ins = prog[pc];
    if (ins.op === 'split') { closure(pcs, ins.x); closure(pcs, ins.y); }
    else if (ins.op === 'jmp') closure(pcs, ins.x);
  };
  let current = new Set();
  closure(current, 0);
  for (const { cp } of runesOf(text)) {
    const next = new Set();
    for (const pc of current) {
      const ins = prog[pc];
      if (ins.op === 'char' && ins.test(cp)) closure(next, pc + 1);
    }
    current = next;
    if (current.size === 0) return false;
  }
  for (const pc of current) if (prog[pc].op === 'match') return true;
  return false;
}

// OPA's delimiters operand: null for none, an array of one-rune strings
// (empty for the default '.'), anything else a type error at operand 2.
function delimitersOf(value) {
  if (value === null) return new Set();
  operandOf('glob.match', 2, value, 'array', 'null');
  const sep = new Set();
  for (const item of value) {
    if (typeName(item) !== 'string') {
      throw operandElementError('glob.match', 2, value, item, 'string');
    }
    const runes = runesOf(item);
    if (runes.length !== 1) {
      throw operandElementError('glob.match', 2, value, item, 'rune');
    }
    sep.add(runes[0].cp);
  }
  if (sep.size === 0) sep.add(0x2e);
  return sep;
}

defineBuiltin('glob.match', {
  fn: ([pattern, delimiters, match]) => {
    operandOf('glob.match', 1, pattern, 'string');
    const sep = delimitersOf(delimiters);
    operandOf('glob.match', 3, match, 'string');
    let root;
    try {
      root = parsePattern(pattern);
    } catch (err) {
      throw builtinError('glob.match',
        `glob: syntax error at ${err.offset}: ${err.reason}`);
    }
    return matchPattern(root, sep, match);
  },
});

// gobwas's QuoteMeta: backslash-escape every meta character
// (* ? \ [ ] { }); ',', '!' and '-' are context-only and stay bare.
const SPECIALS = new Set(['*', '?', '\\', '[', ']', '{', '}']);
defineBuiltin('glob.quote_meta', {
  fn: ([pattern]) => {
    operandOf('glob.quote_meta', 1, pattern, 'string');
    let out = '';
    for (const ch of pattern) out += SPECIALS.has(ch) ? `\\${ch}` : ch;
    return out;
  },
});
