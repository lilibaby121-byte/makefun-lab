// L073-re2 compiler: the parse tree to a Thompson NFA program for the Pike VM in exec.js. Instructions are
// {op: 'char', test} (consume one code point the predicate accepts), {op: 'split', x, y} (try x first: the
// leftmost-first priority), {op: 'jmp', x}, {op: 'save', slot} (record the text index in a capture slot),
// {op: 'assert', kind} and {op: 'match'}. A counted repetition is expanded, as Go's prog.Compile expands it:
// min copies, then a star for an unbounded tail or nested quests for a bounded one, so a capture inside takes
// the last copy's span. The product limit in the parser keeps the expansion honest; a program past the cap
// here is Go's "expression too large".

import { DESC, parseError } from './classes.js';

const MAX_INSTS = 500000;

/** The program of a parse tree: an instruction array ending in 'match'. Throws Go's too-large error. */
export function compileTree(tree, pattern) {
  const prog = [];
  emit(prog, tree, pattern);
  prog.push({ op: 'match' });
  return prog;
}

function push(prog, inst, pattern) {
  if (prog.length >= MAX_INSTS) throw parseError(DESC.large, pattern);
  prog.push(inst);
  return prog.length - 1;
}

function emit(prog, node, pattern) {
  switch (node.k) {
    case 'empty':
      return;
    case 'char':
      push(prog, { op: 'char', test: node.test }, pattern);
      return;
    case 'assert':
      push(prog, { op: 'assert', kind: node.kind }, pattern);
      return;
    case 'concat':
      for (const sub of node.subs) emit(prog, sub, pattern);
      return;
    case 'alt':
      emitAlt(prog, node.subs, pattern);
      return;
    case 'capture':
      push(prog, { op: 'save', slot: node.cap * 2 }, pattern);
      emit(prog, node.sub, pattern);
      push(prog, { op: 'save', slot: node.cap * 2 + 1 }, pattern);
      return;
    default:
      emitRepeat(prog, node, pattern);
  }
}

// Alternation in priority order: split(branch, rest) branch jmp end, rest, end.
function emitAlt(prog, subs, pattern) {
  const jmps = [];
  subs.forEach((sub, i) => {
    if (i === subs.length - 1) {
      emit(prog, sub, pattern);
      return;
    }
    const split = push(prog, { op: 'split', x: prog.length + 1, y: -1 }, pattern);
    emit(prog, sub, pattern);
    jmps.push(push(prog, { op: 'jmp', x: -1 }, pattern));
    prog[split].y = prog.length;
  });
  for (const jmp of jmps) prog[jmp].x = prog.length;
}

function emitRepeat(prog, node, pattern) {
  for (let i = 0; i < node.min; i++) emit(prog, node.sub, pattern);
  if (node.max < 0) {
    emitStar(prog, node, pattern);
    return;
  }
  emitQuests(prog, node, node.max - node.min, pattern);
}

// x* (greedy: split(body, next); lazy: split(next, body)), body, jmp back.
function emitStar(prog, node, pattern) {
  const split = push(prog, { op: 'split', x: -1, y: -1 }, pattern);
  const body = prog.length;
  emit(prog, node.sub, pattern);
  push(prog, { op: 'jmp', x: split }, pattern);
  prog[split].x = node.greedy ? body : prog.length;
  prog[split].y = node.greedy ? prog.length : body;
}

// k optional copies nested, (x(x(x)?)?)?, so a later copy is taken only when every earlier one was: the
// quest splits chain to the common end, greedy preferring the body, lazy preferring the end.
function emitQuests(prog, node, k, pattern) {
  const splits = [];
  for (let i = 0; i < k; i++) {
    const split = push(prog, { op: 'split', x: -1, y: -1 }, pattern);
    splits.push(split);
    prog[split].x = node.greedy ? prog.length : -2;
    prog[split].y = node.greedy ? -2 : prog.length;
    emit(prog, node.sub, pattern);
  }
  for (const split of splits) {
    if (prog[split].x === -2) prog[split].x = prog.length;
    if (prog[split].y === -2) prog[split].y = prog.length;
  }
}
