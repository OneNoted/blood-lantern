# Lantern

Lantern is a local full-text search engine written in Blood. Search a source tree, trace an identifier through a module or find a change in a set of release notes. Save an index for repeated queries or export an interactive reader that runs offline in a browser.

## Build

Install [Blood](https://blood-lang.org) and build the program.

```sh
blood pkg update
mkdir -p build
blood build -o build/lantern
build/lantern --help
```

## Open a searchable book

```sh
build/lantern build book.lnt examples/yard
build/lantern export book.html --index book.lnt --title 'Bracken Yard' --query 'lamp OR "signal box"'
```

Open `book.html` locally. Pick a match to jump to the line, inspect its score and browse the original file. Press `/` to search again or `?` to see examples. The [offline reader](docs/browser.md) includes the complete source text and paths, plus a JavaScript query engine. The file works without a server.

## Search a larger tree

```sh
build/lantern build books.lnc examples/yard
build/lantern sources --index books.lnc
build/lantern search --index books.lnc --explain 'lamp OR "signal box"'
build/lantern export books.html --index books.lnc --title 'Railway library' --group project --query lamp
```

A [collection](docs/collections.md) combines multiple indexes in one file. Each source stays in a single pack. Search uses the same ranking across the whole tree and opens one pack at a time. Omit `--pack-files 1` for normal use. Open `books.html` to search across the collection. The initial query groups matching lines by top-level project.

## Choose projects to include

```sh
build/lantern facets --index books.lnc project 'lamp OR door'
build/lantern search --index books.lnc 'project:releases lamp'
build/lantern build manuals.lnc --index books.lnc --project . --project releases --ext md
build/lantern sources --index manuals.lnc --json
```

A [project](docs/collections.md#choose-projects) is the first directory of a stored path. The root handbook belongs to `.`. The smaller book keeps the handbook and release notes and leaves the Saturday log behind.

## Refresh a collection and compare results

```sh
cp manuals.lnc refreshed.lnc
build/lantern update refreshed.lnc examples/yard --prune
build/lantern changes manuals.lnc refreshed.lnc
build/lantern changes manuals.lnc refreshed.lnc --query 'lamp OR door' --json
```

The new snapshot reuses the Markdown segments and adds the Saturday log. Compare [what changed](docs/changes.md) by source bytes or by the matching lines that entered and left the result set.

## Search the platform manual

```sh
build/lantern search --explain '"signal box" OR lamp' examples/platform.txt
build/lantern search --limit 1 --json 'key ext:txt' examples/platform.txt
build/lantern count 'lamp NOT night' examples/platform.txt
build/lantern plan '(key OR lamp) path:platform'
```

The first search ranks the line containing both clues highest and shows which words contributed points. Use `--limit` to choose 1–100 results, default 10. The [search reference](docs/search.md) explains Boolean operators, filters, integer BM25 weights and JSON offsets.

## Inspect an omitted match

```sh
build/lantern why 'lamp NOT night' examples/platform.txt:4
build/lantern search --limit 1 lamp examples/platform.txt
```

Line four contains both `lamp` and `night`. The [line trace](docs/results.md#explain-a-specific-line) shows the effect of `NOT` and why neither term earns points here. For a longer list, [resume a ranked search](docs/results.md#page-through-the-ranking) with the returned cursor.

## Find nearby words

```sh
build/lantern suggest --json si examples/platform.txt
build/lantern search 'sig* AND ke*' examples/platform.txt
build/lantern search --explain '"signal box" BEFORE/4 lamp' examples/platform.txt
```

`BEFORE/4` allows up to four words between the phrase and the lamp. Use `NEAR/4` to accept either order. [Word completion and distance](docs/search.md#word-completion-and-distance) explains how repeated words and overlapping phrases count.

## Save a snapshot

```sh
build/lantern build platform.lnt examples/platform.txt
build/lantern verify platform.lnt
build/lantern search --index platform.lnt 'lamp NOT night'
build/lantern session --index platform.lnt
```

The [archive](docs/archive.md) includes complete source text and paths. Search it without access to the original files. In the session, enter one query per line. Type `:quit` to leave a text terminal. Use `session --json` for a JSON Lines stream over a pipe.

## Search a directory

```sh
build/lantern build yard.lnt examples/yard
build/lantern search --index yard.lnt 'door OR "brass key"'
build/lantern sources --index yard.lnt
build/lantern update yard.lnt examples/yard --dry-run
```

The [update guide](docs/updates.md) covers changed sources, indexing an editor buffer over stdin and optional pruning. Tree scans use sorted, root-relative paths. Only new or changed files are reindexed.

## Explore results

```sh
build/lantern facets --index yard.lnt scope 'lamp OR box'
build/lantern search --index yard.lnt --context 1 'section:fixed lamp'
```

Use [facets, context and spans](docs/results.md) to compare file and section counts, include surrounding physical lines and show every visible match. JSON output carries original byte offsets for editor integration.

## Navigate code and release notes

```sh
build/lantern outline lantern/index/index.blood
build/lantern links lantern/index/index.blood:28
build/lantern search --explain 'def:split_words access:public' lantern/index/words.blood
build/lantern search --json 'ref:split_words kind:fn' lantern/index/index.blood
build/lantern search --index yard.lnt 'version:2.4.0 section:fixed door'
```

The [symbol list](docs/structure.md#follow-the-names-on-a-line) shows the definition and reference counts for every name on the signature of `tokenize`. In the offline reader, select a symbol to follow those links. The [source guide](docs/structure.md) covers exact Blood identifiers, enclosing declarations, Markdown titles, fenced examples and nested release sections. These fields work with existing snapshots.

## Find a phrase

```sh
build/lantern concord 'signal box' examples/platform.txt
build/lantern terms 'Signal_box 14'
build/lantern sources examples/platform.txt
```

Both `signal box` and `signal-box` match. The [platform instructions](examples/platform.txt) contain two hits, at 3:32 and 5:10. Output uses one-based line numbers and byte columns. `terms` reports zero-based, half-open byte ranges in the original text.

The tokenizer splits on ASCII punctuation and whitespace, including underscores. It retains non-ASCII bytes as part of a word and uses Unicode lowercase. A phrase cannot cross a line break. Overlapping matches count separately. Results follow file argument order, then source position. The first 200 occurrences go to standard output. The exit code is 0 for matches, 1 for no match or 2 for invalid input or an I/O failure.

Direct search builds the index in memory. Give up to 512 regular files, each at most 4 MiB and together at most 8 MiB. The index accepts 65536 lines with terms, 65535 bytes per line and 262144 tokens. Queries take up to 1024 bytes and 32 distinct clauses. NUL bytes, malformed UTF-8, repeated paths and symbolic links as file arguments are rejected.

## Verification

Run `mise run test` for the native tests. Run `mise run oracle` with Python 3 to compare 400 random queries with SQLite FTS5 and `mise run page-test` to use exported pages in headless Chromium.

Read the [0.13.0 release notes](docs/releases/v0.13.0.md) or browse [all releases](docs/releases.md).
