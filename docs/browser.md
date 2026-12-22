# Take a search collection offline

## Make a reader

```sh
mise run run -- scan yard.lnt examples/yard
mise run run -- export yard.lnt yard.html --title 'Bracken Yard' --query 'lamp OR "signal box"'
```

Double-click `yard.html` or open it in a current desktop or mobile browser with JavaScript enabled. The page contains the index, complete sources, styles and query engine. Once you have the HTML you can move it to another machine. It works from a local file and needs no server, runtime installation or connection.

**Anyone with the HTML has every source and stored path in the archive.** Check the selected tree before sharing. For a single index, `sources` lists each stored label. The initial query only selects the first set of visible matches. It does not remove anything from the file. A generated reader stays on its original snapshot after an update.

Run the exporter from this repository's root. It reads the local [reader scripts and styles](../web/layout.html), verifies the saved postings against the embedded text, and creates a new `.html` file. Use a fresh destination for each export. A title can be 1–120 bytes without control characters. An optional single-line query must parse and execute on this index. Without it the reader starts at the first file.

## Open a multi-pack collection

```sh
mise run run -- collect archive.lnc examples/yard --pack-files 1
mise run run -- export --collection archive.lnc library.html --title 'Bracken Yard' --query 'section:fixed'
```

Open `library.html`, press `/` and try `lamp OR "signal box"`. Results span the three packs. Change **File** to **Project**, **Folder** or **Version** to group across the collection. For a smaller book, [select specific projects](collections.md#choose-projects) before export. Open the outline to follow a declaration or heading into the appropriate file. All keyboard controls work across pack boundaries.

The Blood exporter reads and verifies one pack at a time. It streams the complete page into a new destination. A failed export removes its incomplete output during normal error handling. An interrupted process can leave a partial file. Use a fresh path for a retry.

The browser keeps a searchable representation of the **whole** book in memory. The multi-pack reader stores word and symbol positions in typed arrays. Memory also depends on the number of unique words, row objects, matches and query clauses. Try a smaller tree on a memory-constrained device. The exporter caps a multi-pack page at 256 MiB and 8,388,608 symbol sites, in addition to the [collection limits](collections.md).

## Walk through the results

1. Select the second match. The line about both platform lamps has two highlighted words. Open **Score** to see how occurrence counts, line frequency, rarity and boost contributed.
2. Change **File** to **Kind** and select **prose**. Markdown paragraphs remain visible. Fenced examples, headings and the plain log fall outside this group.
3. Search `section:Fixed version:2.4.0 lamp`. This line belongs to the release notes. The outline shows the release and its children. The source view keeps the original heading markers and blank lines.
4. Type `lamp NEAR/3 blue` to find matching windows in either order. To try the error display, leave an opening quote unclosed. Correct the text and press Enter again. A failed search leaves the previous matches available.
5. Clear the query to return to the file list. Type `sat` in **Filter files** and press Enter to read the log.

Queries use the [same grammar and weights](search.md) as the command line. The exporter embeds Blood's positional index and structural analysis. A local JavaScript evaluator reads those postings, applies Boolean expressions, computes the integer scores and clips highlights to valid UTF-8 boundaries. The browser and interpreter each supply their own Unicode lowercase tables. Very recent Unicode characters can differ between runtime versions.

## Filter a large set of groups

```sh
mise run run -- export --collection archive.lnc projects.html --group project --query 'lamp OR door'
```

Start the selector on any [facet](results.md) with `--group FIELD`. Both export formats accept `path`, `project`, `dir`, `ext`, `kind`, `scope`, `access` or `version`. The default is `path`. The preset changes how matching lines are grouped. The HTML still contains the whole snapshot.

For more than 32 groups, a field below the selectors filters names across the full list. Type part of a name to show results from all matching groups. Choose one group to narrow further. The menu displays at most 512 names at a time. An exact spelling comes first even if the group originally appeared beyond the display limit. Press Enter in the filter to open the first remaining result. Escape restores all groups. A fresh query or a new grouping dimension resets the filter.

## Inspect a line or follow a name

```sh
mise run run -- build code.lnt src/index.blood src/segment.blood src/clauses.blood
mise run run -- export code.lnt code.html --title 'Search internals' --query 'def:tokenize'
```

Open `code.html`. The selected line defines `tokenize`. The symbol menu shows that name first and the buttons count one definition and two references. Choose **References** to find both calls. Choose **Definitions** on either matching call to return to its declaration. The [symbol rules](structure.md#follow-the-names-on-a-line) are lexical. The buttons count individual sites across the book, while the result list counts matching lines. An unavailable search is disabled.

With any active query, select a number in the source gutter. The panel shows [the query decisions](results.md#explain-a-specific-line) for that line, including branches that failed. A matched line shows its score. Excluded and unindexed lines have distinct labels. Use the up and down arrows while a line number has focus to step through adjacent lines. The decisions describe the submitted query, independently of any group used to narrow the list.

## Movement

| Control | Action |
| --- | --- |
| `/` | Focus the search box |
| Enter in the search box | Run the query |
| Escape in the search box | Clear the query |
| `j` and `k` | Next and previous match outside a text field |
| `g` | Focus the line number box, then type a number and press Enter |
| `?` | Open the syntax guide and try examples drawn from the actual vocabulary |
| **Wrap** | Toggle soft wrapping without changing source lines |
| **Files** and **Outline** | Filter paths or qualified names, then select an entry |
| **Results** on a phone | Return to the ranked list |

The list displays 20 hits at a time. Use the arrows beneath it to page through every result. Sort by score or source order, or [filter groups by name](browser.md#filter-a-large-set-of-groups). The source pane loads 96 physical lines at a time, and the file and outline lists expand in batches of 80.

## Inside the file

For a single index, the document's `snapshot` element contains base64 data. The decoded payload begins with `4c 4e 42 01`, then two length-prefixed UTF-8 strings for the title and initial query, then the length and exact bytes of the [archive](archive.md#binary-layout). The remaining metadata uses the same unsigned varints and strings.

- Scopes store the file number, first line, last-line delta, parent reference, combined level and public flag, declaration kind and name. Release titles also store their version. References start at one with zero for no owner.
- Searchable rows store their enclosing reference shifted left once, plus one for fenced examples.
- A sorted symbol directory gives each name and its sites. Each site records a row delta with a declaration bit, start byte and width.

Each sequence starts with an item count. The final four bytes hold an Adler-32 in little-endian order over all preceding bytes. The browser checks that value, the archive directory and individual source checksums. The exporter caps annotations at 16 MiB and 262144 symbol sites. Base64 and the reader code add to the final size. The complete HTML is read into memory.

In a multi-pack page, each `script.pack` data element holds a separate base64 payload of this form. A final `library` data element starts with `4c 4e 57 01` and repeats the title and initial query. Six unsigned varints give the pack count, file count, source bytes, searchable lines, tokens and symbol sites. A list of each payload's four-byte checksum follows in pack order. The manifest ends with its own little-endian Adler-32. The reader validates sizes, nested checksums, order and totals before showing the book.

## Recheck an export

`mise run oracle` checks exported archive bytes and refuses to overwrite an existing target. With Node.js 18 or later on the path it also compares browser plans, errors, byte spans, metadata and scores to the Blood engine. An optional Chromium test runs under a non-root account in a disposable profile with background networking disabled. It navigates both export formats at desktop and phone widths after deleting their archives and source files. A separate fixture exercises group filtering over 531 projects.

Run `mise run bench-reader` with Node.js to collect and export 2,000 disposable timetables, open the result and check queries spanning 200,000 lines. The task measures export time, reader load and query times and Node's peak process memory. With Chromium installed and a non-root account it also opens the actual page, jumps to the final station and checks the first page of a search that matches every line.
