"use strict"

const assert = require("node:assert/strict")
const fs = require("node:fs")
const {open, rowText, sourceLines} = require("../web/reader.js")
const page = fs.readFileSync(process.argv[2], "utf8")
const encoded = /<script id="snapshot" type="application\/octet-stream">([^<]+)<\/script>/.exec(page)[1]
const index = open(encoded)
const bad = Buffer.from(encoded, "base64")
bad[bad.length - 7] ^= 1
assert.throws(() => open(bad.toString("base64")), /checksum/)
assert.throws(() => open(encoded.slice(0, -12)))

const result = {title: index.title, initial: index.initial, files: [], scopes: [], rows: [], sites: []}
for (const file of index.files) {
  const lines = []
  for (let from = 1; from <= file.lines; from += 100) {
    for (const line of sourceLines(file, from, 100)) lines.push([line.number, line.origin, line.text])
  }
  assert.equal(lines.length, file.lines)
  result.files.push([file.path, lines])
}
for (const s of index.scopes) {
  const scope = {kind: s.kind, name: s.name, qualified: s.qualified, from: s.first, to: s.last}
  if (s.level) Object.assign(scope, {level: s.level, version: s.version})
  else scope.public = s.public
  result.scopes.push({path: index.files[s.file].path, scope})
}
for (const row of index.rows) {
  const positions = row.terms.map(p => [p.key, p.start, p.end])
  result.rows.push([row.file, row.number, row.origin, rowText(index, row), positions])
}
for (const [name, sites] of index.symbols) {
  for (const p of sites) {
    const row = index.rows[p.row]
    result.sites.push([name, p.declaration, row.file, row.number, p.start, p.end])
  }
}
process.stdout.write(JSON.stringify(result))
