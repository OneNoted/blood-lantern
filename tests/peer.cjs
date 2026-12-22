"use strict"

const fs = require("node:fs")
const {open} = require("../web/reader.js")
const {search} = require("../web/search.js")
const page = fs.readFileSync(process.argv[2], "utf8")
const encoded = /<script id="snapshot" type="application\/octet-stream">([^<]+)<\/script>/.exec(page)[1]
const index = open(encoded)
const {combine} = require("../web/book.js")
const meta = {files: index.files.length, rows: index.rows.length, tokens: index.tokens, size: index.size,
              sites: [...index.symbols.values()].reduce((n, list) => n + list.length, 0)}
const compact = combine(meta, [index])
const assert = require("node:assert/strict")
assert.throws(() => combine({...meta, tokens: index.tokens + 1}, [index]), /totals/)
assert.throws(() => combine({...meta, files: index.files.length * 2, rows: index.rows.length * 2,
                             tokens: index.tokens * 2, size: index.size * 2, sites: meta.sites * 2}, [index, index]), /order/)
const {queries, limit} = JSON.parse(fs.readFileSync(0, "utf8"))
const replies = []
function run(data, source) {
  try {
    const result = search(data, source)
    const hits = result.hits.slice(0, limit).map(result.explain)
    return {total: result.hits.length, lines: data.rows.length, tokens: data.tokens, plan: result.query.plan, hits}
  } catch (error) {
    return {error: error.message}
  }
}
for (const source of queries) {
  const ordinary = run(index, source)
  assert.deepEqual(run(compact, source), ordinary, source)
  replies.push(ordinary)
}
process.stdout.write(JSON.stringify(replies))
