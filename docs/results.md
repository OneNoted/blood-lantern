# Explore matching lines

## Count first, then narrow the query

```sh
mise run run -- scan tour.lnt examples/yard
mise run run -- facets --index tour.lnt path 'lamp OR box'
mise run run -- facets --index tour.lnt --limit 3 --json scope 'lamp OR box'
mise run run -- facets --index tour.lnt version 'lamp OR box'
mise run run -- search --index tour.lnt --spans --context 1 'section:fixed lamp'
```

The same words occur in the log, handbook and release notes. The first command after the scan counts every matching line by source. Grouping by scope separates the manual's signal box instructions from its platform display. The plain log has no section and contributes to `missing`. The version report isolates the release note. Use that result to choose a narrower query.

`facets FIELD QUERY` groups the entire match set. Every line contributes once. A missing value increments a separate count. The report's `total` includes those lines, and `distinct` counts all nonempty groups. A limit affects the number of groups printed. Group totals and example locations stay the same.

| Field | Grouping rule |
| --- | --- |
| `path` | Complete stored label |
| `project` | First directory of the stored label, or `.` for a root file |
| `dir` | Parent directory of that label, or `.` for a bare name |
| `ext` | Lowercased suffix after the last dot in the final component |
| `scope` | Qualified name of the innermost declaration or Markdown section |
| `access` | Blood declaration visibility |
| `version` | Nearest enclosing Markdown release |
| `kind` | Blood declaration kind, or Markdown `release`, `heading`, `prose` or `code` |

Markdown release titles go into the release group. The query `kind:heading` still selects both types of title. Prose means non-fenced body lines under a heading. Fenced code can also appear before the first heading. A bare text file has no structural fields.

Groups sort by decreasing matching line count, then decreasing number of distinct files, then ascending UTF-8 bytes of the key. Each group includes the first matching location in source order. The default limit is ten groups and the maximum is 100. As with `count`, a valid empty result exits successfully. JSON provides `field`, `total`, `missing`, `distinct` and an array named `values`. An entry has `value`, `lines`, `files`, `path` and `line`.

With `--collection` the CLI combines groups from every pack before applying the output limit. A frequent group can make the final list even if it ranks second in every individual pack. The accumulator holds at most 65,536 distinct nonempty keys. Narrow the query when a large set of scope names would exceed that limit.

## Explain a specific line

```sh
mise run run -- why 'lamp NOT night' examples/platform.txt 4
mise run run -- why 'NOT night' examples/platform.txt 2
mise run run -- why --json --index tour.lnt 'lamp OR "signal box"' handbook.md 7
mise run run -- collect shelf.lnc examples/yard --pack-files 1
mise run run -- why --collection shelf.lnc 'section:fixed lamp' releases/v2.4.0.md 11
```

Use `why QUERY PATH LINE` to diagnose a known location. A physical line starts at one. With `--index` or `--collection` supply the exact stored label. Without a snapshot the command treats the file as the entire corpus. Use the same input as your original search to compare scores directly. A collection trace surveys every pack for global term frequencies and then reopens the target pack, including when that pack has no results.

The first line of the report gives one of three outcomes.

| Status | Meaning |
| --- | --- |
| `matched` | The expression accepts the line. It may fall below the displayed result limit. |
| `excluded` | The line has searchable words and the Boolean expression rejected it. |
| `unindexed` | An empty or punctuation-only line falls outside the searchable rows, even for `*` and `NOT`. |

Each numbered step evaluates a leaf or combines earlier steps. A term can appear in the source yet have zero points if a sibling defeats its branch or a negation excludes it. In `(lamp AND missing) OR key` a line with only `lamp` and `key` earns points for `key`. A repeated positive clause contributes once.

JSON includes the full-corpus `total` of accepted lines, searchable `lines`, `tokens` and the normalized `plan`. The `source` object has the same fields as a [ranked hit with an explanation](search.md#scores). Skipped or excluded lines carry an empty proof and score zero. Each distinct entry in `clauses` gives the normalized `name`, one-based byte position `at` of its first argument in the query, raw `present` value and awarded `points`. Scoring terms include their line occurrence count `tf` and corpus line frequency `df`, plus the first matching byte interval when present.

Each JSON `steps` entry has an `op` and Boolean `value`. A leaf references `clause`. Operators reference earlier step positions as `left` and, when binary, `right`. All array indices start at zero. The last step decides membership. Unindexed lines have empty clause and step arrays. Every valid trace exits successfully. A missing label, nonexistent line, invalid query or unreadable input exits with status 2.

## Page through the ranking

```sh
mise run run -- search --limit 1 --page first lamp examples/platform.txt
mise run run -- search --limit 1 --page p1.2285505180.1202.2.775095335 lamp examples/platform.txt
mise run run -- search --collection shelf.lnc --page first --limit 2 --json 'lamp OR door'
```

Begin with `--page first`. Copy the value after `next=` into the next call's `--page` option. The second command above uses the cursor from the first with the included platform instructions. The last page says `next=end`. In JSON, `next` is a string or `null` on the final page. `skipped` counts earlier matches and `total` counts the entire result set. A query with zero matches still exits with status 1.

Each request reruns the query and retains up to `--limit` hits after the previous score and source position. Tied scores preserve source and line order. You can change the limit from 1 to 100 and switch output options between pages. Unpaged output stays the same.

Keep the query and ordered source labels and contents stable. A new pack layout with the same ordered sources is fine. Lantern checks the normalized plan, source lengths and checksums, then confirms that the anchor still has its recorded score. A rejected cursor exits with status 2. Start again after an edit. These checks detect mistakes and cannot establish snapshot identity with certainty. Treat the cursor as an opaque value for this release.

## Inspect the surrounding text

```sh
mise run run -- search --context 2 brass examples/platform.txt
mise run run -- search --spans --limit 1 'the OR "signal box" OR lam*' examples/platform.txt
mise run run -- search --context 1 --spans --explain --json 'def:tokenize OR ref:tokenize' src/index.blood src/segment.blood
```

`search` and `session` accept `--context N` for one to five physical lines on either side of every retained hit. A marker points to the selected line. Neighbors include empty or punctuation-only lines. They stop at file boundaries and never affect the score. Two adjacent hits can show the same lines as context.

A JSON hit's `origin` is the zero-based file byte position of the beginning of the line, before any indentation. Add `start`, `end` or `offset` to obtain an absolute file position. With context enabled, `context` is an ordered array of adjacent lines, excluding the selected hit. Each carries `line`, `origin`, `bytes` and `text`. A neighbor shows its first 144 bytes at most. Compare `bytes` to the UTF-8 length of `text` to detect a clipped tail. Line lengths exclude LF and any preceding CR.

`--spans` highlights all visible evidence in the same 144-byte excerpt used for a single match. Only successful positive branches contribute. A pair marks its whole window. Overlapping and touching marks merge, including repeated phrases. A filter-only hit carries an empty list. The primary `start` and `end` still describe the strongest match.

JSON `spans` are sorted `[start,end]` pairs. Each pair is a half-open **byte** interval relative to the original line and clipped to the excerpt. Subtract `offset` for indices into the UTF-8 bytes of `snippet`. The [ranking reference](search.md#scores) explains how the primary match and excerpt are chosen.
