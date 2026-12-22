"use strict"

const LanternBook = ((reader, language) => {
  function check(condition, message = "Inconsistent collection totals.") {
    if (!condition) throw new Error("Cannot read this collection. " + message)
  }

  class Positions {
    constructor(table, start = 0, length = 0, direct = false) {
      this.table = table
      this.start = start
      this.length = length
      this.direct = direct
    }
    at(n) {
      if (n < 0 || n >= this.length) return undefined
      const slot = this.start + n
      return this.table.point(this.direct ? slot : this.table.address[slot])
    }
    *[Symbol.iterator]() {
      for (let i = 0; i < this.length; i++) yield this.at(i)
    }
    filter(accept) {
      const result = []
      for (const point of this) if (accept(point)) result.push(point)
      return result
    }
    slice(first, stop) {
      return new Positions(this.table, this.start + first, stop - first, this.direct)
    }
  }

  class Columns {
    constructor(size, rows, symbols = false) {
      this.rows = rows
      this.symbols = symbols
      this.owner = new Uint32Array(size)
      this.span = new Uint32Array(size)
      this.id = new Uint32Array(size)
      this.size = 0
      this.names = []
      this.lists = new Map()
    }
    push(key, row, point) {
      check(this.size < this.owner.length)
      let list = this.lists.get(key)
      if (!list) {
        list = new Positions(this)
        list.id = this.names.length
        this.names.push(key)
        this.lists.set(key, list)
      }
      const at = this.size++
      list.length++
      this.id[at] = list.id
      this.span[at] = (point.start << 16) | point.end
      this.owner[at] = this.symbols ? row * 2 + Number(point.declaration) : row
    }
    finish() {
      check(this.size === this.owner.length)
      const next = new Uint32Array(this.names.length)
      this.address = new Uint32Array(this.size)
      let offset = 0
      for (const list of this.lists.values()) {
        list.start = next[list.id] = offset
        offset += list.length
      }
      for (let i = 0; i < this.size; i++) this.address[next[this.id[i]]++] = i
      if (this.symbols) {
        this.id = null
        this.names = null
      }
      return this.lists
    }
    point(at) {
      const start = this.span[at] >>> 16, end = this.span[at] & 65535
      const row = this.owner[at]
      if (this.symbols) return {row: row >>> 1, start, end, declaration: Boolean(row & 1)}
      return {row, start, end, token: at - this.rows[row].base, key: this.names[this.id[at]]}
    }
  }

  function combine(meta, parts) {
    check(meta.files <= 8192 && meta.size <= 134217728 && meta.rows <= 2097152 &&
          meta.tokens <= 8388608 && meta.sites <= 8388608 && meta.rows <= meta.tokens)
    const index = {files: [], rows: [], scopes: [], tokens: meta.tokens, size: meta.size,
                   title: meta.title, initial: meta.initial}
    const words = new Columns(meta.tokens, index.rows)
    const sites = new Columns(meta.sites, index.rows, true)
    let size = 0, previous = ""
    for (const part of parts) {
      const rowBase = index.rows.length
      const fileBase = index.files.length
      const scopeBase = index.scopes.length
      size += part.size
      check(size <= meta.size && fileBase + part.files.length <= meta.files && rowBase + part.rows.length <= meta.rows)
      for (const file of part.files) {
        check(language.compare(file.path, previous) > 0, "Files out of order.")
        previous = file.path
        index.files.push({...file, raw: file.raw.slice(), id: file.id + fileBase,
                          first: file.first + rowBase, scopes: file.scopes.map(id => id + scopeBase)})
      }
      for (const scope of part.scopes) {
        index.scopes.push({...scope, file: fileBase + scope.file, parent: scope.parent < 0 ? -1 : scopeBase + scope.parent})
      }
      for (const line of part.rows) {
        const base = words.size
        const row = index.rows.length
        for (const p of line.terms) words.push(p.key, row, p)
        index.rows.push({file: fileBase + line.file, number: line.number, origin: line.origin,
                         bytes: line.bytes, base, terms: new Positions(words, base, line.terms.length, true),
                         scope: line.scope < 0 ? -1 : scopeBase + line.scope, fenced: line.fenced})
      }
      for (const [name, positions] of part.symbols) {
        for (const p of positions) sites.push(name, rowBase + p.row, p)
      }
    }
    check(size === meta.size && index.files.length === meta.files && index.rows.length === meta.rows)
    index.terms = words.finish()
    index.symbols = sites.finish()
    return index
  }

  function open(encoded, payloads) {
    const meta = reader.manifest(encoded)
    function* verified() {
      let i = 0
      for (const payload of payloads) {
        check(i < meta.seals.length, "Unexpected extra pack.")
        const part = reader.open(payload)
        check(part.seal === meta.seals[i++] && part.title === meta.title && part.initial === meta.initial,
              "Pack does not match the manifest.")
        yield part
      }
      check(i === meta.seals.length, "Missing pack.")
    }
    return combine(meta, verified())
  }

  return {combine, open}
})(typeof module === "undefined" ? LanternReader : require("./reader.js"),
   typeof module === "undefined" ? LanternQuery : require("./query.js"))

if (typeof module !== "undefined") module.exports = LanternBook
