"use strict"

const LanternQuery = (() => {
  const fields = new Set("text prefix path project ext line symbol def ref kind access scope heading section version".split(" "))
  const exact = new Set(["path", "project", "scope", "def", "ref", "symbol"])
  const encoder = new TextEncoder()
  const decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})

  function syntax(at, reason) {
    const error = new Error("query byte " + (at + 1) + ": " + reason)
    error.at = at
    throw error
  }

  function compare(a, b) {
    let i = 0
    while (i < a.length && i < b.length) {
      const x = a.codePointAt(i), y = b.codePointAt(i)
      if (x !== y) return x - y
      i += x > 65535 ? 2 : 1
    }
    return a.length - b.length
  }

  function lex(source) {
    const bytes = encoder.encode(source)
    if (bytes.length > 1024) syntax(1024, "query exceeds 1024 bytes")
    const tokens = []
    const marks = new Set([40, 41, 58])
    let i = 0
    while (i < bytes.length) {
      const at = i
      const c = bytes[i++]
      if (c === 32 || c === 9 || c === 10 || c === 13) continue
      if (c < 32) syntax(at, "unexpected control byte")
      if (tokens.length === 160) syntax(at, "query exceeds 160 tokens")
      if (marks.has(c)) {
        const text = String.fromCharCode(c)
        tokens.push({kind: text, text, at})
      } else if (c === 34) {
        const data = []
        while (i < bytes.length && bytes[i] !== 34) {
          if (bytes[i] === 92) {
            i++
            if (bytes[i] !== 34 && bytes[i] !== 92) syntax(i - 1, "escape only a quote or backslash")
          }
          if (bytes[i] < 32) syntax(i, "unexpected control byte in quotes")
          data.push(bytes[i++])
        }
        if (i === bytes.length) syntax(at, "unterminated quote")
        i++
        tokens.push({kind: "quote", text: decoder.decode(Uint8Array.from(data)), at})
      } else {
        while (i < bytes.length && bytes[i] > 32 && !marks.has(bytes[i]) && bytes[i] !== 34) i++
        const text = decoder.decode(bytes.subarray(at, i))
        let kind = "word"
        if (/^(NOT|AND|OR)$/.test(text)) kind = text
        else if (/^(NEAR|BEFORE)(\/|$)/.test(text)) kind = "distance"
        tokens.push({kind, text, at})
      }
    }
    tokens.push({kind: "end", at: bytes.length})
    return tokens
  }

  function versionLabel(text, at) {
    if (text.toLowerCase() === "unreleased") return "unreleased"
    const label = text.replace(/^[vV]/, "")
    const parts = label.split("+")
    const cut = parts[0].indexOf("-")
    const core = cut === -1 ? parts[0] : parts[0].slice(0, cut)
    const numeric = part => /^(0|[1-9]\d*)$/.test(part)
    const ids = (suffix, build) => suffix.split(".").every(part =>
      /^[A-Za-z0-9-]+$/.test(part) && (build || !/^\d+$/.test(part) || numeric(part)))
    if (core.split(".").length !== 3 || !core.split(".").every(numeric) || parts.length > 2 ||
        (parts.length === 2 && !ids(parts[1], true)) || (cut !== -1 && !ids(parts[0].slice(cut + 1), false))) {
      syntax(at, "expected a semantic version or Unreleased")
    }
    return label
  }

  function lineClause(text, at) {
    function number(raw, offset) {
      let n = 0
      for (let i = 0; i < raw.length; i++) {
        const c = raw.charCodeAt(i)
        if (c < 48 || c > 57) syntax(offset + i, "expected a decimal line number")
        n = n * 10 + c - 48
        if (n > 8388608) syntax(offset, "line number exceeds 8388608")
      }
      if (!n) syntax(offset, "line numbers start at 1")
      return n
    }
    const parts = text.split("..")
    if (parts.length > 2) syntax(at, "expected line:N or line:N..M")
    const lo = number(parts[0], at)
    const hi = parts.length === 2 ? number(parts[1], at + parts[0].length + 2) : lo
    if (hi < lo) syntax(at, "line range runs backwards")
    return {field: "line", value: lo === hi ? String(lo) : lo + ".." + hi, lo, hi, at}
  }

  function prefix(word, at) {
    if ([...word].length < 2 || !/^[a-zA-Z0-9\u0080-\u{10ffff}]+$/u.test(word)) {
      syntax(at, "expected a single prefix of at least two characters")
    }
    return {field: "prefix", value: word.toLowerCase(), at}
  }

  function clause(field, {kind, text, at}) {
    if (kind !== "quote" && kind !== "word") syntax(at, "expected a word, phrase or group")
    if (!text.length) syntax(at, "empty field value")
    if (field === "line") return lineClause(text, at)
    if (field === "version") return {field, value: versionLabel(text, at), at}
    if (field === "prefix") return prefix(text, at)
    if (field === "project" && text !== "/" && text.includes("/")) syntax(at, "expected one top-level directory name")
    if (exact.has(field)) return {field, value: text, at}
    let value = text.toLowerCase()
    if (field === "access" && value !== "public" && value !== "private") syntax(at, "expected public or private")
    if (field === "ext") {
      value = value.replace(/^\./, "")
      if (!value || /[/.]/.test(value)) syntax(at, "expected a single extension")
    }
    if (field === "text") {
      if (kind === "word" && text === "*") return {field: "all", value: "*", at}
      if (kind === "word" && text.includes("*")) {
        if (!text.endsWith("*")) syntax(at, "use a single trailing * for a word prefix")
        return prefix(text.slice(0, -1), at)
      }
      const words = text.match(/[A-Za-z0-9\u0080-\u{10ffff}]+/gu) || []
      if (!words.length || words.length > 32) syntax(at, "expected 1..32 terms")
      value = words.map(word => word.toLowerCase()).join(" ")
    }
    return {field, value, at}
  }

  function gap({text, at}) {
    const slash = text.indexOf("/")
    if (slash < 0) syntax(at, "expected NEAR/N or BEFORE/N")
    if (slash + 1 === text.length) syntax(at + slash + 1, "expected a gap from 0 to 64")
    let distance = 0
    for (let i = slash + 1; i < text.length; i++) {
      const c = text.charCodeAt(i)
      if (c < 48 || c > 57) syntax(at + i, "expected a decimal gap from 0 to 64")
      distance = 10 * distance + c - 48
      if (distance > 64) syntax(at + i, "gap exceeds 64 words")
    }
    return distance
  }

  function span(part) {
    if (part.field === "text") return part.value
    if (part.field === "prefix") return part.value + "*"
    syntax(part.at, "proximity requires a word, phrase or prefix on each side")
  }

  function describe(part) {
    const {field, value} = part
    if (field === "all") return "*"
    if (field === "line") return "line=" + value
    if (part.right) {
      const op = field.toUpperCase() + "/" + part.distance
      const quote = word => JSON.stringify(word).replace(/[\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16))
      return "(" + quote(value) + " " + op + " " + quote(part.right) + ")"
    }
    return field + "=" + JSON.stringify(value)
  }

  function parse(source) {
    const tokens = lex(source)
    const clauses = []
    const labels = new Map()
    let pos = 0, operations = 0
    const here = () => tokens[pos]
    function emit(node) {
      if (++operations > 96) syntax(here().at, "query exceeds 96 operations")
      return node
    }
    function operand() {
      let field = "text"
      const head = here()
      if (head.kind === "word" && tokens[pos + 1].kind === ":") {
        field = head.text
        if (!fields.has(field)) syntax(head.at, "unknown field " + field)
        pos += 2
      }
      return clause(field, tokens[pos++])
    }
    function atom(depth) {
      if (depth > 16) syntax(here().at, "nesting exceeds 16 levels")
      if (here().kind === "NOT") {
        pos++
        const child = atom(depth + 1)
        return emit({op: "NOT", child, label: "NOT " + child.label})
      }
      if (here().kind === "(") {
        pos++
        const inside = expression(depth + 1, 0)
        if (here().kind !== ")") syntax(here().at, "expected ')'")
        pos++
        return inside
      }
      let part = operand()
      if (here().kind === "distance") {
        const op = tokens[pos++]
        const distance = gap(op)
        const field = op.text.startsWith("NEAR") ? "near" : "before"
        const a = span(part)
        const other = operand()
        const b = span(other)
        if (here().kind === "distance") syntax(here().at, "combine separate proximity pairs with AND")
        part = field === "near" && compare(b, a) < 0
          ? {field, value: b, right: a, distance, at: other.at, rightAt: part.at}
          : {field, value: a, right: b, distance, at: part.at, rightAt: other.at}
      }
      const label = describe(part)
      if (!labels.has(label)) {
        if (clauses.length >= 32) syntax(part.at, "query exceeds 32 distinct clauses")
        labels.set(label, clauses.length)
        clauses.push(part)
      }
      return emit({op: "leaf", id: labels.get(label), label})
    }
    function expression(depth, minimum) {
      let left = atom(depth)
      while (here().kind !== ")" && here().kind !== "end") {
        const op = here().kind === "OR" ? "OR" : "AND"
        const precedence = op === "OR" ? 1 : 2
        if (precedence < minimum) break
        if (here().kind === op) pos++
        const right = expression(depth, precedence + 1)
        left = emit({op, left, right, label: "(" + left.label + " " + op + " " + right.label + ")"})
      }
      return left
    }
    const root = expression(0, 0)
    if (here().kind !== "end") syntax(here().at, "unexpected ')'")
    return {clauses, root, plan: root.label}
  }

  return {parse, compare, describe, syntax}
})()

if (typeof module !== "undefined") module.exports = LanternQuery
