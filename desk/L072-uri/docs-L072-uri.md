# L072-uri: `uri.parse`, `uri.is_valid`

Implements the two URI builtins matching OPA v1.23.0 (`v1/topdown/uri.go`)
over Go's `net/url.Parse`, ported over the operand's UTF-8 bytes (a lone
surrogate as U+FFFD). A bracketed host goes through `netip.ParseAddr`, as
Go's does.

## Semantics

- `uri.parse(s)` answers an object holding only the non-empty fields among
  `scheme` (lowercased), `hostname`, `port`, `path` (unescaped), `raw_path`,
  `raw_query` (verbatim, never validated) and `fragment` (unescaped).
  `raw_path` stands whenever `path` does: the original escaping when it
  differs from the default escaping of `path`, else the path itself, so
  `/a%2fb` keeps its `raw_path` while `/a%20b` and `/a%21b` answer
  `raw_path` equal to `path`. Userinfo, an opaque part (`mailto:…`) and a
  trailing force-query `?` have no field, but still parse and still error.
- Relative references parse as Go parses them: `///path` has no authority,
  `//host/path` has one without a scheme, `*` is a path, and a colon in
  the first segment of a relative path is refused.
- A bracketed host must be an IP literal: IPv4 inside brackets is
  `invalid IP-literal`, anything unparseable is
  `invalid host: ParseAddr("…"): …` with netip's message, and a `%25` zone
  is unescaped under the zone rules. Several colons in a host start the
  port at the first of them, so `h:80:90` is an invalid port; `postgres`
  and `postgresql` schemes keep the last colon, for their host lists.
- A failure is `eval_builtin_error` carrying Go's `url.Error` verbatim:
  `uri.parse: parse "<url>": <inner>`, quoted as `strconv.Quote` quotes.
  The quoted URL drops the fragment unless the fragment itself failed.
  Inner messages include `invalid URL escape "%6d"`,
  `net/url: invalid userinfo`, `invalid port ":٣٤" after host`,
  `invalid character " " in host name`, `missing ']' in host`,
  `missing protocol scheme`,
  `first path segment in URL cannot contain colon` and
  `net/url: invalid control character in URL` (the fragment is exempt from
  the control check, as in Go).
- `uri.is_valid(x)` is `false` for a non-string and for `""` — an empty
  relative reference OPA rejects for policy use — and otherwise whether
  `url.Parse` succeeds. It never errors on the operand.
- A non-string `uri.parse` operand is `eval_type_error`:
  `uri.parse: operand 1 must be string but got <type>`.

## Notes

- The host may only escape non-ASCII bytes (plus `%25`), so
  `http://exa%6dple.com/` fails while `http://%c3%a9.example/` answers
  hostname `é.example`. Decoded bytes that form no well-formed UTF-8 read
  back as U+FFFD per byte.
- Go's `urlstrictcolons` GODEBUG is taken at its strict default; a process
  that set it to `0` would accept multi-colon hosts this leaf refuses.
