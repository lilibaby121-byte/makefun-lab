// L081-semver: semver.is_valid, semver.compare. Its row is in DESIGN.md
// "Leaves".
//
// OPA (v1/topdown/semver.go over internal/semver) parses strictly to SemVer
// 2.0.0, with one leniency: a single leading "v" is trimmed. Major, minor
// and patch are numeric identifiers without leading zeroes, each fitting a
// signed 64-bit integer; a pre-release is dot-separated [0-9A-Za-z-]
// identifiers, its numeric ones likewise without leading zeroes; build
// metadata is the same identifier shape (leading zeroes allowed) and is
// ignored in comparison. semver.is_valid answers false for a non-string
// rather than erroring; semver.compare type-checks both operands, then
// parses operand 1 before operand 2, an invalid one being the builtin
// error below. Comparison follows spec item 11: core fields numerically, a
// version without a pre-release above one with, pre-release identifiers
// left to right (numeric below alphanumeric, numeric numerically with
// Go's strconv.Atoi clamping an overflowing identifier to the largest
// int, alphanumeric in ASCII order), a longer identifier set above a
// shorter prefix of it.

import { builtinError, operandOf } from '../core/operands.js';
import { num } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { quote } from '../core/text.js';
import { isString } from '../core/value.js';

const META = /^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/;
const DIGITS = /^[0-9]+$/;
const MAX_INT64 = 9223372036854775807n;

// A major/minor/patch identifier as a BigInt, or null: empty, signed, a
// leading zero, a non-digit or past int64 all refuse, as parseNumeric and
// strconv.ParseInt(s, 10, 64) do together.
function parseNumeric(s) {
  if (!DIGITS.test(s) || (s.length > 1 && s[0] === '0')) return null;
  const value = BigInt(s);
  return value > MAX_INT64 ? null : value;
}

// Every numeric pre-release identifier free of leading zeroes.
function validPreRelease(pre) {
  return pre.split('.').every((id) => !(id.length > 1 && id[0] === '0' && DIGITS.test(id)));
}

// The parsed version {core: [major, minor, patch], pre: [identifier, ...]},
// or null when `text` is not a valid SemVer. Metadata is validated and
// dropped: nothing downstream reads it.
function parseSemVer(text) {
  let rest = text.startsWith('v') ? text.slice(1) : text;
  const plus = rest.indexOf('+');
  if (plus !== -1) {
    if (!META.test(rest.slice(plus + 1))) return null;
    rest = rest.slice(0, plus);
  }
  let pre = [];
  const dash = rest.indexOf('-');
  if (dash !== -1) {
    const preText = rest.slice(dash + 1);
    if (!META.test(preText) || !validPreRelease(preText)) return null;
    pre = preText.split('.');
    rest = rest.slice(0, dash);
  }
  const parts = rest.split('.');
  if (parts.length !== 3) return null;
  const core = parts.map(parseNumeric);
  return core.includes(null) ? null : { core, pre };
}

const sign = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// One pre-release identifier against another: numeric below alphanumeric,
// numeric by value (Atoi's clamp at the largest int), else ASCII order.
function compareIdentifier(a, b) {
  const aNumeric = DIGITS.test(a);
  const bNumeric = DIGITS.test(b);
  if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
  if (!aNumeric) return sign(a, b);
  const clamp = (s) => (BigInt(s) > MAX_INT64 ? MAX_INT64 : BigInt(s));
  return sign(clamp(a), clamp(b));
}

function compareVersions(a, b) {
  for (let i = 0; i < 3; i += 1) {
    const order = sign(a.core[i], b.core[i]);
    if (order !== 0) return order;
  }
  if (a.pre.length === 0 || b.pre.length === 0) return sign(b.pre.length, a.pre.length);
  const shared = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < shared; i += 1) {
    const order = compareIdentifier(a.pre[i], b.pre[i]);
    if (order !== 0) return order;
  }
  return sign(a.pre.length, b.pre.length);
}

function isValid([x]) {
  return isString(x) && parseSemVer(x) !== null;
}

function compare([x, y]) {
  const a = operandOf('semver.compare', 1, x, 'string');
  const b = operandOf('semver.compare', 2, y, 'string');
  const versionA = parseSemVer(a);
  if (versionA === null) {
    throw builtinError('semver.compare', `operand 1: string ${quote(a)} is not a valid SemVer`);
  }
  const versionB = parseSemVer(b);
  if (versionB === null) {
    throw builtinError('semver.compare', `operand 2: string ${quote(b)} is not a valid SemVer`);
  }
  return num(compareVersions(versionA, versionB));
}

defineBuiltin('semver.is_valid', { fn: isValid });
defineBuiltin('semver.compare', { fn: compare });
