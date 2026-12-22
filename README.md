# Lantern

Lantern is an offline full-text search engine written in Blood. Its positional index records original byte spans alongside normalized words. Start with a concordance to find every occurrence of a phrase in local UTF-8 files.

## Build

Install [mise](https://mise.jdx.dev/) and review [mise.toml](mise.toml). Mise builds the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter once.

```sh
mise trust
mise install
mise run test
mise run run -- --help
```

## Find a phrase

```sh
mise run run -- concord 'signal box' examples/platform.txt
mise run run -- terms 'Signal_box 14'
mise run run -- stats examples/platform.txt
```

Both `signal box` and `signal-box` match. The [platform instructions](examples/platform.txt) contain two hits, at 3:32 and 5:10. Output uses one-based line numbers and byte columns. `terms` reports zero-based, half-open byte ranges in the original text.

The tokenizer splits on ASCII punctuation and whitespace, including underscores. It retains non-ASCII bytes as part of a word and uses Unicode lowercase. A phrase cannot cross a line break. Overlapping matches count separately. Results follow file argument order, then source position. The first 200 occurrences go to standard output. The exit code is 0 for matches, 1 for no match or 2 for invalid input or an I/O failure.

Each command builds the index in memory. Give up to 512 regular files, each at most 4 MiB and together at most 8 MiB. The index accepts 65536 lines with terms, 65535 bytes per line and 262144 tokens. Queries take up to 32 terms in 1024 bytes. NUL bytes, malformed UTF-8, repeated paths and symbolic links as file arguments are rejected.
