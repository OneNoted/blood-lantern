"use strict"

const LanternReader = (() => {
  const utf8 = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})
  const encoder = new TextEncoder()
  const fileLimit = 4194304
  const archiveLimit = 16777216

  function check(condition, message = "invalid data") {
    if (!condition) throw new Error("Cannot read this snapshot. " + message)
  }

  function adler(data) {
    let a = 1, b = 0
    for (let i = 0; i < data.length; i++) {
      a += data[i]
      b += a
      if ((i & 4095) === 4095) {
        a %= 65521
        b %= 65521
      }
    }
    return ((b % 65521) * 65536 + a % 65521) >>> 0
  }

  class Reader {
    constructor(data) {
      this.data = data
      this.at = 0
    }
    take(n) {
      const start = this.at
      this.at += n
      check(this.at <= this.data.length, "Truncated data.")
      return this.data.subarray(start, this.at)
    }
    uint() {
      const v = this.take(4)
      return new DataView(v.buffer, v.byteOffset, 4).getUint32(0, true)
    }
    number(max = 0xffffffff) {
      let n = 0
      for (let place = 1; place <= 2 ** 28; place *= 128) {
        check(this.at < this.data.length, "Truncated integer.")
        const byte = this.data[this.at++]
        n += (byte & 127) * place
        if (byte < 128) {
          check((place === 1 || byte > 0) && n <= max, "Invalid integer.")
          return n
        }
      }
      check(false, "Integer too long.")
    }
    string(max) {
      return utf8.decode(this.take(this.number(max)))
    }
    magic(expected) {
      check(utf8.decode(this.take(expected.length)) === expected, "Unknown format.")
    }
    finish() {
      check(this.at === this.data.length, "Unexpected trailing bytes.")
    }
  }

  function endOfLine(raw, origin) {
    const end = raw.indexOf(10, origin)
    return end < 0 ? raw.length : end
  }

  function lineSize(raw, origin, end) {
    return end - origin - Number(end > origin && raw[end - 1] === 13)
  }

  function sourceLines(file, from, count) {
    const start = Math.max(1, Math.trunc(from))
    const last = Math.min(file.lines, start + Math.min(Math.trunc(count), 200) - 1)
    if (start > last) return []
    const block = Math.floor((start - 1) / 256)
    let origin = file.anchors[block]
    const lines = []
    for (let n = 1 + block * 256; n <= last; n++) {
      const end = endOfLine(file.raw, origin)
      if (n >= start) {
        const bytes = lineSize(file.raw, origin, end)
        lines.push({number: n, origin, bytes, text: utf8.decode(file.raw.subarray(origin, origin + bytes))})
      }
      origin = end + 1
    }
    return lines
  }

  function restoreRows(index, file, reader, count, words) {
    const raw = file.raw
    const addresses = new Uint32Array(words)
    let n = 0, origin = 0
    function advance() {
      check(origin < raw.length, "Line outside source.")
      if (file.lines % 256 === 0) file.anchors.push(origin)
      file.lines++
      const end = endOfLine(raw, origin)
      const bytes = lineSize(raw, origin, end)
      check(bytes <= 65535)
      origin = end + 1
      return bytes
    }
    for (let i = 0; i < count; i++) {
      const gap = reader.number(raw.length)
      const length = reader.number(words - n)
      check(gap && length)
      for (let j = 1; j < gap; j++) advance()
      const start = origin
      const bytes = advance()
      check(length * 2 <= bytes + 1)
      addresses.fill(index.rows.length, n, n + length)
      index.rows.push({file: file.id, number: file.lines, origin: start, bytes, terms: new Array(length),
                       scope: -1, fenced: false, base: n})
      n += length
    }
    check(n === words)
    while (origin < raw.length) advance()
    return addresses
  }

  function restorePostings(index, file, reader, addresses) {
    const size = reader.number(addresses.length)
    let used = 0
    for (let id = 0; id < size; id++) {
      const count = reader.number(addresses.length - used)
      check(count > 0)
      let address = 0, width = 0, key, list
      for (let i = 0; i < count; i++) {
        const step = reader.number(addresses.length - address)
        check(step > 0)
        address += step
        const tag = reader.number(131071)
        const start = tag >>> 1
        const size = tag & 1 ? reader.number(65535) : width
        const end = start + size
        const row = addresses[address - 1]
        const line = index.rows[row]
        const token = address - 1 - line.base
        check(!line.terms[token] && size > 0 && end <= line.bytes)
        if (!i) {
          width = size
          key = utf8.decode(file.raw.subarray(line.origin + start, line.origin + end)).toLowerCase()
          if (!index.terms.has(key)) index.terms.set(key, [])
          list = index.terms.get(key)
        }
        const point = {row, token, start, end, key}
        line.terms[token] = point
        list.push(point)
      }
      used += count
    }
    check(used === addresses.length)
  }

  function openArchive(data) {
    const reader = new Reader(data)
    reader.magic("LNT\x01\r\n\x1a\n")
    const directory = Array.from({length: reader.number(512)}, () => [reader.number(archiveLimit), reader.uint()])
    const sum = adler(data.subarray(0, reader.at))
    check(reader.uint() === sum, "Archive directory checksum failed.")
    const index = {files: [], rows: [], scopes: [], terms: new Map(), symbols: new Map(), tokens: 0, size: 0}
    for (const [length, expected] of directory) {
      const payload = reader.take(length)
      check(adler(payload) === expected, "Source checksum failed.")
      const source = new Reader(payload)
      const path = source.string(4096)
      const raw = source.take(source.number(fileLimit))
      const count = source.number(65536 - index.rows.length)
      const words = source.number(262144 - index.tokens)
      index.tokens += words
      index.size += raw.length
      check(index.size <= 2 * fileLimit)
      const file = {path, raw, count, words, id: index.files.length, lines: 0, anchors: [], scopes: [],
                    first: index.rows.length}
      index.files.push(file)
      const addresses = restoreRows(index, file, source, count, words)
      restorePostings(index, file, source, addresses)
      source.finish()
    }
    reader.finish()
    return index
  }

  function restoreScopes(index, reader) {
    const spaces = new Map()
    const size = reader.number(index.rows.length)
    for (let id = 0; id < size; id++) {
      const file = index.files[reader.number(index.files.length - 1)]
      const first = reader.number(file.lines)
      const last = first + reader.number(file.lines - first)
      const parent = reader.number(id) - 1
      const flags = reader.number(13)
      const level = flags >>> 1
      const kind = reader.string(32)
      const name = reader.string(512)
      const owner = index.scopes[parent]
      check(first > 0 && (!owner || (owner.file === file.id && owner.first <= first && owner.last >= last)))
      const version = kind === "release" ? reader.string(512) : owner?.version || ""
      let qualified = name
      if (kind === "namespace") spaces.set(file.id, name)
      else {
        const prefix = owner?.qualified || spaces.get(file.id)
        if (prefix) {
          const label = prefix + (level ? " / " : ".") + name
          if (encoder.encode(label).length <= 1024) qualified = label
        }
      }
      const scope = {file: file.id, first, last, name, qualified, kind, parent, level, version,
                     public: Boolean(flags & 1)}
      file.scopes.push(id)
      index.scopes.push(scope)
    }
    check(reader.number(65536) === index.rows.length)
    for (const row of index.rows) {
      const flags = reader.number(2 * index.scopes.length + 1)
      row.scope = (flags >>> 1) - 1
      row.fenced = Boolean(flags & 1)
      if (row.scope !== -1) check(index.scopes[row.scope].file === row.file)
    }
  }

  function restoreSymbols(index, reader) {
    let remaining = 262144
    const names = reader.number(remaining)
    for (let i = 0; i < names; i++) {
      const name = reader.string(512)
      const count = reader.number(remaining)
      check(count && !index.symbols.has(name))
      const list = []
      let row = 0
      for (let j = 0; j < count; j++) {
        const tag = reader.number(131071)
        row += tag >>> 1
        check(row < index.rows.length)
        const start = reader.number(index.rows[row].bytes)
        const end = start + reader.number(index.rows[row].bytes - start)
        check(end > start)
        list.push({row, start, end, declaration: Boolean(tag & 1)})
      }
      index.symbols.set(name, list)
      remaining -= count
    }
  }

  function envelope(encoded, limit, magic) {
    check(encoded.length < limit, "Snapshot is too large.")
    const decoded = atob(encoded)
    check(decoded.length >= 8)
    const bytes = new Uint8Array(decoded.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i)
    const payload = bytes.subarray(0, bytes.length - 4)
    const seal = new DataView(bytes.buffer).getUint32(bytes.length - 4, true)
    check(adler(payload) === seal, "Bundle checksum failed.")
    const reader = new Reader(payload)
    reader.magic(magic)
    return {reader, seal}
  }

  function manifest(encoded) {
    const {reader} = envelope(encoded, 4096, "LNW\x01")
    const title = reader.string(120), initial = reader.string(1024)
    const count = reader.number(256), files = reader.number(8192), size = reader.number(134217728)
    const rows = reader.number(2097152), tokens = reader.number(8388608), sites = reader.number(8388608)
    check(count <= files && rows <= tokens && tokens <= size)
    const seals = Array.from({length: count}, () => reader.uint())
    reader.finish()
    return {title, initial, files, size, rows, tokens, sites, seals}
  }

  function open(encoded) {
    const {reader, seal} = envelope(encoded, 45000000, "LNB\x01")
    const title = reader.string(120)
    const initial = reader.string(1024)
    const index = openArchive(reader.take(reader.number(archiveLimit)))
    restoreScopes(index, reader)
    restoreSymbols(index, reader)
    reader.finish()
    return Object.assign(index, {title, initial, seal})
  }

  function rowText(index, row) {
    const data = index.files[row.file].raw
    return utf8.decode(data.subarray(row.origin, row.origin + row.bytes))
  }

  return {open, manifest, rowText, sourceLines}
})()

if (typeof module !== "undefined") module.exports = LanternReader
