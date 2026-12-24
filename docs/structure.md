# Reading source and release notes

## Trace a call through the index

```sh
build/lantern outline lantern/index/index.blood
build/lantern build code.lnt lantern/index/index.blood lantern/index/words.blood lantern/query/clause.blood
build/lantern search --index code.lnt --explain 'def:split_words access:public'
build/lantern search --index code.lnt --json 'ref:split_words kind:fn'
build/lantern search --index code.lnt 'scope:lantern.Index.add_words ref:split_words'
```

The first search lands on the function name in its declaration. The next one finds where the segment reader and query parser call it. The last narrows those calls to the segment reader. All three use exact, case-sensitive names, including underscores. A plain text search for `source_index` also finds `source index` in prose.

| Predicate | Selects |
| --- | --- |
| `def:Item` | A named declaration of `Item` |
| `ref:Item` | A code identifier spelled `Item` outside a declaration name |
| `symbol:Item` | Either of those |
| `scope:Item` | The declaration and its body, including nested declarations |
| `scope:lantern.tokenize` | Same, with an exact qualified name |
| `kind:fn` | Lines whose innermost declaration is a function |
| `access:public` | A declaration marked `pub` and its lines |
| `access:private` | An unmarked declaration and its lines, excluding namespaces |

The scanner works on `.blood` files. It recognizes a declaration starting a line with optional indentation and `pub`, followed by `namespace`, `fn`, `test`, `impl`, `struct`, `enum`, `const`, `type`, `trait`, `service` or `effect`. Names may contain dots. Test names are quoted titles. Search a title with `def:"turn on lamp"`. Constants, type aliases and namespace declarations occupy a single line. Namespaces qualify later names. Other bodies track braces, skipping effect lists after `needs` and `fails`. The narrowest enclosing declaration supplies a line's kind and access.

References include fields, local names and parameters. A dotted use such as `store.find` supplies two reference names. This is a lexical index. Multiple declarations may share a name and a reference does not identify a unique binding. The scanner recognizes ASCII identifiers and ignores quoted literals, triple-quoted strings, line comments and nested block comments. Their text remains available to ordinary queries. A single physical line can introduce one indexed declaration. A body can nest up to 32 levels.

## Follow the names on a line

```sh
build/lantern links lantern/index/index.blood:28
build/lantern links --index code.lnt --json lantern/index/index.blood:28
build/lantern build source.lnc lantern --ext blood
build/lantern links --index source.lnc index/index.blood:28
```

`links PATH LINE` reads the name sites on one physical line of Blood and looks up their first declarations and references in the supplied corpus. In the example above, the first report only sees one file. The second sees the two other files stored in `code.lnt`, and the final example scans the collection one pack at a time. The labels in the collection are relative to `src`.

The output lists up to 100 distinct names in first-occurrence order. JSON gives the full `distinct` count and an array called `symbols`. Each item reports `name`, the number of sites on the requested line in `local`, the first zero-based byte interval in `start` and `end`, plus `definitions` and `references`. Each of those has a site `count`, including repeated uses on one line. For a nonzero count it also gives `path`, one-based `line`, `start` and `end` of the first occurrence in source order. The counts include every same-spelled site across projects and scopes. A valid line with no lexical symbols returns an empty list. A missing label or line raises an error.

A [reader](browser.md#inspect-a-line-or-follow-a-name) can start another exact-name search from these same sites. Use a project or scope filter to narrow results if several modules share a name.

## Look up a change

```sh
build/lantern build manual.lnt examples/yard
build/lantern outline --json --index manual.lnt
build/lantern search --index manual.lnt 'heading:fixed'
build/lantern search --index manual.lnt --explain 'version:v2.4.0 section:fixed door'
build/lantern search --index manual.lnt 'kind:release'
```

The `Fixed` title belongs to `Bracken Yard 2.4.0`. The line about the signal box door inherits the version from the parent and matches the section name. To find the title alone use `heading:fixed`. Both `heading` and `section` use a lowercase substring. The latter includes descendants. A section ends just before the next heading at its level or above.

| Predicate | Selects |
| --- | --- |
| `kind:heading` | Every indexed Markdown title line |
| `kind:release` | Only titles introducing a release |
| `version:2.4.0` | Lines under that exact release, including its heading |
| `version:unreleased` | Changes under an Unreleased title |
| `kind:prose` | Body lines under a heading, excluding fenced examples |
| `kind:code` | Lines within a fenced code example, including a searchable fence line |

The first standalone semantic version or `Unreleased` in a heading starts a release. Versions accept an optional `v`, three nonnegative decimal components and optional prerelease and build identifiers. Numeric components and numeric prerelease identifiers disallow leading zeros. Version suffixes keep their case and participate in equality. A nested release overrides the outer version until its section closes. Labels come from titles, independent of file names.

Lantern reads `.md`, `.markdown` and `.mdx` as Markdown. It handles one to six leading hashes followed by whitespace and single-line titles underlined with `=` or `-`. Up to three spaces may precede the marker. It skips apparent headings in backtick and tilde fences and in blocks beginning with `<!--`. It does not interpret JSX, inline formatting or nested list and blockquote structure. An unclosed fence stops at the end of its file.

## Reading an outline

Each entry includes its path, kind, display name and inclusive original line range. JSON includes `name`, `qualified`, `from` and `to` under `scope`, together with `public` for Blood or `level` and `version` for Markdown. An empty version indicates a section outside any release. A hit can also carry `fenced: true`. Names are bounded at 512 bytes. If a qualified path would exceed 1024 bytes, it restarts at the local name. Ancestor queries still traverse the parent links.

Searchable lines always contain at least one word. Surrounding empty lines or closing braces can fall inside an outline range without producing separate hits. An archive stores the source needed to reconstruct all these fields. Existing [version 1 snapshots](archive.md) work as they are.
