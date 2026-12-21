// L072-uri: uri.parse, uri.is_valid. Expected outcomes are OPA v1.23.0's
// (v1/topdown/uri.go over Go's net/url Parse): non-empty fields only,
// raw_path beside path, is_valid false for a non-string and for "".

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const valueOf = (expr) => {
  const out = rego({ query: `x := ${expr}` });
  const m = /^\[\{"bindings":\{"x":(.*)\},"expressions":/.exec(out);
  return m === null ? undefined : m[1];
};
const is = (expr, expected) => assert.equal(valueOf(expr), expected, expr);
const fails = (expr, code, message) => {
  assert.throws(
    () => rego({ query: `x := ${expr}`, strict: true }),
    (err) => {
      assert.equal(err.code, code, expr);
      assert.equal(err.message, message, expr);
      return true;
    },
  );
};
const parseFails = (url, inner) => fails(
  `uri.parse(${JSON.stringify(url)})`,
  'eval_builtin_error',
  `uri.parse: parse ${JSON.stringify(url.split('#')[0])}: ${inner}`,
);

test('fields: scheme lowercased, userinfo dropped, query verbatim', () => {
  is(
    'uri.parse("HTTP://User:Pass@EXAMPLE.com:080/p%20a?q=%zz#frag%20x")',
    '{"fragment":"frag x","hostname":"EXAMPLE.com","path":"/p a","port":"080",'
    + '"raw_path":"/p a","raw_query":"q=%zz","scheme":"http"}',
  );
  is('uri.parse("mailto:user@example.com?subject=hi")', '{"raw_query":"subject=hi","scheme":"mailto"}');
  is('uri.parse("a+b-c.d://h/")', '{"hostname":"h","path":"/","raw_path":"/","scheme":"a+b-c.d"}');
  is('uri.parse("http://%c3%a9.example/")', '{"hostname":"é.example","path":"/","raw_path":"/","scheme":"http"}');
});

test('relative, opaque, authority and force-query shapes', () => {
  is('uri.parse("../a:b")', '{"path":"../a:b","raw_path":"../a:b"}');
  is('uri.parse("a:b")', '{"scheme":"a"}');
  is('uri.parse("///path")', '{"path":"///path","raw_path":"///path"}');
  is('uri.parse("//host/path")', '{"hostname":"host","path":"/path","raw_path":"/path"}');
  is('uri.parse("scheme:///path")', '{"path":"/path","raw_path":"/path","scheme":"scheme"}');
  is('uri.parse("*")', '{"path":"*","raw_path":"*"}');
  is('uri.parse("http://h/p?")', '{"hostname":"h","path":"/p","raw_path":"/p","scheme":"http"}');
  is('uri.parse("http://h/p??")', '{"hostname":"h","path":"/p","raw_path":"/p","raw_query":"?","scheme":"http"}');
  is('uri.parse("?")', '{}');
  is('uri.parse("#frag")', '{"fragment":"frag"}');
});

test('raw_path keeps a non-default escaping, else the path stands', () => {
  is('uri.parse("https://h/%41")', '{"hostname":"h","path":"/A","raw_path":"/%41","scheme":"https"}');
  is('uri.parse("https://h/a%2fb")', '{"hostname":"h","path":"/a/b","raw_path":"/a%2fb","scheme":"https"}');
  is('uri.parse("https://h/a%20b")', '{"hostname":"h","path":"/a b","raw_path":"/a b","scheme":"https"}');
});

test('bracketed hosts: zone, port, IPv4 and garbage refused', () => {
  is(
    'uri.parse("http://[fe80::1%25en0]:80/")',
    '{"hostname":"fe80::1%en0","path":"/","port":"80","raw_path":"/","scheme":"http"}',
  );
  parseFails('http://[1.2.3.4]/', 'invalid IP-literal');
  parseFails('http://[invalid]/', 'invalid host: ParseAddr("invalid"): unable to parse IP');
  parseFails('http://[::1]x/', 'invalid port "x" after host');
  parseFails('http://[::1/', "missing ']' in host");
  parseFails('http://[fe80::1%25%2f]/', 'invalid URL escape "%2f"');
  parseFails('http://[1:2:3:4:5:6:7:8:9]/', 'invalid host: ParseAddr("1:2:3:4:5:6:7:8:9"): trailing garbage after address (at "9")');
});

test('malformed inputs carry Go messages verbatim', () => {
  parseFails(':foo', 'missing protocol scheme');
  parseFails('1a:b', 'first path segment in URL cannot contain colon');
  fails(
    'uri.parse("http://h/\\u0001")',
    'eval_builtin_error',
    'uri.parse: parse "http://h/\\x01": net/url: invalid control character in URL',
  );
  parseFails('http://exa mple.com/', 'invalid character " " in host name');
  parseFails('http://%zz@h/', 'invalid URL escape "%zz"');
  parseFails('http://h:80:90/', 'invalid port ":80:90" after host');
  parseFails('http://h/%zz', 'invalid URL escape "%zz"');
  // A fragment failure quotes the whole URL; an earlier failure drops it.
  fails(
    'uri.parse("http://h/p#%zz")',
    'eval_builtin_error',
    'uri.parse: parse "http://h/p#%zz": invalid URL escape "%zz"',
  );
  fails(
    'uri.parse("http://exa%6dple.com/#frag")',
    'eval_builtin_error',
    'uri.parse: parse "http://exa%6dple.com/": invalid URL escape "%6d"',
  );
  // postgres keeps the last colon as its port separator.
  is(
    'uri.parse("postgres://h1:5432,h2:5433/db")',
    '{"hostname":"h1:5432,h2","path":"/db","port":"5433","raw_path":"/db","scheme":"postgres"}',
  );
});

test('is_valid: non-string and empty are false, never an error', () => {
  // A literal non-string is refused by the type checker, so feed it as input.
  for (const input of ['42', 'null', '["http://h/"]', '""']) {
    const out = rego({ query: 'x := uri.is_valid(input)', input });
    assert.match(out, /"x":false/, input);
  }
  is('uri.is_valid("?")', 'true');
  is('uri.is_valid("//h/p")', 'true');
  is('uri.is_valid("http://h/%zz")', 'false');
  for (const [input, type] of [['42', 'number'], ['null', 'null']]) {
    assert.throws(
      () => rego({ query: 'x := uri.parse(input)', strict: true, input }),
      (err) => err.code === 'eval_type_error'
        && err.message === `uri.parse: operand 1 must be string but got ${type}`,
      input,
    );
  }
});
