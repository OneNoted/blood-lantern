"use strict"

const fs = require("node:fs")
const {open} = require("../web/reader.js")
const {search} = require("../web/search.js")
const page = fs.readFileSync(process.argv[2], "utf8")
const encoded = /<script id="snapshot" type="application\/octet-stream">([^<]+)<\/script>/.exec(page)[1]
const index = open(encoded)
const {queries, limit} = JSON.parse(fs.readFileSync(0, "utf8"))
const replies = []
for (const source of queries) {
  try {
    const result = search(index, source)
    const hits = result.hits.slice(0, limit).map(result.explain)
    replies.push({total: result.hits.length, lines: index.rows.length, tokens: index.tokens, plan: result.query.plan, hits})
  } catch (error) {
    replies.push({error: error.message})
  }
}
process.stdout.write(JSON.stringify(replies))
