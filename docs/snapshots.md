# Snapshots

`lantern search` can read a folder anew every time. For a large one, or to keep a state of the files, save the index:

```
$ lantern build yard.lnt examples/yard
wrote yard.lnt: 3 files, 167 words on 20 lines, 943 bytes, 1674 bytes with the index
$ lantern search -i yard.lnt 'brass key'
handbook.md:14:9  5334  Use the [brass] [key] to open the miniature box during a tour.
logs/saturday.txt:3:11  5334  09:31 The [brass] [key] turned freely after the door was reseated.
```

Every command that reads files takes `-i yard.lnt` instead. Paths in a snapshot begin below the folder.

**A snapshot holds the complete text of every file in it.** Give it away only if you would give away the files. `lantern show yard.lnt handbook.md` prints a file exactly as it was, and `lantern sources -i yard.lnt` lists what is there.

## What goes in

Text files that `.gitignore` does not exclude, except hidden ones. Symbolic links are skipped unless `--follow` is given. Files that are not UTF-8 text, or whose names are not, are left out. A count of the files that look like text (with a UTF-16 byte order mark, or with no zero byte) is printed on standard error; pictures and programs stay silent. Files that break a [limit](#limits) are named. `--ext md,txt` keeps only these extensions and `--project docs` only this top-level folder. `--dry-run` reports what would be written. `build` can also take parts of another snapshot:

```sh
lantern build manuals.lnt -i yard.lnt --ext md
```

## Keep it up to date

```sh
lantern update yard.lnt examples/yard
lantern update yard.lnt examples/yard --prune
lantern update yard.lnt --drop logs/saturday.txt
lantern update yard.lnt --stdin notes/today.txt < examples/platform.txt
```

`update` compares the files with the snapshot, indexes those that changed and copies the rest. Paths are stored without `.` parts, so an older snapshot's `./a/1.txt` becomes `a/1.txt`; if both forms are in the snapshot, the normalized one is kept and the other is dropped. Files that are gone stay in the snapshot until `--prune` or `--drop`; a file that is no longer UTF-8 text keeps its earlier text until then and is named on standard error. The new snapshot takes the place of the old one in one step, and a second `update` at the same time is refused.

`lantern verify yard.lnt` builds the index again from the texts and compares it.

## Compare two states

```
$ cp yard.lnt before.lnt
$ lantern update yard.lnt --stdin logs/sunday.txt < examples/platform.txt
1 added, 0 replaced, 0 dropped, 3 kept
$ lantern changes before.lnt yard.lnt
added  logs/sunday.txt
1 added, 0 removed, 0 modified, 3 unchanged
$ lantern changes before.lnt yard.lnt -q lamp
+ logs/sunday.txt:4:20  Check the platform [lamp] after the night train arrives.
+ logs/sunday.txt:5:42  Keep the signal-box door clear until the [lamp] flashes twice.
2 added, 0 removed, 4 kept, 0 of them on another line
```

With `-q`, `changes` shows the lines that a query finds in only one of the two. A line that only moved is not a change.

## Limits

| | At most |
| --- | --- |
| One file | 4 MiB, 65,536 lines with words, 262,144 words |
| One line | 65,535 bytes |
| One snapshot | 8,192 files, 128 MiB of text, 8,388,608 words |

A snapshot is read into memory as a whole. The [format](format.md) is the same on every machine.
