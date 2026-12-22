"use strict"

const assert = require("node:assert/strict")
const fs = require("node:fs")
const book = require("../web/book.js")
const reader = require("../web/reader.js")
const {search} = require("../web/search.js")
const html = fs.readFileSync(process.argv[2], "utf8")
const packs = Array.from(html.matchAll(/<script class="pack" type="application\/octet-stream">([^<]+)<\/script>/g), m => m[1])
const data = /<script id="library" type="application\/octet-stream">([^<]+)<\/script>/.exec(html)[1]

const start = performance.now()
const index = book.open(data, packs)
const loadMs = performance.now() - start
const queryMs = []
const {queries, limit, large} = JSON.parse(fs.readFileSync(0, "utf8"))
if (!large) {
  const damaged = Buffer.from(data, "base64")
  damaged[5] ^= 16
  assert.throws(() => book.open(damaged.toString("base64"), packs), /checksum/)
  if (packs.length > 1) {
    assert.throws(() => book.open(data, packs.slice(0, -1)), /Missing/)
    assert.throws(() => book.open(data, packs.concat(packs[0])), /extra/)
    assert.throws(() => book.open(data, [...packs].reverse()), /manifest/)
    assert.throws(() => book.open(data, [packs[0].slice(0, -12)]), /checksum/)
  }
}
const replies = []
for (const source of queries) {
  try {
    const before = performance.now()
    const result = search(index, source)
    const hits = result.hits.slice(0, limit).map(result.explain)
    queryMs.push(performance.now() - before)
    replies.push({total: result.hits.length, lines: index.rows.length, tokens: index.tokens, plan: result.query.plan, hits})
  } catch (error) {
    replies.push({error: error.message})
  }
}
const paths = index.files.map(file => file.path)
const last = index.files.at(-1)
const tail = last ? reader.sourceLines(last, last.lines, 1) : []
const stats = large ? {loadMs, queryMs, peakKiB: process.resourceUsage().maxRSS} : undefined
process.stdout.write(JSON.stringify({title: index.title, initial: index.initial, paths, tail, replies, stats}))
