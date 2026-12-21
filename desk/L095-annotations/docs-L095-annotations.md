# L095-annotations: METADATA comment blocks

Implements the `annotations` compile stage (`parseAnnotations(program)`), matching OPA v1.23.0
(`ast/parser.go` metadataParser, `ast/annotations.go`).

## Semantics

- A block starts at a column-1 comment whose trimmed text starts with `METADATA` and runs over following
  column-1 comments on consecutive rows. The YAML is those comments' text past the `#`, one leading space cut.
- Fields: `scope`, `title`, `entrypoint`, `description`, `organizations`, `related_resources`, `authors`,
  `schemas`, `compile` (`unknowns`, `mask_rule`), `custom`, `labels`. Unknown keys are ignored. A field of
  the wrong shape is yaml.v3's `cannot unmarshal` error; author, related-resource, schema and compile
  entries are checked as OPA checks them (`invalid author definition ...`, `invalid document reference`,
  `invalid schema reference`, ...). An empty block is `expected METADATA block, found whitespace`.
- The block attaches to the first statement below it (package, import or rule). An empty scope defaults by
  that statement: `rule` (or `document` for an entrypoint rule), `package`, or the invalid `import`.
  A scope that does not fit (`annotation scope 'rule' must be applied to rule (have package)`), an unknown
  scope, and an entrypoint outside document/package scope are parse errors.
- A `package`, `document` or `subpackages` annotation redeclared for one path is a type error
  (`document annotation redeclared: module-0.rego:2`).

## Interface for L096-metadata

Each annotation is `{scope, title, entrypoint, description, organizations, authors: [{name, email}],
relatedResources: [{ref, description?}], schemas: [{path, schema?|definition?}],
compile: {unknowns, maskRule}|null, custom, labels, line, nodeKind, module, path}` where `path` is the
target path as an array of keys. They are kept on `module.annotations`, on `rule.annotations` (document
ones on every rule of their path; rule ones claimed by the first rule below them), and in
`program.annotations = {all, byPackage, byDocument, bySubpackages}`, the maps keyed by `JSON.stringify(path)`.
