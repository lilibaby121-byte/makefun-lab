// L073-re2 character classes as code-point predicates. Go's regexp/syntax builds rune-range classes; a predicate
// composed with or/not is the same set, and the Unicode tables are JavaScript's \p tables, which DESIGN.md
// "Where a JavaScript clone parts from OPA" says agree with Go's on every character a case uses. The names a
// \p{...} may use are Go's, though: unicode.Categories and unicode.Scripts of the Go release, plus Any.
const MAX_RUNE = 0x10ffff;
/** The predicate of the flat range list [lo, hi, lo, hi, ...]. */
export function rangePred(ranges) {
  return (cp) => {
    for (let i = 0; i < ranges.length; i += 2) {
      if (cp >= ranges[i] && cp <= ranges[i + 1]) return true;
    }
    return false;
  };
}
/** The predicate matching one code point, or its whole simple-fold orbit when `fold`. */
export function literalPred(cp, fold) {
  if (!fold) return (c) => c === cp;
  const orbit = foldOrbit(cp);
  return (c) => orbit.includes(c);
}
/** `pred` widened to the fold orbit of every code point it accepts (Go's appendFoldedRange). */
export function foldPred(pred) {
  return (cp) => foldOrbit(cp).some((c) => pred(c));
}
/** The simple-fold orbit of `cp`: itself and the code points Go's unicode.SimpleFold cycles through. */
export function foldOrbit(cp) {
  const seen = [cp];
  for (let i = 0; i < seen.length; i++) {
    for (const c of foldNeighbours(seen[i])) {
      if (!seen.includes(c)) seen.push(c);
    }
  }
  return seen;
}
// Case neighbours of one code point. JavaScript's case maps are full mappings, so only single-code-point results
// count; the specials are the fold orbits a case map alone does not close (Kelvin and Angstrom signs, long s,
// final sigma, and the Greek letters with dialytika whose fold partners are not their case pair).
const FOLD_SPECIALS = new Map([
  [0x212a, [0x4b, 0x6b]], [0x4b, [0x212a]], [0x6b, [0x212a]],
  [0x212b, [0xc5, 0xe5]], [0xc5, [0x212b]], [0xe5, [0x212b]],
  [0x17f, [0x53, 0x73]], [0x53, [0x17f]], [0x73, [0x17f]],
  [0x3c2, [0x3a3, 0x3c3]], [0x3a3, [0x3c2]], [0x3c3, [0x3c2]],
]);
function foldNeighbours(cp) {
  if (cp < 0x41 || cp > 0x1e943) return [];
  const ch = String.fromCodePoint(cp);
  const out = [...(FOLD_SPECIALS.get(cp) ?? [])];
  for (const mapped of [ch.toLowerCase(), ch.toUpperCase()]) {
    const points = [...mapped];
    if (points.length === 1) out.push(points[0].codePointAt(0));
  }
  return out;
}
// Perl classes (Go's perl_groups.go): \d, \s and \w are ASCII sets, their capitals the negation.
const PERL = {
  d: [0x30, 0x39],
  s: [0x9, 0xa, 0xc, 0xd, 0x20, 0x20],
  w: [0x30, 0x39, 0x41, 0x5a, 0x5f, 0x5f, 0x61, 0x7a],
};
/** {pred, sign} of a Perl class escape letter (d, D, s, S, w, W), or null when `ch` is none. */
export function perlClass(ch) {
  const ranges = PERL[ch.toLowerCase()];
  if (ranges === undefined || !'dDsSwW'.includes(ch)) return null;
  return { pred: rangePred(ranges), sign: ch === ch.toLowerCase() ? 1 : -1 };
}
// The twelve POSIX classes of Go's perl_groups.go, ASCII sets.
const POSIX = {
  alnum: [0x30, 0x39, 0x41, 0x5a, 0x61, 0x7a],
  alpha: [0x41, 0x5a, 0x61, 0x7a],
  ascii: [0x0, 0x7f],
  blank: [0x9, 0x9, 0x20, 0x20],
  cntrl: [0x0, 0x1f, 0x7f, 0x7f],
  digit: [0x30, 0x39],
  graph: [0x21, 0x7e],
  lower: [0x61, 0x7a],
  print: [0x20, 0x7e],
  punct: [0x21, 0x2f, 0x3a, 0x40, 0x5b, 0x60, 0x7b, 0x7e],
  space: [0x9, 0xd, 0x20, 0x20],
  upper: [0x41, 0x5a],
  word: [0x30, 0x39, 0x41, 0x5a, 0x5f, 0x5f, 0x61, 0x7a],
  xdigit: [0x30, 0x39, 0x41, 0x46, 0x61, 0x66],
};
/** {pred, sign} of a POSIX class name as written inside [::] (a leading ^ negates), or null when unknown. */
export function posixClass(name) {
  const negated = name.startsWith('^');
  const ranges = POSIX[negated ? name.slice(1) : name];
  if (ranges === undefined) return null;
  return { pred: rangePred(ranges), sign: negated ? -1 : 1 };
}
// Go's unicode.Categories keys (note: no Cn; an unassigned code point is in no category table).
const CATEGORIES = new Set(('C Cc Cf Co Cs L Ll Lm Lo Lt Lu M Mc Me Mn N Nd Nl No P Pc Pd Pe Pf Pi Po Ps ' +
  'S Sc Sk Sm So Z Zl Zp Zs').split(' '));
// Go's unicode.Scripts keys, in three literals under the 1 KiB cap.
const SCRIPTS = new Set((
  'Adlam Ahom Anatolian_Hieroglyphs Arabic Armenian Avestan Balinese Bamum Bassa_Vah Batak Bengali Bhaiksuki ' +
  'Bopomofo Brahmi Braille Buginese Buhid Canadian_Aboriginal Carian Caucasian_Albanian Chakma Cham Cherokee ' +
  'Chorasmian Common Coptic Cuneiform Cypriot Cypro_Minoan Cyrillic Deseret Devanagari Dives_Akuru Dogra ' +
  'Duployan Egyptian_Hieroglyphs Elbasan Elymaic Ethiopic Georgian Glagolitic Gothic Grantha Greek Gujarati ' +
  'Gunjala_Gondi Gurmukhi Han Hangul Hanifi_Rohingya Hanunoo Hatran Hebrew Hiragana Imperial_Aramaic Inherited ' +
  'Inscriptional_Pahlavi Inscriptional_Parthian Javanese Kaithi Kannada Katakana Kawi Kayah_Li Kharoshthi ' +
  'Khitan_Small_Script Khmer Khojki Khudawadi Lao Latin Lepcha Limbu Linear_A Linear_B Lisu Lycian Lydian ' +
  'Mahajani Malayalam Mandaic Manichaean Marchen Masaram_Gondi Medefaidrin Meetei_Mayek Mende_Kikakui ' +
  'Meroitic_Cursive Meroitic_Hieroglyphs Miao Modi Mongolian Mro Multani Myanmar Nabataean Nag_Mundari ' +
  'Nandinagari New_Tai_Lue Newa Nko Nushu Nyiakeng_Puachue_Hmong Ogham Ol_Chiki Old_Hungarian Old_Italic ' +
  'Old_North_Arabian Old_Permic Old_Persian Old_Sogdian Old_South_Arabian Old_Turkic Old_Uyghur Oriya Osage ' +
  'Osmanya Pahawh_Hmong Palmyrene Pau_Cin_Hau Phags_Pa Phoenician Psalter_Pahlavi Rejang Runic Samaritan ' +
  'Saurashtra Sharada Shavian Siddham SignWriting Sinhala Sogdian Sora_Sompeng Soyombo Sundanese ' +
  'Syloti_Nagri Syriac Tagalog Tagbanwa Tai_Le Tai_Tham Tai_Viet Takri Tamil Tangsa Tangut Telugu Thaana ' +
  'Thai Tibetan Tifinagh Tirhuta Toto Ugaritic Vai Vithkuqi Wancho Warang_Citi Yezidi Yi Zanabazar_Square'
).split(' '));
const unicodeCache = new Map();
/**
 * The predicate of a Unicode class name (a category, a script, or Any), or null when Go has no such table.
 * A script name JavaScript's tables do not know yet matches nothing rather than failing the parse: the name is
 * Go's, and DESIGN.md keeps case text to characters both tables agree on.
 */
export function unicodeClass(name) {
  if (name === 'Any') return () => true;
  const isCategory = CATEGORIES.has(name);
  if (!isCategory && !SCRIPTS.has(name)) return null;
  let pred = unicodeCache.get(name);
  if (pred === undefined) {
    pred = unicodePred(name, isCategory);
    unicodeCache.set(name, pred);
  }
  return pred;
}
function unicodePred(name, isCategory) {
  let re = null;
  try {
    re = new RegExp(isCategory ? `\\p{${name}}` : `\\p{Script=${name}}`, 'u');
  } catch {
    re = null;
  }
  if (re === null) return () => false;
  return (cp) => cp <= MAX_RUNE && re.test(String.fromCodePoint(cp));
}
/** Whether `cp` is an ASCII word character, Go's \b and \w notion. */
export const isWordRune = (cp) => cp === 0x5f || (cp >= 0x30 && cp <= 0x39) ||
  (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
// Go's parse errors and escape sequences, shared by the parser: every failure is an Error whose message is
// "error parsing regexp: <desc>: `<expr>`", the desc an ErrorCode of regexp/syntax and the expr the slice of
// the pattern Go's parser puts there (parse.go's &Error{...} sites, followed one by one).
export const DESC = {
  charRange: 'invalid character class range',
  escape: 'invalid escape sequence',
  named: 'invalid named capture',
  perl: 'invalid or unsupported Perl syntax',
  repeatOp: 'invalid nested repetition operator',
  repeatSize: 'invalid repeat count',
  utf8: 'invalid UTF-8',
  bracket: 'missing closing ]',
  paren: 'missing closing )',
  repeatArg: 'missing argument to repetition operator',
  trailing: 'trailing backslash at end of expression',
  unexpected: 'unexpected )',
  nesting: 'expression nests too deeply',
  large: 'expression too large',
};
/** Go's parse error of `desc` over the offending slice `expr`. */
export function parseError(desc, expr) {
  return new Error(`error parsing regexp: ${desc}: \`${expr}\``);
}
export const isDigit = (ch) => ch >= '0' && ch <= '9';
export const isAlnum = (ch) => isDigit(ch) || (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z');
// The code point at p.i and its width, refusing a lone surrogate as Go refuses invalid UTF-8: the error's
// expr is the rest of the pattern from there (nextRune).
export function runeAt(p, at) {
  const cp = p.s.codePointAt(at);
  if (cp >= 0xd800 && cp <= 0xdfff) throw parseError(DESC.utf8, p.s.slice(at));
  return { cp, width: cp > 0xffff ? 2 : 1 };
}
export function checkUtf8(p, text, offset) {
  for (let i = 0; i < text.length; i++) {
    const cp = text.codePointAt(i);
    if (cp >= 0xd800 && cp <= 0xdfff) throw parseError(DESC.utf8, p.s.slice(offset + i));
    if (cp > 0xffff) i += 1;
  }
}
// The \p or \P at p.i as {pred, sign}: a one-letter name or a braced one, either negatable with a leading ^.
export function unicodeEscape(p) {
  const start = p.i;
  let sign = p.s[start + 1] === 'P' ? -1 : 1;
  p.i += 2;
  let name;
  let seq;
  if (p.s[p.i] !== '{') {
    if (p.i >= p.s.length) throw parseError(DESC.charRange, '\\p');
    const { width } = runeAt(p, p.i);
    name = p.s.slice(p.i, p.i + width);
    p.i += width;
    seq = p.s.slice(start, p.i);
  } else {
    const end = p.s.indexOf('}', start);
    if (end < 0) {
      checkUtf8(p, p.s.slice(start), start);
      throw parseError(DESC.charRange, p.s.slice(start));
    }
    name = p.s.slice(start + 3, end);
    seq = p.s.slice(start, end + 1);
    checkUtf8(p, name, start + 3);
    p.i = end + 1;
  }
  if (name.startsWith('^')) {
    sign = -sign;
    name = name.slice(1);
  }
  const pred = unicodeClass(name);
  if (pred === null) throw parseError(DESC.charRange, seq);
  return { pred, sign };
}
// One escape sequence at p.i (Go's parseEscape) as a code point: octal, hex, the C escapes, and any escaped
// ASCII non-alphanumeric as itself. A lone nonzero octal digit is a backreference and refused.
export function parseEscape(p) {
  const start = p.i;
  p.i += 1;
  if (p.i >= p.s.length) throw parseError(DESC.trailing, '');
  const { cp, width } = runeAt(p, p.i);
  p.i += width;
  const ch = String.fromCodePoint(cp);
  if (cp < 0x80 && !isAlnum(ch)) return cp;
  if (ch >= '0' && ch <= '7') return octalEscape(p, start, ch);
  if (ch === 'x') return hexEscape(p, start);
  const cEscapes = { a: 0x7, f: 0xc, n: 0xa, r: 0xd, t: 0x9, v: 0xb };
  if (cEscapes[ch] !== undefined) return cEscapes[ch];
  throw parseError(DESC.escape, p.s.slice(start, p.i));
}
function octalEscape(p, start, first) {
  if (first !== '0' && !(p.s[p.i] >= '0' && p.s[p.i] <= '7')) {
    throw parseError(DESC.escape, p.s.slice(start, p.i));
  }
  let value = first.charCodeAt(0) - 0x30;
  for (let n = 1; n < 3 && p.s[p.i] >= '0' && p.s[p.i] <= '7'; n++) {
    value = value * 8 + p.s.charCodeAt(p.i) - 0x30;
    p.i += 1;
  }
  return value;
}
function hexEscape(p, start) {
  if (p.i >= p.s.length) throw parseError(DESC.escape, p.s.slice(start, p.i));
  if (p.s[p.i] === '{') return bracedHex(p, start);
  let value = 0;
  for (let n = 0; n < 2; n++) {
    const digit = p.i < p.s.length ? unhex(p.s[p.i]) : -1;
    if (p.i < p.s.length) {
      runeAt(p, p.i);
      p.i += 1;
    }
    if (digit < 0) throw parseError(DESC.escape, p.s.slice(start, p.i));
    value = value * 16 + digit;
  }
  return value;
}
function bracedHex(p, start) {
  p.i += 1;
  let value = 0;
  let digits = 0;
  for (;;) {
    if (p.i >= p.s.length) throw parseError(DESC.escape, p.s.slice(start, p.i));
    const ch = p.s[p.i];
    runeAt(p, p.i);
    p.i += 1;
    if (ch === '}') break;
    const digit = unhex(ch);
    if (digit < 0) throw parseError(DESC.escape, p.s.slice(start, p.i));
    value = value * 16 + digit;
    if (value > 0x10ffff) throw parseError(DESC.escape, p.s.slice(start, p.i));
    digits += 1;
  }
  if (digits === 0) throw parseError(DESC.escape, p.s.slice(start, p.i));
  return value;
}
const unhex = (ch) => ('0' <= ch && ch <= '9' ? ch.charCodeAt(0) - 0x30
  : 'a' <= ch && ch <= 'f' ? ch.charCodeAt(0) - 0x57
    : 'A' <= ch && ch <= 'F' ? ch.charCodeAt(0) - 0x37 : -1);
