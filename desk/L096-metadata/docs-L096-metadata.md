# L096-metadata: `rego.metadata.rule`, `rego.metadata.chain`

Implements the two metadata builtins matching OPA v1.23.0. OPA's compiler rewrites these
calls in a rule to the rule's annotation value (`ast/compile.go`
`rewriteRegoMetadataCalls` over `AnnotationSet.Chain` and `Annotations.toTerm`); the
builtin itself only ever runs in a query. This leaf stands in front of Call evaluation the
same way: a call owned by a rule (found by node identity in the modules' rule trees, an
else branch counting as its own rule) answers from L095's `program.annotations`; any other
call falls through to the builtin.

## Semantics

- `rego.metadata.chain()` answers an array of `{path, annotations}` entries, `path` the
  target path without the leading `data`: first the rule-scope entries claimed by the
  calling rule, closest METADATA block first (or one bare `{path}` entry when the rule has
  none), then the `document` entry for the rule's path, then the `package` entry, then the
  `subpackages` entries from the closest package path out to the root. A block is claimed
  by the first rule of its path below it in its module.
- `rego.metadata.rule()` answers the primary rule-scope annotation, or `{}` when there is
  none. OPA picks it with `slices.MinFunc` over annotation locations
  (`getPrimaryRuleAnnotations`), so of several stacked blocks the earliest declared,
  farthest from the rule, is the answer. Document, package and subpackages annotations
  never appear here.
- An annotation value omits empty fields (`title`, `description`, `organizations`,
  `related_resources`, `authors`, `schemas`, `custom`, `labels`, and `entrypoint` when
  false); `scope` is always present. The `compile` annotation and the location never
  appear. An author with no email and a related resource with no description omit the
  field. A schema entry is `{path, schema}` or `{path, definition}`, paths as arrays of
  strings. `custom`, `labels` and a schema `definition` convert as OPA's
  `InterfaceToValue`: numbers are numbers, maps are objects.
- In a query both are `eval_builtin_error`:
  `rego.metadata.chain: the rego.metadata.chain function must only be called within the
  scope of a rule` (likewise `rule`), so the call is undefined unless strict builtin
  errors are on. There are no operands, hence no operand type errors; the output-argument
  form `rego.metadata.chain(x)` binds as usual.

## Notes

- L095 attaches a block by statement row and takes a module with no rules to start its
  package on row 1, so a package annotation above the package of such a module (the
  package-spanning-modules case) is refused as unattached. That refusal is none of OPA's,
  so this leaf repairs the attachment in an `onStageError` review when every error of the
  annotations stage is that one and the block is the module's first comments. A dangling
  block after the package of a rule-less module is indistinguishable in the AST L095 hands
  over and would be repaired the same way; the proper fix belongs to L095.
- Rule-scope claiming is recomputed from `program.annotations.all` rather than read off
  `rule.annotations`, whose claim bookkeeping lets a later rule of the same path claim a
  block an earlier rule already claimed.
- A related resource's `ref` is the text as written; OPA stores it as a `url.URL` and
  answers its `String()`, which can normalize some spellings.
