# Updating a collection

These commands edit one index in place. For a multi-pack snapshot use [incremental collection builds and comparisons](changes.md).

## Scan a directory

```sh
mise run run -- scan yard.lnt examples/yard --dry-run
mise run run -- scan yard.lnt examples/yard
mise run run -- sources yard.lnt --json
mise run run -- search --index yard.lnt 'door OR "brass key"'
mise run run -- show yard.lnt logs/saturday.txt > saturday.txt
```

The three [yard files](../examples/yard/handbook.md) have labels relative to the selected root. The full labels sort in byte order. You can move the root and scan it again with identical results. `sources` lists each label, original and encoded byte counts, searchable lines and tokens. Use `--json` for exact names, including embedded whitespace.

`show` writes the stored source as supplied, including original line endings and any final newline. It does not interpret the label as a path. Redirect the output to capture a copy. Text with terminal control bytes requires redirection.

The default extensions are `blood,md,markdown,mdx,txt,rst,adoc,toml,log,c,h,rs,go,py,js,ts,sh`. Use `--ext md,txt` to replace the entire list. Extension checks ignore ASCII case. The scanner skips names beginning with a dot, symbolic links, special files and directories named `build`, `dist`, `target` or `node_modules`. A regular file selected by extension must be readable UTF-8 without NUL. The root must be a directory. Scans are bounded at 24 levels below it, 16384 directory entries including skipped names and 512 selected files.

## Refresh a tree

```sh
mise run run -- sync yard.lnt examples/yard
mise run run -- sync yard.lnt examples/yard --ext md --prune --dry-run
mise run run -- sync yard.lnt examples/yard --ext md --prune
mise run run -- sync yard.lnt examples/yard
mise run run -- verify yard.lnt
```

An ordinary sync refreshes the selected files while retaining absent labels. It reads their current bytes for comparison, so a change of the same size is visible even if the timestamp is preserved. It also ignores the live archive's device and inode when they occur within the tree.

**Pruning drops every label outside the scan.** Narrowing the extension set to `md` in this example drops the Saturday log from the index. The final sync includes it again. With an empty root, `--prune` removes all entries. A dry run performs the selection, parsing and staging without changing disk contents. Repeat your chosen extension filter on each invocation.

## Edit particular labels

```sh
mise run run -- build cards.lnt examples/platform.txt
mise run run -- update cards.lnt examples/yard/handbook.md
mise run run -- update cards.lnt --stdin bulletin < examples/yard/logs/saturday.txt
mise run run -- update cards.lnt --dry-run --drop examples/platform.txt
mise run run -- update cards.lnt --drop examples/platform.txt
mise run run -- sources cards.lnt
```

`update` uses each file argument verbatim as both its input path and label. Replacing a label retains its position. New labels append in argument order. Use `--stdin LABEL` once to read from a pipe or redirect a file under a different label. This also lets you replace a relative tree entry from outside the root. End options with `--` before a filename beginning with two dashes.

A request with repeated labels or a missing removal target fails. Removal only changes the index. The command never writes to the original files. The archive may contain zero entries after an update.

## What changes on disk

Every update checks the original directory, checksums and posting structure. It compares replacement text to the original bytes and builds new segments only for new or changed inputs. Other segments are copied verbatim. `encoded` reports the original byte count of the reindexed sources. `reused` includes both unchanged inputs and retained entries. An exact no-op leaves the file and modification time intact.

A changed collection produces a complete replacement archive. Immediately before publishing, Lantern takes a nonblocking exclusive lock on the index, rechecks its bytes against the original snapshot, then writes a temporary file and renames it into place. A busy lock or a changed snapshot aborts the update. Retry against the newer index. Simultaneous editors that ignore these advisory locks can still race. The file write requests a sync before rename. There is no separate directory sync or guarantee against power loss.

For periodic full consistency checks, `verify` rebuilds all segments from the embedded source. The [format reference](archive.md#binary-layout) explains how encoded positions relate to that text.
