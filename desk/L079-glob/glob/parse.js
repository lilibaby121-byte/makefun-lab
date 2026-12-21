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


// The runes of a string as {cp, w}: code point and its UTF-8 byte width,
// a lone surrogate read as U+FFFD (Go's []rune of the JSON-decoded text).
export function runesOf(text) {
  const out = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    out.push({ cp, w: cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4 });
  }
  return out;
}

const EOF = -1;
// Token kinds, named as gobwas's syntax.TokenType String() names them.
const T = {
  eof: 'eof', error: 'error', text: 'text', any: 'any', super: 'super',
  single: 'single', not: 'not', separator: 'separator', rangeOpen: 'range_open',
  rangeClose: 'range_close', rangeLo: 'range_lo', rangeHi: 'range_hi',
  rangeBetween: 'range_between', termsOpen: 'terms_open', termsClose: 'terms_close',
};
const TEXT_BREAKERS = new Set([0x3f, 0x2a, 0x5b, 0x7b]); // ? * [ {
const TERMS_BREAKERS = new Set([...TEXT_BREAKERS, 0x7d, 0x2c]); // + } ,

// gobwas's syntax.Lexer: tokens are fetched in batches (a whole '[...]' at
// once), pos is the byte offset after the last fetched batch, and once an
// error is set Next reports it ahead of any queued token.
function makeLexer(runes) {
  const lex = {
    runes, idx: 0, pos: 0, err: null, queue: [], terms: 0,
    last: null, hasRune: false,
  };
  lex.peek = () => (lex.idx >= runes.length ? EOF : runes[lex.idx].cp);
  lex.read = () => {
    if (lex.hasRune) {
      lex.hasRune = false;
      if (lex.last.cp !== EOF) { lex.idx += 1; lex.pos += lex.last.w; }
      return lex.last.cp;
    }
    if (lex.idx >= runes.length) { lex.last = { cp: EOF, w: 0 }; return EOF; }
    lex.last = runes[lex.idx];
    lex.idx += 1;
    lex.pos += lex.last.w;
    return lex.last.cp;
  };
  lex.unread = () => {
    if (lex.hasRune) { lex.err = 'could not unread rune'; return; }
    if (lex.last.cp === EOF) { lex.hasRune = true; return; }
    lex.idx -= 1;
    lex.pos -= lex.last.w;
    lex.hasRune = true;
  };
  lex.next = () => {
    if (lex.err !== null) return { type: T.error, data: lex.err };
    if (lex.queue.length > 0) return lex.queue.shift();
    fetchItem(lex);
    return lex.next();
  };
  return lex;
}

function fetchText(lex, breakers) {
  const data = [];
  let escaped = false;
  for (;;) {
    const r = lex.read();
    if (r === EOF) {
      if (escaped) lex.err = 'trailing backslash';
      break;
    }
    if (!escaped) {
      if (r === 0x5c) { escaped = true; continue; }
      if (breakers.has(r)) { lex.unread(); break; }
    }
    escaped = false;
    data.push(r);
  }
  if (data.length > 0) lex.queue.push({ type: T.text, data });
}

// After a '[': an optional '!', then either a lo-hi range (the second rune
// is '-') or a set of literal runes up to ']'. No escapes are resolved for
// the range ends; the set goes through fetchText, so '\]' is a member.
function fetchRange(lex) {
  let wantHi = false;
  let wantClose = false;
  let seenNot = false;
  for (;;) {
    const r = lex.read();
    if (r === EOF) { lex.err = 'unexpected end of input'; return; }
    if (wantClose) {
      if (r !== 0x5d) lex.err = 'expected close range character';
      else lex.queue.push({ type: T.rangeClose, data: r });
      return;
    }
    if (wantHi) {
      lex.queue.push({ type: T.rangeHi, data: r });
      wantClose = true;
      continue;
    }
    if (!seenNot && r === 0x21) {
      lex.queue.push({ type: T.not, data: r });
      seenNot = true;
      continue;
    }
    if (lex.peek() === 0x2d) {
      lex.read();
      lex.queue.push({ type: T.rangeLo, data: r }, { type: T.rangeBetween, data: 0x2d });
      wantHi = true;
      continue;
    }
    lex.unread();
    fetchText(lex, new Set([0x5d]));
    wantClose = true;
  }
}

function fetchItem(lex) {
  const r = lex.read();
  if (r === EOF) lex.queue.push({ type: T.eof, data: '' });
  else if (r === 0x7b) { lex.terms += 1; lex.queue.push({ type: T.termsOpen, data: r }); }
  else if (r === 0x2c && lex.terms > 0) lex.queue.push({ type: T.separator, data: r });
  else if (r === 0x7d && lex.terms > 0) {
    lex.queue.push({ type: T.termsClose, data: r });
    lex.terms -= 1;
  } else if (r === 0x5b) { lex.queue.push({ type: T.rangeOpen, data: r }); fetchRange(lex); }
  else if (r === 0x3f) lex.queue.push({ type: T.single, data: r });
  else if (r === 0x2a) {
    if (lex.read() === 0x2a) lex.queue.push({ type: T.super, data: r });
    else { lex.unread(); lex.queue.push({ type: T.any, data: r }); }
  } else {
    lex.unread();
    fetchText(lex, lex.terms > 0 ? TERMS_BREAKERS : TEXT_BREAKERS);
  }
}

const syntaxError = (lex, reason) => ({ offset: lex.pos, reason });

// parseRange, called right after the '[' token: consume up to ']'.
function parseRange(lex) {
  let not = false;
  let lo = -1;
  let hi = -1;
  let chars = null;
  for (;;) {
    const token = lex.next();
    if (token.type === T.eof) throw syntaxError(lex, 'unclosed `[`');
    if (token.type === T.error) throw syntaxError(lex, token.data);
    if (token.type === T.not) not = true;
    else if (token.type === T.rangeLo) lo = token.data;
    else if (token.type === T.rangeHi) {
      hi = token.data;
      if (hi < lo) throw syntaxError(lex, 'range hi character is less than lo');
    } else if (token.type === T.text) chars = new Set(token.data);
    else if (token.type === T.rangeClose) {
      const isRange = lo >= 0 && hi >= 0;
      if ((chars !== null) === isRange) throw syntaxError(lex, 'could not parse range');
      return isRange ? { kind: 'range', lo, hi, not } : { kind: 'set', chars, not };
    }
  }
}

const OP_TERMS = 0;
const OP_LIST = 1;

// gobwas's stack parser: leaves push matchers, '{' pushes a terms and a list
// operator remembering the stack length, ',' and '}' collapse the terms
// above the operator into one sequence or alternatives node.
export function parsePattern(pattern) {
  const lex = makeLexer(runesOf(pattern));
  const stack = [];
  const operators = [];
  const collapse = (x) => {
    const kids = stack.slice(x.index);
    const node = { kind: x.kind === OP_TERMS ? 'alt' : 'seq', kids };
    if (x.index === stack.length) stack.push(node);
    else { stack.length = x.index + 1; stack[x.index] = node; }
  };
  for (;;) {
    const token = lex.next();
    if (token.type === T.eof) break;
    if (token.type === T.error) throw syntaxError(lex, token.data);
    if (token.type === T.single) stack.push({ kind: 'single' });
    else if (token.type === T.text) stack.push({ kind: 'text', cps: token.data });
    else if (token.type === T.rangeOpen) stack.push(parseRange(lex));
    else if (token.type === T.any) stack.push({ kind: 'star', sup: false });
    else if (token.type === T.super) stack.push({ kind: 'star', sup: true });
    else if (token.type === T.termsOpen) {
      operators.push(
        { kind: OP_TERMS, index: stack.length },
        { kind: OP_LIST, index: stack.length });
    } else if (token.type === T.separator) {
      const x = operators[operators.length - 1];
      if (x === undefined) throw syntaxError(lex, 'unexpected `,`');
      if (x.kind === OP_LIST) operators.pop();
      if (x.index === stack.length) stack.push({ kind: 'void' });
      else collapse({ kind: OP_LIST, index: x.index });
      operators.push({ kind: OP_LIST, index: stack.length });
    } else if (token.type === T.termsClose) {
      for (;;) {
        const x = operators.pop();
        if (x === undefined) throw syntaxError(lex, 'unexpected `}`');
        collapse(x);
        if (x.kind === OP_TERMS) break;
      }
    } else {
      throw syntaxError(lex, `unexpected token ${token.type}`);
    }
  }
  if (operators.length !== 0) throw syntaxError(lex, 'unclosed `{`');
  return { kind: 'seq', kids: stack };
}

