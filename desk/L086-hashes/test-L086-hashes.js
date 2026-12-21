// L086-hashes: crypto.md5/sha1/sha256. Expected outcomes are OPA v1.23.0's (Go crypto).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { digest } from '../src/builtins/hashes.js';

const valueOf = (expr, input) => {
  const out = rego(input === undefined
    ? { query: `x := ${expr}` }
    : { query: `x := ${expr}`, input: JSON.stringify(input) });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected, input) => assert.equal(valueOf(expr, input), expected, expr);
const fails = (expr, input, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, input: JSON.stringify(input), strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    },
  );
};

test('known vectors: empty, abc, lorem ipsum', () => {
  is('crypto.md5("")', '"d41d8cd98f00b204e9800998ecf8427e"');
  is('crypto.sha1("")', '"da39a3ee5e6b4b0d3255bfef95601890afd80709"');
  is('crypto.sha256("")', '"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"');
  is('crypto.md5("abc")', '"900150983cd24fb0d6963f7d28e17f72"');
  is('crypto.sha1("abc")', '"a9993e364706816aba3e25717850c26c9cd0d89d"');
  is('crypto.sha256("abc")', '"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"');
  is('crypto.md5("lorem ipsum")', '"80a751fde577028640c419000e33eba6"');
  is('crypto.sha256("中文")', '"72726d8818f693066ceb69afa364218b692e62ea92b385782363780f47529c21"');
});

test('block boundaries: 55/56/64/119/120-byte inputs', () => {
  const hex = (alg, bytes) => [...digest(alg, bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Reference values from Go crypto for 'a' repeated; lengths straddle the padding edge.
  const refs = {
    55: ['ef1772b6dff9a122358552954ad0df65', 'c1c8bbdc22796e28c0e15163d20899b65621d65a',
      '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318'],
    56: ['3b0c8ac703f828b04c6c197006d17218', 'c2db330f6083854c99d4b5bfb6e8f29f201be699',
      'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a'],
    64: ['014842d480b571495a4a0363793f7367', '0098ba824b5c16427bd7a1122a5a442a25ec644d',
      'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb'],
    119: ['8a7bd0732ed6a28ce75f6dabc90e1613', 'ee971065aaa017e0632a8ca6c77bb3bf8b1dfc56',
      '31eba51c313a5c08226adf18d4a359cfdfd8d2e816b13f4af952f7ea6584dcfb'],
    120: ['5f61c0ccad4cac44c75ff505e1f1e537', 'f34c1488385346a55709ba056ddd08280dd4c6d6',
      '2f3d335432c70b580af0e8e1b3674a7c020d683aa5f73aaaedfdc55af904c21c'],
  };
  for (const [len, expected] of Object.entries(refs)) {
    const bytes = new Array(Number(len)).fill(97);
    assert.equal(hex('md5', bytes), expected[0], `md5 ${len}`);
    assert.equal(hex('sha1', bytes), expected[1], `sha1 ${len}`);
    assert.equal(hex('sha256', bytes), expected[2], `sha256 ${len}`);
    assert.equal(digest('sha256', bytes).length, 32);
  }
  assert.equal(digest('md5', []).length, 16);
  assert.equal(digest('sha1', new Uint8Array([97, 98, 99])).length, 20);
});

test('a non-string operand is an eval_type_error', () => {
  fails('crypto.md5(input)', 1, 'eval_type_error',
    'crypto.md5: operand 1 must be string but got number');
  fails('crypto.sha1(input)', null, 'eval_type_error',
    'crypto.sha1: operand 1 must be string but got null');
  fails('crypto.sha256(input)', ['a'], 'eval_type_error',
    'crypto.sha256: operand 1 must be string but got array');
});
