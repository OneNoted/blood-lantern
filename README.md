# Lantern

Lantern is a local full-text search engine written in Blood. Search a source tree, trace an identifier through a module or find a change in a set of release notes. Save an index for repeated queries or export an interactive reader that runs offline in a browser.

## Build

Install [mise](https://mise.jdx.dev/) and review [mise.toml](mise.toml). Mise builds the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter once.

```sh
mise trust
mise install
mise run test
mise run run -- --help
```

## Open a searchable book

```sh
mise run run -- scan book.lnt examples/yard
mise run run -- export book.lnt book.html --title 'Bracken Yard' --query 'lamp OR "signal box"'
```

Open `book.html` locally. Pick a match to jump to the line, inspect its score and browse the original file. Press `/` to search again or `?` to see examples. The [offline reader](docs/browser.md) includes the complete source text and paths, plus a JavaScript query engine. The file works without a server.

## Search a larger tree

```sh
mise run run -- collect books.lnc examples/yard --pack-files 1
mise run run -- packs books.lnc
mise run run -- search --collection books.lnc --explain 'lamp OR "signal box"'
mise run run -- export --collection books.lnc books.html --title 'Railway library' --group project --query lamp
```

A [collection](docs/collections.md) combines multiple indexes in one file. Each source stays in a single pack. Search uses the same ranking across the whole tree and opens one pack at a time. Omit `--pack-files 1` for normal use. Open `books.html` to search across the collection. The initial query groups matching lines by top-level project. Run `mise run bench` for a disposable 2,000-file check or `mise run bench-reader` to exercise the exported book with Node.js.

## Choose projects to include

```sh
mise run run -- facets --collection books.lnc project 'lamp OR door'
mise run run -- search --collection books.lnc 'project:releases lamp'
mise run run -- subset books.lnc manuals.lnc --project . --project releases --ext md
mise run run -- sources --collection manuals.lnc --json
```

A [project](docs/collections.md#choose-projects) is the first directory of a stored path. The root handbook belongs to `.`. The smaller book keeps the handbook and release notes and leaves the Saturday log behind.

## Refresh a collection and compare results

```sh
mise run run -- collect refreshed.lnc examples/yard --reuse manuals.lnc
mise run run -- changes manuals.lnc refreshed.lnc
mise run run -- changes manuals.lnc refreshed.lnc --query 'lamp OR door' --json
```

The new snapshot reuses the Markdown segments and adds the Saturday log. Compare [what changed](docs/changes.md) by source bytes or by the matching lines that entered and left the result set.

## Search the platform manual

```sh
mise run run -- search --explain '"signal box" OR lamp' examples/platform.txt
mise run run -- search --limit 1 --json 'key ext:txt' examples/platform.txt
mise run run -- count 'lamp NOT night' examples/platform.txt
mise run run -- plan '(key OR lamp) path:platform'
```

The first search ranks the line containing both clues highest and shows which words contributed points. Use `--limit` to choose 1–100 results, default 10. The [search reference](docs/search.md) explains Boolean operators, filters, integer BM25 weights and JSON offsets.

## Inspect an omitted match

```sh
mise run run -- why 'lamp NOT night' examples/platform.txt 4
mise run run -- search --page first --limit 1 lamp examples/platform.txt
```

Line four contains both `lamp` and `night`. The [line trace](docs/results.md#explain-a-specific-line) shows the effect of `NOT` and why neither term earns points here. For a longer list, [resume a ranked search](docs/results.md#page-through-the-ranking) with the returned cursor.

## Find nearby words

```sh
mise run run -- suggest --json si examples/platform.txt
mise run run -- search 'sig* AND ke*' examples/platform.txt
mise run run -- search --explain '"signal box" BEFORE/4 lamp' examples/platform.txt
```

`BEFORE/4` allows up to four words between the phrase and the lamp. Use `NEAR/4` to accept either order. [Word completion and distance](docs/search.md#word-completion-and-distance) explains how repeated words and overlapping phrases count.

## Save a snapshot

```sh
mise run run -- build platform.lnt examples/platform.txt
mise run run -- verify platform.lnt
mise run run -- search --index platform.lnt 'lamp NOT night'
mise run run -- session --index platform.lnt
```

The [archive](docs/archive.md) includes complete source text and paths. Search it without access to the original files. In the session, enter one query per line. Type `:quit` to leave a text terminal. Use `session --json` for a JSON Lines stream over a pipe.

## Search a directory

```sh
mise run run -- scan yard.lnt examples/yard
mise run run -- search --index yard.lnt 'door OR "brass key"'
mise run run -- sources yard.lnt
mise run run -- sync yard.lnt examples/yard --dry-run
```

The [update guide](docs/updates.md) covers changed sources, indexing an editor buffer over stdin and optional pruning. Tree scans use sorted, root-relative paths. Only new or changed files are reindexed.

## Explore results

```sh
mise run run -- facets --index yard.lnt scope 'lamp OR box'
mise run run -- search --index yard.lnt --context 1 --spans 'section:fixed lamp'
```

Use [facets, context and spans](docs/results.md) to compare file and section counts, include surrounding physical lines and show every visible match. JSON output carries original byte offsets for editor integration.

## Navigate code and release notes

```sh
mise run run -- outline src/index.blood
mise run run -- links src/index.blood 46
mise run run -- search --explain 'def:tokenize access:public' src/index.blood
mise run run -- search --json 'ref:tokenize kind:fn' src/segment.blood
mise run run -- search --index yard.lnt 'version:2.4.0 section:fixed door'
```

The [symbol list](docs/structure.md#follow-the-names-on-a-line) shows the definition and reference counts for every name on the signature of `tokenize`. In the offline reader, select a symbol to follow those links. The [source guide](docs/structure.md) covers exact Blood identifiers, enclosing declarations, Markdown titles, fenced examples and nested release sections. These fields work with existing snapshots.

## Find a phrase

```sh
mise run run -- concord 'signal box' examples/platform.txt
mise run run -- terms 'Signal_box 14'
mise run run -- stats examples/platform.txt
```

Both `signal box` and `signal-box` match. The [platform instructions](examples/platform.txt) contain two hits, at 3:32 and 5:10. Output uses one-based line numbers and byte columns. `terms` reports zero-based, half-open byte ranges in the original text.

The tokenizer splits on ASCII punctuation and whitespace, including underscores. It retains non-ASCII bytes as part of a word and uses Unicode lowercase. A phrase cannot cross a line break. Overlapping matches count separately. Results follow file argument order, then source position. The first 200 occurrences go to standard output. The exit code is 0 for matches, 1 for no match or 2 for invalid input or an I/O failure.

Direct search builds the index in memory. Give up to 512 regular files, each at most 4 MiB and together at most 8 MiB. The index accepts 65536 lines with terms, 65535 bytes per line and 262144 tokens. Queries take up to 1024 bytes and 32 distinct clauses. NUL bytes, malformed UTF-8, repeated paths and symbolic links as file arguments are rejected.

## Verification

Run `mise run test` for the native tests. Run `mise run oracle` with Python 3, SQLite FTS5 and a POSIX terminal to compare matches, scores, byte columns and archive bytes with independent calculations. Optional [browser checks](docs/browser.md#recheck-an-export) use Node.js and Chromium when available.

Read the [0.13.0 release notes](docs/releases/v0.13.0.md) or browse [all releases](docs/releases.md).
