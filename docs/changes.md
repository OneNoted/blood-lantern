# Refresh and compare snapshots

## Build a new collection incrementally

```sh
mise run run -- collect before.lnc examples/yard --ext md --pack-files 1
mise run run -- collect after.lnc examples/yard --reuse before.lnc --dry-run
mise run run -- collect after.lnc examples/yard --reuse before.lnc
mise run run -- verify --collection after.lnc
```

The first snapshot has the two Markdown files in separate packs. The second uses the current selection and default packing targets. Its report includes `added=1 replaced=0 dropped=0 reused=2 encoded=209`. The new input is the 209-byte Saturday log. The writer can combine the existing segments into one pack even though the previous layout differed.

`collect NEW ROOT --reuse PREVIOUS` reads the live tree and the previous collection in sorted label order. An identical label and identical raw source bytes let the writer reuse the stored file segment. A same-size edit or a change in line endings counts as a replacement. Timestamps play no role. A rename counts as a removal and an addition. The previous collection and its hard links are excluded if they appear in the scanned tree.

The new selection is authoritative. A file absent from the tree or excluded by this run's extensions is dropped from **the new file**. Pass the intended `--ext` list again. Use `--dry-run` to check counts and size first. A dry run performs all the source reads and encoding. Both builds require a fresh destination and leave the previous collection intact.

The writer checks prior pack framing, path order, segment checksums and source totals, including packs beyond the last current file. It trusts the existing posting data inside unchanged segments. For a full comparison against stored text, run `verify --collection` before reuse or on the new snapshot. The writer reads all current files and writes the entire final container. `encoded` counts raw source bytes submitted to the indexer, excluding reused bytes and container overhead.

## Compare source bytes

```sh
mise run run -- changes before.lnc after.lnc
mise run run -- changes before.lnc after.lnc --project logs --json
mise run run -- scan alternate.lnt examples/yard
mise run run -- update alternate.lnt --stdin logs/saturday.txt < examples/platform.txt
mise run run -- changes after.lnc alternate.lnt --json
```

`changes BEFORE AFTER` recognizes either an ordinary index or a collection by its header. The two sides can use different formats, pack sizes and source order. The command reads the snapshots themselves. Stored paths never serve as input file names. Keep the snapshots stable while reading them.

Labels sort by UTF-8 bytes. The JSON totals are `added`, `removed`, `modified` and `unchanged`. Each returned entry has a kind and a path. `before` and `after` carry source byte, searchable line and token counts. A missing side has the value `null`. For a modification, `offset` is the first differing raw byte, starting at zero. `line` and `column` count physical lines and bytes from one. The difference can be inside a multibyte character or exactly at the end of the shorter file.

## Compare the matching lines

```sh
mise run run -- changes before.lnc after.lnc --query 'door OR lamp'
mise run run -- changes after.lnc alternate.lnt --query 'lamp' --project logs --json
```

With `--query` the command evaluates the [search expression](search.md) on each side. The same words can enter or leave a result after a heading changes or a line moves outside a physical line filter. Each prefix follows the usual 128-word limit separately on each side and within the project selection, if given.

For each label, identical matching lines at the same physical position pair first. Remaining copies of the same text pair in occurrence order. The comparison uses the full line text, excluding line endings. Case, punctuation and indentation matter. A modified matching line usually yields a removal and an addition. There is no pairing between files.

`retained` counts all paired lines. `moved` is the subset paired at different physical line numbers. Subtracting these gives the stationary count. The old result size is `removed + retained` and the new size is `added + retained`. Changes list removals before additions within each label. Each uses the coordinates of its own snapshot. The snippet spans at most 144 UTF-8 bytes near the earliest positive occurrence, with a zero-width anchor at byte zero for filters alone. Byte fields follow [the search result conventions](results.md#inspect-the-surrounding-text).

Both modes accept `--project NAME` for an exact top-level selection and `--limit N` for 1–100 displayed changes, default 20. The limit leaves all totals intact. An empty comparison exits successfully. Invalid options, query errors and unreadable snapshots exit with code 2.
