function logic(trace) {
  const steps = element("div", "logic", "")
  steps.append(element("strong", "logic-title", "Query decisions"))
  trace.steps.forEach((step, i) => {
    const row = element("div", "logic-step", "")
    const clause = trace.clauses[step.clause]
    row.dataset.value = String(step.value)
    row.append(element("code", "step-id", "#" + i), element("code", "constraint", step.text),
               element("span", "outcome", step.value ? "True" : "False"))
    if (clause?.count && !clause.points) {
      row.append(element("span", "step-note", number(clause.count) + " on this line · No points for this branch"))
    }
    steps.append(row)
  })
  return steps
}

function showEvidence(trace) {
  const {source, status} = trace
  const nodes = [element("code", "plan", trace.plan)]
  for (const part of source.proof) {
    const entry = element("div", "contribution", "")
    const facts = [number(part.count) + " on this line", number(part.lines) + " matching lines", number(part.rarity) + " IDF", part.boost / 4 + "×"]
    entry.append(element("code", "constraint", part.name), element("strong", "amount", "+" + number(part.points)),
                 element("span", "factors", facts.join("  ·  ")))
    nodes.push(entry)
  }
  if (status === "unindexed") nodes.push(element("p", "muted", "This line has no searchable words."))
  else {
    if (!source.proof.length && status === "matched") {
      nodes.push(element("p", "muted", "The query accepted this line without scoring any words."))
    }
    nodes.push(logic(trace))
  }
  get("match-location").textContent = "Line " + number(source.line) + (source.scope ? "  ·  " + source.scope.qualified : "")
  get("points").textContent = {matched: "Score " + number(source.score), excluded: "Excluded", unindexed: "Unindexed"}[status]
  get("explanation").replaceChildren(...nodes)
  get("evidence").hidden = false
  get("evidence").scrollTop = 0
}

function card(hit, action) {
  const button = element("button", "result", "")
  const path = element("span", "hit-path", hit.path)
  const header = element("span", "hit-header", "")
  const body = element("span", "match-text", "")
  const footer = element("span", "hit-footer", "")
  button.type = "button"
  path.dir = "auto"
  path.title = hit.path
  header.append(path, element("span", "line-number", "L" + hit.line))
  paint(body, hit.snippet, hit.spans.map(({start, end}) => ({start: start - hit.offset, end: end - hit.offset})))
  if (hit.offset > 0) body.prepend("…")
  if (hit.offset + encoder.encode(hit.snippet).length < hit.bytes) body.append("…")
  footer.append(element("span", "hit-scope", hit.scope?.qualified || (hit.fenced ? "Fenced code" : "Text")),
                element("span", "hit-score", number(hit.score) + " pts"))
  button.append(header, body, footer)
  button.addEventListener("click", action)
  return button
}

class ResultList {
  static #size = 20
  static #menu = 512

  constructor(engine, source, {samples}, {query, group}) {
    this.engine = engine
    this.source = source
    this.active = false
    this.clearResults()
    get("group-by").value = group
    source.inspect = (path, line, expand) => this.inspect(path, line, expand)
    this.#listen()
    this.#showSamples(samples)
    if (query) this.run(query)
  }

  clearResults() {
    this.start = 0
    this.chosen = -1
    this.page = {total: 0, files: 0, hits: []}
    this.groups = []
    this.listed = []
  }

  inspect(path, line, expand) {
    if (!this.active) return []
    const trace = this.engine.trace(path, line)
    showEvidence(trace)
    if (expand) get("evidence").open = true
    const at = this.page.hits.findIndex(hit => hit.path === path && hit.line === line)
    if (at >= 0) this.chosen = this.start + at
    this.#markCurrent(at)
    return trace.marks
  }

  run(text) {
    const field = get("query")
    const error = get("query-error")
    field.value = text
    if (!text.trim()) {
      this.clear()
      return
    }
    try {
      const {total} = this.engine.search(text)
      get("match-count").textContent = number(total)
    } catch (problem) {
      field.setAttribute("aria-invalid", "true")
      error.hidden = false
      error.textContent = problem.message + (this.active ? " · Previous matches are still shown." : "")
      field.focus()
      if (Number.isInteger(problem.at)) {
        const at = decoder.decode(encoder.encode(text).slice(0, problem.at)).length
        field.setSelectionRange(at, Math.min(text.length, at + 1))
      }
      return
    }
    this.active = true
    field.removeAttribute("aria-invalid")
    error.hidden = true
    get("matches-tab").hidden = false
    this.source.switchList("matches")
    this.#regroup()
  }

  clear() {
    this.active = false
    this.clearResults()
    get("query").value = ""
    get("query").removeAttribute("aria-invalid")
    get("query-error").hidden = true
    get("matches-tab").hidden = true
    get("match-list").replaceChildren()
    this.source.switchList("files", false)
    if (this.source.file) this.source.open(this.source.file.path, this.source.line)
  }

  select(at, focus = false) {
    if (at < 0 || at >= this.page.total) return
    if (this.source.mode !== "matches") this.source.switchList("matches")
    if (at < this.start || at >= this.start + ResultList.#size) this.#load(Math.floor(at / ResultList.#size) * ResultList.#size)
    this.chosen = at
    const hit = this.page.hits[at - this.start]
    const trace = this.engine.trace(hit.path, hit.line)
    this.source.open(hit.path, hit.line, trace.marks)
    showEvidence(trace)
    this.source.reveal()
    this.#markCurrent(at - this.start)
    const current = get("match-list").children[at - this.start]
    if (focus) current.focus({preventScroll: true})
    current.scrollIntoView({block: "nearest"})
  }

  #markCurrent(at) {
    for (const [i, item] of [...get("match-list").children].entries()) item.setAttribute("aria-current", String(i === at))
  }

  #regroup() {
    const {groups, missing} = this.engine.groups(get("group-by").value)
    this.groups = missing ? [...groups, {value: "", lines: missing}].sort((a, b) => b.lines - a.lines) : groups
    const filter = get("group-filter")
    filter.hidden = this.groups.length <= 32
    filter.placeholder = "Filter " + number(this.groups.length) + " group names"
    filter.value = ""
    this.#filterGroups()
  }

  #filterGroups() {
    const typed = get("group-filter").value
    const name = group => group.value || "Unclassified"
    this.listed = this.groups.filter(group => name(group).toLowerCase().includes(typed.toLowerCase()))
    const exact = this.listed.findIndex(group => typed && group.value === typed)
    if (exact > 0) this.listed.unshift(...this.listed.splice(exact, 1))
    const options = [new Option((typed ? "Matching groups" : "All groups") + " (" + number(this.listed.length) + ")", "-1")]
    for (const [i, group] of this.listed.slice(0, ResultList.#menu).entries()) {
      options.push(new Option(name(group) + " · " + number(group.lines), String(i)))
    }
    if (this.listed.length > ResultList.#menu) {
      const more = new Option("Filter names to reach " + number(this.listed.length - ResultList.#menu) + " more")
      more.disabled = true
      options.push(more)
    }
    get("group").replaceChildren(...options)
    get("group").disabled = !this.listed.length
    this.#turnTo(0)
  }

  #load(start) {
    const one = this.listed[get("group").value]
    const groups = one ? [one.value] : get("group-filter").value ? this.listed.map(group => group.value) : null
    this.start = start
    this.page = this.engine.hits({by: get("group-by").value, groups, order: get("order").value, skip: start, limit: ResultList.#size})
    const {total, files, hits} = this.page
    get("result-count").textContent = number(total) + (total === 1 ? " line" : " lines") + " in " + number(files) + (files === 1 ? " file" : " files")
    get("older").disabled = start === 0
    get("newer").disabled = start + hits.length >= total
    get("page-counter").textContent = hits.length ? number(start + 1) + "–" + number(start + hits.length) + " of " + number(total) : "0 lines"
    get("match-list").replaceChildren(...hits.map((hit, i) => card(hit, () => this.select(start + i))))
    get("match-list").scrollTop = 0
    if (!hits.length) get("match-list").append(this.#nothing())
  }

  #nothing() {
    const box = element("div", "empty", "")
    const help = element("button", "small", "See query examples")
    const filtered = this.groups.length > 0
    help.addEventListener("click", () => get("guide").showModal())
    box.append(element("h3", "", filtered ? "No matching groups" : "No matching lines"),
               element("p", "", filtered ? "Clear the group filter to see every match." : "Try a shorter phrase or clear a filter."), help)
    return box
  }

  #turnTo(start) {
    this.chosen = -1
    this.#load(start)
    if (this.page.total) this.select(start)
    else if (this.source.file) this.source.open(this.source.file.path, this.source.line, [])
    document.body.dataset.panel = "files"
  }

  #showSamples(samples) {
    for (const text of samples) {
      const sample = element("button", "small", text)
      sample.type = "button"
      sample.addEventListener("click", () => {
        get("guide").close()
        this.run(text)
      })
      get("sample-queries").append(sample)
    }
  }

  #listen() {
    const field = get("query")
    const filter = get("group-filter")
    for (const kind of ["def", "ref"]) {
      get("show-" + kind + "s").addEventListener("click", () => this.run(kind + ":" + JSON.stringify(get("symbol-name").value)))
    }
    get("matches-tab").addEventListener("click", () => {
      this.source.switchList("matches")
      if (this.chosen >= 0) this.select(this.chosen)
      document.body.dataset.panel = "files"
    })
    get("order").addEventListener("change", () => this.#turnTo(0))
    get("group").addEventListener("change", () => this.#turnTo(0))
    get("group-by").addEventListener("change", () => this.#regroup())
    get("older").addEventListener("click", () => this.#turnTo(Math.max(0, this.start - ResultList.#size)))
    get("newer").addEventListener("click", () => this.#turnTo(this.start + ResultList.#size))
    filter.addEventListener("input", () => this.#filterGroups())
    filter.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault()
        filter.value = ""
        this.#filterGroups()
      } else if (event.key === "Enter" && this.page.total) {
        event.preventDefault()
        this.select(0, true)
      }
    })
    get("find").addEventListener("submit", event => {
      event.preventDefault()
      this.run(field.value)
      if (get("query-error").hidden) field.blur()
    })
    field.addEventListener("input", () => { if (!field.value) this.clear() })
    field.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault()
        this.clear()
      } else if (event.key === "ArrowDown" && this.page.total) {
        event.preventDefault()
        this.select(Math.max(this.chosen, 0), true)
      }
    })
    get("help-open").addEventListener("click", () => get("guide").showModal())
    get("help-close").addEventListener("click", () => get("guide").close())
    document.addEventListener("keydown", event => this.#press(event))
  }

  #press(event) {
    const {key, target} = event
    if (get("guide").open || event.altKey || event.metaKey || event.ctrlKey || target.matches("input, textarea, select")) return
    const listed = get("match-list").contains(target)
    if (key === "/") {
      event.preventDefault()
      get("query").focus()
      get("query").select()
    } else if (key === "?") get("guide").showModal()
    else if (key === "g" && this.source.file) {
      event.preventDefault()
      document.body.dataset.panel = "source"
      get("go-line").focus()
      get("go-line").select()
    } else if (key === "j" || key === "ArrowDown" && listed) {
      event.preventDefault()
      this.select(this.chosen + 1, true)
    } else if (key === "k" || key === "ArrowUp" && listed) {
      event.preventDefault()
      this.select(this.chosen - 1, true)
    }
  }
}
