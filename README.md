# Lantern

[![CI](https://github.com/OneNoted/blood-lantern/actions/workflows/ci.yml/badge.svg)](https://github.com/OneNoted/blood-lantern/actions/workflows/ci.yml)

Lantern is a full-text search engine for folders of source code, notes and manuals. It runs in your browser and as a command line program, and it uploads nothing.

[**Try it on your own folder**](https://onenoted.github.io/blood-lantern/) · [Guides](docs) · [Downloads](https://github.com/OneNoted/blood-lantern/releases/latest)

[![Lantern in the browser: a search field above a town at night in which every window is a file, the files that match are lit, and below are the matching lines and the file around the best one](docs/lantern.webp)](https://onenoted.github.io/blood-lantern/)

## What you can do with it

- **Search as you type.** [Open the page](https://onenoted.github.io/blood-lantern/) and search 24 projects, or press "Open your own folder". A query over a million words takes a few milliseconds.
- **Say what you mean.** Phrases, `gear*`, `lamp NEAR/4 door`, `OR`, `NOT`, and fields such as `ext:md` and `path:docs`. See [Queries](docs/search.md).
- **Find definitions and sections.** `def:split_words` is where Blood code declares it, `section:fixed door` looks under one Markdown heading. See [Code and Markdown](docs/code.md).
- **Ask why.** `lantern why QUERY notes.txt:4` tells you which part of a query kept a line out. See [Results and scores](docs/results.md).
- **Hand over a page that searches itself.** `lantern export yard.html yard` writes one HTML file with the texts and the engine, which works offline. [Here is one](https://onenoted.github.io/blood-lantern/reader/), and [this is how](docs/pages.md).
- **Keep an index.** `lantern build` saves it, `lantern update` indexes only what changed, and `lantern changes` compares two of them. See [Snapshots](docs/snapshots.md).

## Install

**In the browser:** open <https://onenoted.github.io/blood-lantern/>.

**As a program:** download it from the [latest release](https://github.com/OneNoted/blood-lantern/releases/latest) for Linux (`lantern-linux-x86_64.tar.gz`, `lantern-linux-arm64.tar.gz`) or macOS (`lantern-macos-arm64.tar.gz`), and unpack it. It is a single file.

**From source:** install [Blood](https://blood-lang.org), which needs Clang 16 or newer.

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/OneNoted/blood-lantern
cd blood-lantern
blood pkg update
mkdir -p build
blood build -o build/lantern
```

## A first session

The [example files](examples/yard) belong to a model railway.

```sh
export PATH="$PWD/build:$PATH"
```

Without a path, `lantern search` looks through the current folder and skips what `.gitignore` skips. The best match comes first, with its score:

```
$ lantern search 'lamp OR "signal box"' examples/yard -n 4
examples/yard/handbook.md:10:4  4128  ## [Signal box]
examples/yard/handbook.md:7:10  3058  The blue [lamp] marks the east loop. A yellow [lamp] marks the west loop.
examples/yard/handbook.md:12:5  3045  The [signal box] sits behind the footbridge.
examples/yard/logs/saturday.txt:2:11  2631  09:18 The [signal box] door stuck during a tour.
4 of 7 matching lines, --skip 4 shows more
```

What did release 2.4.0 say about the lamp?

```
$ lantern search 'version:2.4.0 lamp' examples/yard
examples/yard/releases/v2.4.0.md:11:10  2565  The blue [lamp] stays lit during a timetable reset.
```

Why does a query leave out line 4?

```
$ lantern why 'lamp NOT night' examples/platform.txt:4
examples/platform.txt:4  excluded, score 0
  Check the platform lamp after the night train arrives.
  #0  yes  text="lamp"  1 here, on 2 lines, +0
  #1  yes  text="night"  1 here, on 1 line, +0
  #2  no   NOT #1
  #3  no   #0 AND #2
```

A mistake is shown in its place:

```
$ lantern count 'lamp OR' examples
lantern: expected a word, phrase or group
  lamp OR
         ^
```

`lantern --help` lists all commands and ends with a short guide to queries.

## How it works

For each word, Lantern keeps a list of the lines it is on and where on the line. A phrase walks two lists side by side, and `AND`, `OR` and `NOT` are operations on sets of lines. The best lines come first by BM25, calculated in whole numbers.

| Folder | What is in it |
|---|---|
| [lantern](lantern) | The engine: `index` and `outline` read texts, `query` parses, `search` matches and ranks, `store` reads and writes snapshots |
| [cli](cli) | The program |
| [wasm](wasm) | The engine for the browser, four exported functions |
| [web](web), [reader](reader) | The page that `export` writes, and the Blood program that packs it |
| [site](site) | The web page, filled in by a Blood program that uses the engine |

If you came to read [Blood](https://blood-lang.org), start with [clause.blood](lantern/query/clause.blood) and [matches.blood](lantern/search/matches.blood). Each kind of condition is a variant of one enum and holds exactly the values it needs, and `why` runs the same steps as the search. A function that touches files, the clock or the network has to say so in its signature, and the compiler checks that. The engine has no such function, which is why the same code runs in a terminal, in a browser and in tests without files.

`mise run test` runs the tests, `mise run oracle` compares 400 random queries with SQLite FTS5 (needs Python), and `mise run page-test` uses exported pages in Chromium. After a change to the engine or to `web/`, `mise run reader` packs them for `export` again. `mise run site` builds the web page.

## Limits

- It finds words, not meanings: no stemming, no fuzzy matching, no regular expressions.
- It knows declarations only in Blood and headings only in Markdown. Everything else is searched as text.
- UTF-8 text only. A search holds up to 8,192 files of at most 4 MiB, 128 MiB together, and reads all of it into memory.
- Blood is pre-alpha, and Lantern is as young.

## More

- [The engine in your own page](docs/embedding.md), [the snapshot format](docs/format.md) and the [changelog](CHANGELOG.md)
- [Lode](https://github.com/OneNoted/blood-lode) reads the history of a Git repository, for when the line you look for is gone.
- [Quarry](https://github.com/OneNoted/blood-quarry) runs SQL on CSV files, for text that has columns.
- [All projects of this collection](https://github.com/OneNoted/blood-transfusions-boogaloo)
