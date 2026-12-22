"use strict"

const assert = require("node:assert/strict")
const fs = require("node:fs")
const book = require("../web/book.js")
const reader = require("../web/reader.js")
const {search, links} = require("../web/search.js")
const payload = html => /<script id="(?:library|snapshot)" type="application\/octet-stream">([^<]+)<\/script>/.exec(html)[1]
const html = fs.readFileSync(process.argv[2], "utf8")
const packs = Array.from(html.matchAll(/<script class="pack" type="application\/octet-stream">([^<]+)<\/script>/g), m => m[1])
const packed = book.open(payload(html), packs)
const flat = reader.open(payload(fs.readFileSync(process.argv[3], "utf8")))
const {tests: queries, lines} = JSON.parse(fs.readFileSync(0, "utf8"))

function decisions(index) {
  const entries = []
  const all = search(index, "*")
  assert.throws(() => all.inspect(0, 0), /physical line/)
  assert.throws(() => all.inspect(index.files.length, 1), /source/)
  for (const [source, path, number] of queries) {
    const file = index.files.find(file => file.path === path)
    entries.push(search(index, source).inspect(file.id, number))
  }
  return {traces: entries, links: lines.map(([path, n]) => links(index, index.files.find(file => file.path === path).id, n))}
}

const traces = decisions(packed)
assert.deepEqual(decisions(flat), traces)
process.stdout.write(JSON.stringify(traces))
