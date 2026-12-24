# Multi-pack collections

A collection holds a sorted set of [ordinary indexes](archive.md) in one file. Use it for a read-only snapshot of a tree that exceeds the capacity of one index. Use [collect with a previous snapshot](changes.md) to reuse unchanged segments. A single index also supports interactive sessions and [in-place updates](updates.md).

## Collect a directory

```sh
build/lantern build archive.lnc examples/yard --dry-run
build/lantern build archive.lnc examples/yard
build/lantern sources --index archive.lnc --json
build/lantern verify archive.lnc
```

If you want only manuals and release notes, use `--ext md,markdown`. The [tree selection rules](updates.md) apply. The collection walker accepts up to 65,536 directory entries and 8,192 selected files. Relative paths sort bytewise across the entire tree. A dry run performs the same reads and encoding and reports the total stored size.

The writer closes a pack **before** adding a file that would take it past 128 files, 1 MiB of source text, 16,384 indexed lines or 65,536 tokens. Use `--pack-files 1..512` to change the file target. The remaining targets apply independently. A large file can occupy a pack of its own. It must still satisfy the [single-index limits](../README.md#find-a-phrase), including 4 MiB per file, 65,536 indexed lines and 262,144 tokens.

A collection holds at most 256 packs, 128 MiB of source, 2,097,152 indexed lines and 8,388,608 tokens. Stored packs and the header may occupy at most 256 MiB less an 8 KiB directory reserve. Lowering the file target may exhaust the pack count sooner. The empty tree produces a valid empty collection.

**Every source byte travels with the collection.** Check the selection before sharing it. Use a new output file. The writer streams complete packs and removes a partial file after an ordinary input error. A forced interruption can leave an incomplete file. Finish writing before reading and keep snapshots immutable during searches.

## Search across packs

```sh
build/lantern search --index archive.lnc --json --context 1 --explain 'lamp OR "signal box"'
build/lantern count --index archive.lnc 'version:2.4.0 section:fixed'
```

Search and count accept the full [query language](search.md). A source file always stays intact, so phrases, declaration scopes, heading ancestry and surrounding context stay inside one pack. Each prefix expands to at most 128 distinct words across the whole collection. A repeated spelling counts once.

Count reads each pack once. A ranked search first counts matches and document frequencies for every scoring clause. Even a pack with zero final hits contributes to global word rarity and average line length. The second pass visits packs with hits, scores each using those same totals and merges the best lines. Ties follow sorted path and then physical line number. Keeping the best N per pack is sufficient since a lower-ranked line already has N better or earlier lines in its own pack.

The CLI holds one pack, query state, bounded prefix sets, a directory and the current winners. Query time includes decoding the stored text and posting lists. A broad search can read most data twice. The output and exit statuses follow ordinary search. `--collection` excludes `--index` and loose file arguments.

## Choose projects

```sh
build/lantern facets --index archive.lnc --json project 'lamp OR box'
build/lantern search --index archive.lnc 'project:logs door'
build/lantern sources --index archive.lnc
build/lantern show archive.lnc logs/saturday.txt > saturday.txt
```

The project name is the first component before a slash. A label with no slash belongs to `.`. Absolute labels belong to `/`. The rule uses the stored path literally. For example, `east/docs/README.md` belongs to `east` and its folder is `east/docs`. Matching is exact and case sensitive. Quote a name containing spaces or an operator. For groups organized by release, declaration or folder, see the [facet reference](results.md). Counts include all matching packs.

`sources` lists each label and its source bytes, searchable lines, tokens and encoded segment length. A single index accepts the same `--project` filter. An empty selection gives an empty list. Listings are buffered up to 16 MiB so errors can be reported before printing partial records. `show` writes the original bytes of one exact label. It stops once the sorted pack order resolves the lookup. Neither command follows a stored path on disk.

```sh
build/lantern build notes.lnc --index archive.lnc --project releases --project . --ext md --dry-run
build/lantern build notes.lnc --index archive.lnc --project releases --project . --ext md
build/lantern sources --index notes.lnc --json
build/lantern export notes.html --index notes.lnc --title 'Handbook and releases'
```

`subset INPUT OUTPUT` creates a new collection using the stored file segments. Supply at least one selector. Repeat `--project` up to 128 times to include several top-level directories. `--ext` accepts a single comma-separated list. Combining these selectors keeps only the requested file types inside the selected projects. The command fails if the result is empty or any named project contributes no file. It checks every input pack and validates selected postings, then applies the ordinary packing targets to the remaining sources. You may adjust `--pack-files` for the new layout.

**A subset retains complete files.** It does not redact individual lines, remove comments or rewrite labels. Check `sources` on the smaller collection and review its contents before sharing. A search filter or export preset alone leaves all the original sources in the output.

## Export a reader

```sh
build/lantern export library.html --index archive.lnc --title 'Bracken Yard' --query 'lamp'
```

The [reader guide](browser.md#open-a-multi-pack-collection) covers offline use and browser memory. Export checks the full collection one pack at a time. The finished page contains a complete copy of every source.

## Inspect the container

`packs` reads only the header and directory. Its JSON list gives a byte `offset` and `length` for each index along with counts of files, source bytes, searchable lines and tokens. Extract exactly that byte range to obtain an independent `.lnt` archive. `verify --collection` also opens each pack, checks the ordering of its paths and rebuilds postings from the stored source.

The file begins with the eight bytes `4c 4e 43 01 0d 0a 1a 0a`, immediately followed by consecutive version 1 archives. The final four bytes give the little-endian length of the entire directory, including that length itself. The directory uses the archive's canonical unsigned variable-length integers for the pack count and each pack's stored length, file count, source size, indexed line count and token count. Each tuple ends with a copy of the nested archive directory's four-byte checksum. An Adler-32 over the directory records and count precedes the final length. All checksums are little-endian. Checksums detect accidental corruption. Keep a trusted copy for validation of provenance.
