# The engine in your own page

The page, the exported files and the program use one engine. In a browser it is a WebAssembly file and [60 lines of JavaScript](../web/engine.js).

```sh
blood build lantern.wasm --target wasm32-unknown-unknown --emit cdylib --opt z -o build/lantern.wasm
```

`web/engine.js` defines the class `Lantern`. For a module, add `export {Lantern}` at its end.

```js
const bytes = await (await fetch("lantern.wasm")).arrayBuffer()
const lantern = await Lantern.load(bytes)

lantern.read([
  {path: "notes/monday.md", text: "# Monday\nThe blue lamp is out."},
  {path: "notes/tuesday.md", text: "New lamp ordered."},
])

lantern.search("lamp")
lantern.hits({limit: 10}).hits
```

| Call | Returns |
| --- | --- |
| `read([{path, text}])` | Indexes these texts. The totals, the files, the outline and a few queries to try |
| `open(bytes)` | The same for a [snapshot](snapshots.md) |
| `search(query)` | `{total, plan}`. The calls below are about this search |
| `hits({order, skip, limit, by, groups})` | The lines as in [the JSON](results.md#more-and-json). `order` is `score` or `location`. `by: "path", groups: ["a.md"]` keeps only some groups |
| `groups(by)` | How many lines are in each `path`, `project`, `dir`, `ext`, `scope`, `kind`, `access` or `version` |
| `trace(path, line)` | Why a line matched, or why not |
| `links(path, line)` | The names on a line of Blood |
| `text(path, from, count)` | Lines of a file |

A mistake in a query is thrown as an `Error` whose `at` is the byte in the query.

A page with a content security policy needs `'wasm-unsafe-eval'` in `script-src`. For many files, run the engine in a worker, as [site/worker.js](../site/worker.js) does: a million words take about half a second to index and a few milliseconds to search.

From Blood, use the package in [lantern](../lantern):

```blood
let library = lantern.Library.of([lantern.Source { path: "a.txt", text: "blue lamp" }])?
let results = library.search(lantern.Query.parse("lamp")?, lantern.Page { skip: 0, limit: 10, context: 0 })?
```
