# Changelog

## 0.14.0

Lantern builds with [Blood](https://blood-lang.org) itself, and it runs in a [web page](https://onenoted.github.io/blood-lantern/) as well as in a terminal.

New:

- The page searches the sources of 24 projects or a folder of your own while you type, without uploading anything, and can save the texts and the search as one HTML file.
- One engine for the program, the page and the exported files, as a WebAssembly file with 60 lines of JavaScript for your own pages.
- `search` and all other commands read files and folders directly, with the current folder as the default. Folders are searched as `.gitignore` says.
- Every text file is indexed, not only those with 17 known extensions.
- A mistake in a query is shown in its place.
- `sig*` may match any number of words and may begin with a single letter. Queries have no limit on the number of conditions.
- The names in today's Blood code: `priv`, `extern`, `layer`, `bundle` and attributes, raw strings, and the names in `${...}`.
- `export` works from any folder.
- Programs for Linux and macOS.

Changed:

- There is one kind of snapshot. `--collection` is gone, and `-i` or `--index` reads both older kinds.
- `build` does what `build`, `scan`, `collect` and `subset` did, `update` what `update`, `sync` and `collect --reuse` did, and `sources` and `verify` what `stats` and `packs` did.
- Words end at the punctuation of every script, so `lamp` also finds `“lamp”` and `lamp—door`. Snapshots of 0.13.0 open as before, but build them again if their texts have such characters.
- Front matter, lists and comments in Markdown no longer hide or invent headings.
- `facets` exits with 1 when nothing matches, as `search` does.
- `why` and `links` take `PATH:LINE` as one word.
- `--skip N` takes the place of `--page` and its cursors.
- JSON: an entry of `proof` has `name`, `count`, `lines`, `rarity`, `boost` and `points`, spans are objects with `start` and `end`, and context is in `before` and `after`.
- An exported page is 280 KB before the texts, because it carries the engine, and holds the texts without an index. Pages of large folders are smaller than before.
- `links` takes `assert` for a keyword and `effect` for a name.

Gone:

- The second search engine, which was written in JavaScript.
- The Python scripts that drove the old interpreter. Property tests and a comparison with SQLite check what they checked.

## Earlier versions

- 0.13.0: follow names and inspect lines in an exported page, and filter many groups
- 0.12.0: explain why a line matches, and continue a long list of results
- 0.11.0: rebuild only what changed, and compare two collections
- 0.10.0: filter and group by project, and select parts of a collection
- 0.9.0: exported pages for collections
- 0.8.0: collections of several indexes with common scores
- 0.7.0: export a page that searches offline
- 0.6.0: groups, lines around a match, and all matches marked
- 0.5.0: words by their beginning, and words near each other
- 0.4.0: names in Blood code, and sections and versions in Markdown
- 0.3.0: scan folders and update an index
- 0.2.0: save an index and ask many queries
- 0.1.0: search words and phrases, ranked
