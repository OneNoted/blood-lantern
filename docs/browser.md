# Take a search collection offline

## Make a reader

```sh
mise run run -- scan yard.lnt examples/yard
mise run run -- export yard.lnt yard.html --title 'Bracken Yard' --query 'lamp OR "signal box"'
```

Double-click `yard.html` or open it in a current desktop or mobile browser with JavaScript enabled. The page contains the index, complete sources, styles and query engine. Once you have the HTML you can move it to another machine. It works from a local file and needs no server, runtime installation or connection.

**Anyone with the HTML has every source and stored path in the archive.** Check `sources` before sharing a collection. The initial query only selects the first set of visible matches. It does not remove anything from the file. A generated reader stays on its original snapshot after an update.

Run the exporter from this repository's root. It reads the local [reader scripts and styles](../web/layout.html), verifies the saved postings against the embedded text, and creates a new `.html` file. Use a fresh destination for each export. A title can be 1–120 bytes without control characters. An optional single-line query must parse and execute on this index. Without it the reader starts at the first file.

## Walk through the results

1. Select the second match. The line about both platform lamps has two highlighted words. Open **Score** to see how occurrence counts, line frequency, rarity and boost contributed.
2. Change **File** to **Kind** and select **prose**. Markdown paragraphs remain visible. Fenced examples, headings and the plain log fall outside this group.
3. Search `section:Fixed version:2.4.0 lamp`. This line belongs to the release notes. The outline shows the release and its children. The source view keeps the original heading markers and blank lines.
4. Type `lamp NEAR/3 blue` to find matching windows in either order. To try the error display, leave an opening quote unclosed. Correct the text and press Enter again. A failed search leaves the previous matches available.
5. Clear the query to return to the file list. Type `sat` in **Filter files** and press Enter to read the log.

Queries use the [same grammar and weights](search.md) as the command line. The exporter embeds Blood's positional index and structural analysis. A local JavaScript evaluator reads those postings, applies Boolean expressions, computes the integer scores and clips highlights to valid UTF-8 boundaries. The browser and interpreter each supply their own Unicode lowercase tables. Very recent Unicode characters can differ between runtime versions.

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

The list displays 20 hits at a time. Use the arrows beneath it to page through every result. Sort by score or source order, or narrow to one of the first 512 groups in a [facet](results.md). Clear the group selector for all matches. A change to the query recomputes groups. The source pane loads 96 physical lines at a time, and the file and outline lists expand in batches of 80.

## Inside the file

The document's `snapshot` element contains base64 data. The decoded payload begins with `4c 4e 42 01`, then two length-prefixed UTF-8 strings for the title and initial query, then the length and exact bytes of the [archive](archive.md#binary-layout). The remaining metadata uses the same unsigned varints and strings.

- Scopes store the file number, first line, last-line delta, parent reference, combined level and public flag, declaration kind and name. Release titles also store their version. References start at one with zero for no owner.
- Searchable rows store their enclosing reference shifted left once, plus one for fenced examples.
- A sorted symbol directory gives each name and its sites. Each site records a row delta with a declaration bit, start byte and width.

Each sequence starts with an item count. The final four bytes hold an Adler-32 in little-endian order over all preceding bytes. The browser checks that value, the archive directory and individual source checksums. The exporter caps annotations at 16 MiB and 262144 symbol sites. Base64 and the reader code add to the final size. The complete HTML is read into memory.

## Recheck an export

`mise run oracle` checks exported archive bytes and refuses to overwrite an existing target. With Node.js 18 or later on the path it also compares browser plans, errors, byte spans, metadata and scores to the Blood engine. An optional Chromium test runs under a non-root account in a disposable profile with background networking disabled. It navigates an exported fixture at desktop and phone widths after deleting its archive and source files.
