"use strict"

const LanternResults = (() => {
  const {element, number, paint} = LanternSource
  const get = id => document.getElementById(id)
  const pageSize = 20

  function facet(index, line, field) {
    const file = index.files[line.file]
    const path = file.path
    if (field === "path") return path
    if (field === "project") return LanternSearch.project(path)
    if (field === "dir") {
      const slash = path.lastIndexOf("/")
      return slash < 0 ? "." : path.slice(0, slash) || "/"
    }
    if (field === "ext") {
      const dot = path.lastIndexOf(".")
      return dot > path.lastIndexOf("/") ? path.slice(dot + 1).toLowerCase() : ""
    }
    if (field === "kind" && line.fenced) return "code"
    const scope = index.scopes[line.scope]
    if (!scope) return ""
    if (field === "scope") return scope.qualified
    if (field === "version") return scope.version
    if (field === "kind") return scope.level && line.number !== scope.first ? "prose" : scope.kind
    if (scope.level || scope.kind === "namespace") return ""
    return scope.public ? "public" : "private"
  }

  function groups(index, hits, field) {
    const counts = new Map()
    for (const hit of hits) {
      const line = index.rows[hit.row]
      const key = facet(index, line, field)
      if (!counts.has(key)) counts.set(key, {key, count: 0, files: new Set()})
      const item = counts.get(key)
      item.count++
      item.files.add(line.file)
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || b.files.size - a.files.size ||
      LanternQuery.compare(a.key, b.key))
  }

  function logic(trace) {
    const steps = element("div", "logic", "")
    steps.append(element("strong", "logic-title", "Query decisions"))
    trace.steps.forEach((step, i) => {
      const row = element("div", "logic-step", "")
      row.dataset.value = String(step.value)
      const label = step.op === "leaf" ? trace.clauses[step.clause].name
        : step.op === "NOT" ? "NOT #" + step.left : "#" + step.left + " " + step.op + " #" + step.right
      row.append(element("code", "step-id", "#" + i), element("code", "constraint", label),
                 element("span", "outcome", step.value ? "True" : "False"))
      const clause = trace.clauses[step.clause]
      if (clause && clause.tf && !clause.points) {
        row.append(element("span", "step-note", number(clause.tf) + " on this line · No points for this branch"))
      }
      steps.append(row)
    })
    return steps
  }

  function evidence(trace) {
    const detail = trace.source
    const proof = get("explanation")
    const label = detail.scope?.qualified
    const location = "Line " + number(detail.line) + (label ? "  ·  " + label : "")
    get("match-location").textContent = location
    get("points").textContent = trace.status === "matched" ? "Score " + number(detail.score)
      : trace.status === "excluded" ? "Excluded" : "Unindexed"
    const nodes = [element("code", "plan", trace.plan)]
    for (const item of detail.proof) {
      const entry = element("div", "contribution", "")
      const facts = number(item.tf) + " on this line  ·  " + number(item.df) + " matching lines  ·  " +
        number(item.idf) + " IDF  ·  " + (item.boost / 4) + "×"
      entry.append(element("code", "constraint", LanternQuery.describe(item)),
                   element("strong", "amount", "+" + number(item.points)), element("span", "factors", facts))
      nodes.push(entry)
    }
    if (trace.status === "unindexed") {
      nodes.push(element("p", "muted", "This line has no searchable words."))
    } else {
      if (!detail.proof.length && trace.status === "matched") {
        nodes.push(element("p", "muted", "The query accepted this line without scoring any words."))
      }
      nodes.push(logic(trace))
    }
    proof.replaceChildren(...nodes)
    const panel = get("evidence")
    panel.hidden = false
    panel.scrollTop = 0
  }

  function card(detail, selected, action) {
    const button = element("button", "result", "")
    button.type = "button"
    button.setAttribute("aria-current", selected ? "true" : "false")
    const path = element("span", "hit-path", detail.path)
    path.dir = "auto"
    path.title = detail.path
    const header = element("span", "hit-header", "")
    header.append(path, element("span", "line-number", "L" + detail.line))
    const body = element("span", "match-text", "")
    const marks = detail.spans.map(([start, end]) => [start - detail.offset, end - detail.offset])
    paint(body, detail.snippet, marks)
    if (detail.offset > 0) body.prepend("…")
    if (detail.offset + new TextEncoder().encode(detail.snippet).length < detail.bytes) body.append("…")
    const footer = element("span", "hit-footer", "")
    const tag = detail.scope?.qualified || (detail.fenced ? "Fenced code" : "Text")
    footer.append(element("span", "hit-scope", tag), element("span", "hit-score", number(detail.score) + " pts"))
    button.append(header, body, footer)
    button.addEventListener("click", action)
    return button
  }

  function samples(index) {
    const samples = []
    const keys = []
    const before = (a, b) => !b || index.terms.get(a).length > index.terms.get(b).length ||
      (index.terms.get(a).length === index.terms.get(b).length && LanternQuery.compare(a, b) < 0)
    for (const word of index.terms.keys()) {
      if (word.length < 4 || word.length > 18 || /[\u0080-\u009f\u2028\u2029]/.test(word)) continue
      if (before(word, keys[0])) {
        if (keys.length) keys[1] = keys[0]
        keys[0] = word
      } else if (before(word, keys[1])) keys[1] = word
    }
    if (keys.length) samples.push(keys[0])
    if (keys.length > 1) samples.push(keys[0] + " OR " + keys[1])
    const fn = index.scopes.find(item => item.kind === "fn")
    if (fn) samples.push("def:" + fn.name)
    const release = index.scopes.find(item => item.kind === "release")
    if (release) samples.push("version:" + release.version)
    return [...samples, "*"]
  }

  function mount(index, source) {
    const field = get("query")
    const list = get("match-list")
    const tab = get("matches-tab")
    const group = get("group")
    const dimension = get("group-by")
    dimension.value = document.body.dataset.group || "path"
    const filter = get("group-filter")
    const order = get("order")
    const error = get("query-error")
    const guide = get("guide")
    let result, chosen = -1, start = 0, subset = [], buckets = [], visible = [], keys = null

    source.onInspect((file, line, expand) => {
      if (!result) return []
      const trace = result.inspect(file.id, line, true)
      evidence(trace)
      if (expand) get("evidence").open = true
      for (const [pos, item] of [...list.children].entries()) {
        const match = subset[start + pos]
        if (!match) continue
        const indexed = index.rows[match.row]
        const current = indexed.file === file.id && indexed.number === line
        if (current) chosen = start + pos
        item.setAttribute("aria-current", String(current))
      }
      return trace.marks ?? []
    })

    function select(i, focus = false) {
      if (i < 0 || i >= subset.length) return
      chosen = i
      if (source.state.mode !== "matches") source.switchList("matches")
      if (chosen < start || chosen >= start + pageSize) {
        start = Math.floor(chosen / pageSize) * pageSize
        renderPage()
      }
      const hit = subset[chosen]
      const line = index.rows[hit.row]
      source.open(line.file, line.number, result.marks(hit))
      evidence(result.inspect(line.file, line.number))
      source.reveal()
      for (const [pos, item] of [...list.children].entries()) {
        item.setAttribute("aria-current", String(pos + start === chosen))
      }
      const current = list.children[chosen - start]
      if (focus) current?.focus({preventScroll: true})
      if (current) current.scrollIntoView({block: "nearest"})
    }

    function renderPage() {
      const end = Math.min(start + pageSize, subset.length)
      const entries = subset.slice(start, end).map((hit, i) => {
        const pos = start + i
        return card(result.explain(hit), pos === chosen, () => select(pos))
      })
      if (!entries.length) {
        const box = element("div", "empty", "")
        const limited = result.hits.length > 0
        box.append(element("h3", "", limited ? "No matching groups" : "No matching lines"),
                   element("p", "", limited ? "Clear the group filter to see every match." : "Try a shorter phrase or clear a filter."))
        const help = element("button", "small", "See query examples")
        help.addEventListener("click", () => guide.showModal())
        box.append(help)
        entries.push(box)
      }
      list.replaceChildren(...entries)
      list.scrollTop = 0
      get("older").disabled = start === 0
      get("newer").disabled = end >= subset.length
      get("page-counter").textContent = end ? number(start + 1) + "–" + number(end) + " of " + number(subset.length) : "0 lines"
    }

    function page(position) {
      start = position
      chosen = -1
      renderPage()
      if (subset.length) select(start)
      else if (source.state.file) source.open(source.state.file.id, source.state.line, [])
      document.body.dataset.panel = "files"
    }

    function apply() {
      const bucket = visible[Number(group.value)]
      const selected = bucket ? new Set([bucket.key]) : keys
      subset = selected ? result.hits.filter(hit => selected.has(facet(index, index.rows[hit.row], dimension.value)))
        : result.hits.slice()
      if (order.value === "location") subset.sort((a, b) => a.row - b.row)
      const files = new Set()
      for (const hit of subset) files.add(index.rows[hit.row].file)
      get("result-count").textContent = number(subset.length) + (subset.length === 1 ? " line" : " lines") +
        " in " + number(files.size) + (files.size === 1 ? " file" : " files")
      page(0)
    }

    function filterGroups() {
      const phrase = filter.value.toLowerCase()
      visible = phrase ? buckets.filter(item => (item.key || "Unclassified").toLowerCase().includes(phrase)) : buckets
      if (phrase) {
        const exact = visible.findIndex(item => item.key === filter.value)
        if (exact > 0) visible.unshift(visible.splice(exact, 1)[0])
      }
      keys = phrase ? new Set(visible.map(item => item.key)) : null
      const label = phrase ? "Matching groups" : "All groups"
      const entries = [new Option(label + " (" + number(visible.length) + ")", "-1")]
      for (const [i, item] of visible.slice(0, 512).entries()) {
        entries.push(new Option((item.key || "Unclassified") + " · " + number(item.count), String(i)))
      }
      if (visible.length > 512) {
        const more = new Option("Filter names to reach " + number(visible.length - 512) + " more")
        more.disabled = true
        entries.push(more)
      }
      group.replaceChildren(...entries)
      group.disabled = visible.length === 0
      apply()
    }

    function regroup() {
      buckets = groups(index, result.hits, dimension.value)
      filter.hidden = buckets.length <= 32
      filter.placeholder = "Filter " + number(buckets.length) + " group names"
      filter.value = ""
      filterGroups()
    }

    function clear() {
      field.value = ""
      field.removeAttribute("aria-invalid")
      error.hidden = true
      tab.hidden = true
      result = null
      chosen = -1
      subset = []
      buckets = []
      visible = []
      keys = null
      list.replaceChildren()
      source.switchList("files", false)
      if (source.state.file) source.open(source.state.file.id, source.state.line)
    }

    function run() {
      const text = field.value
      if (!text.trim()) { clear(); return }
      try {
        result = LanternSearch.search(index, text)
      } catch (problem) {
        field.setAttribute("aria-invalid", "true")
        error.hidden = false
        error.textContent = problem.message
        if (result) error.append(" · Previous matches are still shown.")
        field.focus()
        if (Number.isInteger(problem.at)) {
          const chars = new TextDecoder().decode(new TextEncoder().encode(text).slice(0, problem.at)).length
          field.setSelectionRange(chars, Math.min(text.length, chars + 1))
        }
        return
      }
      field.removeAttribute("aria-invalid")
      error.hidden = true
      tab.hidden = false
      get("match-count").textContent = number(result.hits.length)
      source.switchList("matches")
      regroup()
    }

    for (const kind of ["def", "ref"]) {
      get("show-" + kind + "s").addEventListener("click", () => {
        field.value = kind + ":" + JSON.stringify(get("symbol-name").value)
        run()
      })
    }

    tab.addEventListener("click", () => {
      source.switchList("matches")
      if (chosen >= 0) select(chosen)
      document.body.dataset.panel = "files"
    })
    order.addEventListener("change", apply)
    dimension.addEventListener("change", regroup)
    group.addEventListener("change", apply)
    filter.addEventListener("input", filterGroups)
    filter.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault()
        filter.value = ""
        filterGroups()
      } else if (event.key === "Enter" && subset.length) {
        event.preventDefault()
        select(0, true)
      }
    })
    get("older").addEventListener("click", () => page(Math.max(0, start - pageSize)))
    get("newer").addEventListener("click", () => page(start + pageSize))
    get("find").addEventListener("submit", event => {
      event.preventDefault()
      run()
      if (error.hidden) field.blur()
    })
    field.addEventListener("input", () => {
      if (!field.value) clear()
    })
    field.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); clear() }
      if (event.key === "ArrowDown" && subset.length) {
        event.preventDefault()
        select(chosen < 0 ? 0 : chosen, true)
      }
    })
    get("help-open").addEventListener("click", () => guide.showModal())
    get("help-close").addEventListener("click", () => guide.close())
    for (const text of samples(index)) {
      const sample = element("button", "small", text)
      sample.type = "button"
      sample.addEventListener("click", () => { guide.close(); field.value = text; run() })
      get("sample-queries").append(sample)
    }
    document.addEventListener("keydown", event => {
      if (guide.open || event.altKey || event.metaKey || event.ctrlKey ||
          event.target.matches("input, textarea, select")) return
      if (event.key === "/") {
        event.preventDefault()
        field.focus()
        field.select()
      }
      if (event.key === "?") guide.showModal()
      if (event.key === "g" && source.state.file) {
        document.body.dataset.panel = "source"
        get("go-line").focus()
        get("go-line").select()
      }
      if (event.key === "j" || event.key === "ArrowDown" && list.contains(event.target)) {
        event.preventDefault()
        select(chosen + 1, true)
      }
      if (event.key === "k" || event.key === "ArrowUp" && list.contains(event.target)) {
        event.preventDefault()
        select(chosen - 1, true)
      }
    })
    if (index.initial) {
      field.value = index.initial
      run()
    }
  }

  return {mount, groups}
})()
