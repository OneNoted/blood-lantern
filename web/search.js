"use strict"

const LanternSearch = ((language, reader) => {
  const decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})
  const symbolKinds = new Set(["symbol", "ref", "def"])

  function lowerBound(entries, after) {
    let lo = 0, hi = entries.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (after(entries.at(mid))) hi = mid
      else lo = mid + 1
    }
    return lo
  }

  function vocabulary(index) {
    if (!index.sorted) index.sorted = [...index.terms.keys()].sort(language.compare)
    return index.sorted
  }

  function prefixTerms(index, prefix, at) {
    const keys = vocabulary(index)
    const begin = lowerBound(keys, key => language.compare(key, prefix) >= 0)
    let stop = begin
    while (stop < keys.length && keys[stop].startsWith(prefix)) {
      if (stop - begin >= 128) language.syntax(at, "prefix matches over 128 words, narrow it or use suggest")
      stop++
    }
    return keys.slice(begin, stop)
  }

  function prefixPoints(index, word, at, only) {
    if (only !== undefined) return index.rows[only].terms.filter(term => term.key.startsWith(word))
    const keys = prefixTerms(index, word, at)
    const result = []
    for (const key of keys) {
      for (const hit of index.terms.get(key)) result.push(hit)
    }
    return result.sort((a, b) => a.row - b.row || a.token - b.token)
  }

  function phrasePoints(index, text, only) {
    const keys = text.split(" ")
    let anchor = 0, list
    for (let i = 0; i < keys.length; i++) {
      const points = index.terms.get(keys[i])
      if (!points) return []
      if (!list || points.length < list.length) {
        anchor = i
        list = points
      }
    }
    if (only !== undefined) list = index.rows[only].terms.filter(point => point.key === keys[anchor])
    if (keys.length === 1) return list
    const hits = []
    for (const point of list) {
      const line = index.rows[point.row]
      const token = point.token - anchor
      if (token < 0 || token + keys.length > line.terms.length) continue
      if (keys.every((key, n) => line.terms.at(token + n).key === key)) {
        const start = line.terms.at(token).start
        const end = line.terms.at(token + keys.length - 1).end
        hits.push({row: point.row, token, start, end})
      }
    }
    return hits
  }

  function proximity(index, part, only) {
    const read = (word, at) => word.endsWith("*")
      ? prefixPoints(index, word.slice(0, -1), at, only) : phrasePoints(index, word, only)
    const left = read(part.value, part.at)
    const same = part.value === part.right
    const right = same ? left : read(part.right, part.rightAt)
    const matches = new Map()
    function add(first, width, second) {
      const pending = second[Symbol.iterator]()
      let q = pending.next().value
      for (const p of first) {
        const next = p.token + width
        while (q && (q.row < p.row || (q.row === p.row && q.token < next))) q = pending.next().value
        if (!q) break
        if (q.row !== p.row || q.token - next > part.distance) continue
        const key = p.row * 65536 + p.token
        if (!matches.has(key) || q.end < matches.get(key).end) {
          matches.set(key, {row: p.row, token: p.token, start: p.start, end: q.end})
        }
      }
    }
    add(left, part.value.split(" ").length, right)
    if (!same && part.field === "near") add(right, part.right.split(" ").length, left)
    return [...matches.values()].sort((a, b) => a.row - b.row || a.token - b.token)
  }

  function occurrences(index, part, only) {
    if (part.field === "text") return phrasePoints(index, part.value, only)
    if (part.field === "prefix") return prefixPoints(index, part.value, part.at, only)
    if (part.right) return proximity(index, part, only)
    if (!symbolKinds.has(part.field)) return null
    let list = index.symbols.get(part.value) || []
    if (only !== undefined) {
      const start = lowerBound(list, p => p.row >= only)
      const stop = lowerBound(list, p => p.row > only)
      list = list.slice(start, stop)
    }
    if (part.field === "symbol") return list
    return list.filter(p => p.declaration === (part.field === "def"))
  }

  function structural(index, line, field, value) {
    if (field === "kind" && value === "code") return line.fenced
    const scope = index.scopes[line.scope]
    if (!scope) return false
    if (scope.level) {
      const heading = line.number === scope.first
      if (field === "version") return scope.version === value
      if (field === "kind") {
        if (value === "prose") return !line.fenced && !heading
        return heading && (value === "heading" || value === scope.kind)
      }
      if (field === "heading") return heading && scope.name.toLowerCase().includes(value)
      if (field !== "section") return false
    } else {
      if (field === "kind") return scope.kind === value
      if (field === "access") return scope.kind !== "namespace" && scope.public === (value === "public")
      if (field !== "scope") return false
    }
    for (let item = scope; item; item = index.scopes[item.parent]) {
      if (item.level ? item.name.toLowerCase().includes(value) : item.name === value || item.qualified === value) return true
    }
    return false
  }

  function project(path) {
    const slash = path.indexOf("/")
    return slash < 0 ? "." : slash === 0 ? "/" : path.slice(0, slash)
  }

  function filter(index, {field, value, lo, hi}) {
    if (field === "all") return () => true
    if (field === "line") return line => line.number >= lo && line.number <= hi
    if (field === "path" || field === "ext" || field === "project") {
      const keep = index.files.map(file => {
        if (field === "path") return file.path.includes(value)
        if (field === "project") return project(file.path) === value
        return file.path.toLowerCase().endsWith("." + value)
      })
      return line => keep[line.file]
    }
    return line => structural(index, line, field, value)
  }

  function rarity(n, df) {
    let x = (BigInt(2 * n + 2) << 30n) / BigInt(2 * df + 1)
    let value = 0
    while (x >= 0x80000000n) {
      x >>= 1n
      value += 1024
    }
    for (let i = 0; i < 10; i++) {
      x = x * x >> 30n
      if (x >= 0x80000000n) {
        x >>= 1n
        value += 512 >> i
      }
    }
    return value || 1
  }

  function boost(part) {
    if (part.field === "def") return 8
    if (part.right) return 5
    return part.field === "text" ? Math.min(7, 3 + part.value.split(" ").length) : 4
  }

  function analyze(index, part) {
    const points = occurrences(index, part)
    if (!points) return {test: filter(index, part)}
    const size = index.rows.length
    const frequency = new Uint16Array(size)
    const starts = new Uint16Array(size), ends = new Uint16Array(size)
    let df = 0
    for (const p of points) {
      if (frequency[p.row]++ === 0) {
        starts[p.row] = p.start
        ends[p.row] = p.end
        df++
      }
    }
    return {frequency, starts, ends, df, idf: rarity(size, df), boost: boost(part)}
  }

  function boolean(node, groups, negative = false) {
    if (node.op === "NOT") return boolean(node.child, groups, !negative)
    if (node.op === "leaf") {
      const group = groups[node.id]
      if (group.test) return (line, row) => group.test(line) !== negative ? 0 : null
      const bit = negative ? 0 : 1 << node.id
      return (line, row) => Boolean(group.frequency[row]) !== negative ? bit : null
    }
    const a = boolean(node.left, groups, negative)
    const b = boolean(node.right, groups, negative)
    const both = (node.op === "AND") !== negative
    return (line, row) => {
      const left = a(line, row)
      if (both && left === null) return null
      const right = b(line, row)
      if (right === null && (both || left === null)) return null
      return left | right
    }
  }

  function contribution(index, row, group) {
    const tf = group.frequency[row]
    const len = index.rows[row].terms.length
    const numerator = group.idf * tf * 22 * index.tokens * group.boost
    const denominator = 4 * ((10 * tf + 3) * index.tokens + 9 * len * index.rows.length)
    const rounded = numerator + denominator / 2
    if (Number.isSafeInteger(rounded)) return Math.max(1, Math.floor(rounded / denominator))
    const n = BigInt(group.idf * tf * 22) * BigInt(index.tokens * group.boost)
    return Math.max(1, Number((n + BigInt(denominator / 2)) / BigInt(denominator)))
  }

  function ranges(index, clauses, hit, left = 0, right = 65535) {
    const intervals = []
    for (let i = 0; i < clauses.length; i++) {
      if (!(hit.mask & (1 << i))) continue
      for (const p of occurrences(index, clauses[i], hit.row)) {
        if (p.end > left && p.start < right) intervals.push([Math.max(left, p.start), Math.min(right, p.end)])
      }
    }
    intervals.sort((a, b) => a[0] - b[0])
    const result = []
    for (const pair of intervals) {
      const last = result[result.length - 1]
      if (!last || pair[0] > last[1]) result.push(pair)
      else last[1] = Math.max(last[1], pair[1])
    }
    return result
  }

  function snippet(file, line, hit) {
    const width = hit.end - hit.start
    const before = Math.max(0, Math.min(48, 144 - width))
    let left = Math.max(0, Math.min(hit.start - before, line.bytes - 144))
    let right = Math.min(line.bytes, left + 144)
    const raw = file.raw.subarray(line.origin, line.origin + line.bytes)
    while ((raw[left] & 192) === 128) left++
    while (right < raw.length && (raw[right] & 192) === 128) right--
    return {left, right, text: decoder.decode(raw.subarray(left, right))}
  }

  function scopeInfo(s) {
    const info = {kind: s.kind, name: s.name, qualified: s.qualified, from: s.first, to: s.last}
    if (s.level) Object.assign(info, {level: s.level, version: s.version})
    else info.public = s.public
    return info
  }

  const totals = new WeakMap()

  function siteTotals(index, sites) {
    if (totals.has(sites)) return totals.get(sites)
    const result = {definitions: {count: 0}, references: {count: 0}}
    for (const point of sites) {
      const item = point.declaration ? result.definitions : result.references
      if (item.count++ === 0) {
        const owner = index.rows[point.row]
        Object.assign(item, {path: index.files[owner.file].path, line: owner.number,
                             start: point.start, end: point.end})
      }
    }
    totals.set(sites, result)
    return result
  }

  function locate(index, id, n) {
    return lowerBound(index.rows, line => line.file > id || line.file === id && line.number >= n)
  }

  function links(index, id, n) {
    const file = index.files[id]
    const row = locate(index, id, n)
    const line = index.rows[row]
    if (!file?.path.toLowerCase().endsWith(".blood") || !line || line.number !== n || line.file !== id) {
      return {distinct: 0, symbols: []}
    }
    const names = new Set(reader.rowText(index, line).match(/[A-Za-z_][A-Za-z_0-9]*/g))
    const scope = index.scopes[line.scope]
    if (scope?.first === n) names.add(scope.name)
    const candidates = []
    for (const name of names) {
      const sites = index.symbols.get(name)
      if (!sites) continue
      const first = lowerBound(sites, point => point.row >= row)
      const point = sites.at(first)
      if (point?.row !== row) continue
      const local = lowerBound(sites, point => point.row > row) - first
      candidates.push({name, local, start: point.start, end: point.end})
    }
    candidates.sort((a, b) => a.start - b.start)
    const symbols = candidates.slice(0, 100)
    for (const item of symbols) Object.assign(item, siteTotals(index, index.symbols.get(item.name)))
    return {distinct: candidates.length, symbols}
  }

  function decisionSteps(root, facts) {
    const steps = []
    function visit(node) {
      const op = node.op
      if (op === "leaf") {
        steps.push({op, clause: node.id, value: facts[node.id].present})
      } else if (op === "NOT") {
        const left = visit(node.child)
        steps.push({op, left, value: !steps[left].value})
      } else {
        const left = visit(node.left)
        const right = visit(node.right)
        const a = steps[left].value, b = steps[right].value
        steps.push({op, left, right, value: op === "AND" ? a && b : a || b})
      }
      return steps.length - 1
    }
    visit(root)
    return steps
  }

  function search(index, source) {
    const query = language.parse(source)
    const groups = query.clauses.map(part => analyze(index, part))
    const select = boolean(query.root, groups)
    const hits = []
    function rank(row, mask) {
      const hit = {row, mask, score: 0, start: 0, end: 0}
      let best = 0
      for (let i = 0; i < groups.length; i++) {
        if (!(mask & (1 << i))) continue
        const group = groups[i]
        const value = contribution(index, row, group)
        hit.score += value
        if (value > best || (value === best && group.starts[row] < hit.start)) {
          best = value
          hit.start = group.starts[row]
          hit.end = group.ends[row]
        }
      }
      return hit
    }
    for (let row = 0; row < index.rows.length; row++) {
      const mask = select(index.rows[row], row)
      if (mask !== null) hits.push(rank(row, mask))
    }
    hits.sort((a, b) => b.score - a.score || a.row - b.row)

    function explain(hit) {
      const row = hit.row
      const line = index.rows[row]
      const file = index.files[line.file]
      const view = snippet(file, line, hit)
      const proof = []
      for (let i = 0; i < groups.length; i++) {
        if (!(hit.mask & (1 << i))) continue
        const group = groups[i]
        const {field, value, right, distance} = query.clauses[i]
        proof.push({field, value, right, distance, tf: group.frequency[row], df: group.df,
                    idf: group.idf, boost: group.boost, points: contribution(index, row, group)})
      }
      const result = {path: file.path, line: line.number, score: hit.score, start: hit.start, end: hit.end,
                      offset: view.left, bytes: line.bytes, snippet: view.text, origin: line.origin,
                      spans: ranges(index, query.clauses, hit, view.left, view.right), length: line.terms.length, proof}
      if (line.scope !== -1) result.scope = scopeInfo(index.scopes[line.scope])
      if (line.fenced) result.fenced = true
      return result
    }
    function inspect(id, number, highlight = false) {
      const file = index.files[id]
      if (!file) throw new RangeError("Unknown source.")
      if (!Number.isInteger(number) || number < 1 || number > file.lines) throw new RangeError("No such physical line.")
      const trace = {status: "unindexed", total: hits.length, lines: index.rows.length, tokens: index.tokens,
                     plan: query.plan, source: null, clauses: [], steps: []}
      const row = locate(index, id, number)
      const line = index.rows[row]
      if (!line || line.file !== id || line.number !== number) {
        const [raw] = reader.sourceLines(file, number, 1)
        const view = snippet(file, raw, {start: 0, end: 0})
        trace.source = {path: file.path, line: number, score: 0, start: 0, end: 0, offset: view.left,
                        bytes: raw.bytes, snippet: view.text, origin: raw.origin, length: 0, proof: []}
        return trace
      }
      const mask = select(line, row)
      trace.status = mask === null ? "excluded" : "matched"
      trace.clauses = query.clauses.map((part, i) => {
        const group = groups[i]
        const present = group.test ? group.test(line) : Boolean(group.frequency[row])
        const points = mask & (1 << i) ? contribution(index, row, group) : 0
        const fact = {name: language.describe(part), at: part.at + 1, present, points}
        if (!group.test) {
          fact.tf = group.frequency[row]
          fact.df = group.df
          if (present) Object.assign(fact, {start: group.starts[row], end: group.ends[row]})
        }
        return fact
      })
      trace.steps = decisionSteps(query.root, trace.clauses)
      const hit = rank(row, mask ?? 0)
      const {spans, ...detail} = explain(hit)
      if (highlight) trace.marks = ranges(index, query.clauses, hit)
      trace.source = detail
      return trace
    }
    const marks = hit => ranges(index, query.clauses, hit)
    return {query, hits, explain, marks, inspect}
  }

  return {search, vocabulary, project, links}
})(typeof module === "undefined" ? LanternQuery : require("./query.js"),
   typeof module === "undefined" ? LanternReader : require("./reader.js"))

if (typeof module !== "undefined") module.exports = LanternSearch
