# Pages that search themselves

```sh
lantern export yard.html examples/yard --title 'Bracken Yard' -q 'lamp OR "signal box"'
```

`yard.html` is one file with the texts and the search engine in it. Open it with a double click. It needs no server and no network, and it asks no other host for anything. An empty page is about 260 KB, and source code adds 40 percent of its size.

**Everyone who has the page can read all texts in it**, also those that the first query does not find. Choose what goes in with `--ext`, `--project` or by naming files, as for [snapshots](snapshots.md#what-goes-in). `-i yard.lnt` exports a snapshot.

`-q` is the query to begin with and `--group` how the results are grouped at first: `path`, `project`, `dir`, `ext`, `scope`, `kind`, `access` or `version`.

[This page](https://onenoted.github.io/blood-lantern/reader/) has Lantern's own guides and source. The [search in your browser](https://onenoted.github.io/blood-lantern/) can save such a page too, without the program.

## Reading one

The list on the left has the matches, the files, or an outline of declarations and headings. Queries are [the same](search.md) as on the command line. Press the number of a line to see [why it matched](results.md#why-a-line-is-missing), or why not. On a line of Blood, **Definitions** and **References** follow a name.

| Key | Does |
| --- | --- |
| `/` | Go to the search field |
| `j`, `k` | Next and previous match |
| `g` | Go to a line |
| Escape | In the search field, clear the query |
| `?` | Explain the queries, with examples from these texts |

The page needs a browser from 2023 or later.
