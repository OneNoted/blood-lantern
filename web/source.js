const get = id => document.getElementById(id)
const number = n => n.toLocaleString("en-US")
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function element(tag, className, text) {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

function paint(node, text, spans) {
  if (!spans.length) {
    node.textContent = text
    return
  }
  const raw = encoder.encode(text)
  let at = 0
  for (const {start, end} of spans) {
    node.append(decoder.decode(raw.subarray(at, start)))
    node.append(element("mark", "", decoder.decode(raw.subarray(start, end))))
    at = end
  }
  node.append(decoder.decode(raw.subarray(at)))
}

class SourceView {
  static #batch = 96
  static #listed = 80

  constructor(engine, overview) {
    this.engine = engine
    this.files = overview.files
    this.outline = overview.outline
    this.byPath = new Map(overview.files.map(file => [file.path, file]))
    this.mode = "files"
    this.file = null
    this.line = 1
    this.start = 1
    this.shown = SourceView.#listed
    this.spans = []
    this.names = []
    this.inspect = () => []
    this.#listen()
    if (this.files.length) this.open(this.files[0].path, 1)
    else {
      this.#showList()
      this.#showLines()
    }
  }

  open(path, target, spans = null, keepPage = false) {
    const file = this.byPath.get(path)
    const line = Math.max(1, Math.min(file.lines, Math.trunc(target) || 1))
    const changed = file !== this.file
    this.file = file
    this.line = line
    if (changed || !keepPage || line < this.start || line >= this.start + SourceView.#batch) {
      this.start = Math.floor((line - 1) / SourceView.#batch) * SourceView.#batch + 1
    }
    document.body.dataset.panel = "source"
    get("evidence").hidden = true
    this.spans = spans ?? (file.lines ? this.inspect(path, line, keepPage) : [])
    this.#showNames()
    this.#showLines()
    if (this.mode !== "matches" && (changed || this.mode === "outline")) this.#showList()
  }

  switchList(mode, focus = true) {
    const matches = mode === "matches"
    const filter = get("file-filter")
    this.mode = mode
    this.shown = SourceView.#listed
    get("matches").hidden = !matches
    get("library-pane").hidden = matches
    get("workspace").classList.toggle("searching", matches)
    get("matches-tab").setAttribute("aria-pressed", String(matches))
    get("files-tab").setAttribute("aria-pressed", String(mode === "files"))
    get("outline-tab").setAttribute("aria-pressed", String(mode === "outline"))
    get("browse-files").textContent = matches ? "Results" : "Files"
    if (matches) return
    filter.value = ""
    filter.placeholder = mode === "files" ? "Filter files" : "Find a name or heading"
    filter.setAttribute("aria-label", filter.placeholder)
    get("library-list").scrollTop = 0
    this.#showList()
    if (focus) filter.focus()
  }

  reveal() {
    const scroll = get("source-scroll")
    const active = scroll.querySelector(".active")
    if (!active || !scroll.clientHeight) return
    const mark = active.querySelector("mark")
    scroll.scrollTop = Math.max(0, (mark ?? active).offsetTop - scroll.clientHeight / 3)
    scroll.scrollLeft = mark && mark.offsetLeft > scroll.clientWidth - 60 ? Math.max(0, mark.offsetLeft - 110) : 0
  }

  #listen() {
    const filter = get("file-filter")
    const go = get("go-line")
    get("files-tab").addEventListener("click", () => this.switchList("files"))
    get("outline-tab").addEventListener("click", () => this.switchList("outline"))
    get("browse-files").addEventListener("click", () => {
      document.body.dataset.panel = "files"
      get(this.mode === "matches" ? "matches-tab" : "file-filter").focus()
    })
    get("wrapping").addEventListener("click", event => {
      event.currentTarget.setAttribute("aria-pressed", String(get("source-scroll").classList.toggle("wrapped")))
      this.#showLines()
    })
    filter.addEventListener("input", () => {
      this.shown = SourceView.#listed
      get("library-list").scrollTop = 0
      this.#showList()
    })
    filter.addEventListener("keydown", event => {
      if (event.key === "Enter") get("library-list").querySelector(".entry")?.click()
    })
    go.addEventListener("keydown", event => {
      if (event.key === "Enter" && this.file) this.open(this.file.path, go.valueAsNumber, null, true)
    })
    get("previous").addEventListener("click", () => this.open(this.file.path, this.start - SourceView.#batch))
    get("next").addEventListener("click", () => this.open(this.file.path, this.start + SourceView.#batch))
    get("evidence").addEventListener("toggle", () => this.reveal())
    get("symbol-name").addEventListener("change", () => this.#showCounts())
  }

  #entries() {
    if (this.mode === "files") return this.files.map(file => {
      const base = file.path.split("/").pop() || file.path
      const detail = file.path.slice(0, file.path.length - base.length) || number(file.lines) + " lines"
      return {name: file.path, label: base, detail, path: file.path, line: 1, selected: file === this.file}
    })
    return this.outline.map(({path, scope}) => ({
      name: scope.qualified, label: scope.qualified, detail: scope.kind + " · " + path + " · " + number(scope.from), path, line: scope.from,
      selected: path === this.file?.path && scope.from === this.line,
    }))
  }

  #showList() {
    const wanted = get("file-filter").value.trim().toLowerCase()
    const entries = this.#entries().filter(entry => entry.name.toLowerCase().includes(wanted))
    const nodes = entries.slice(0, this.shown).map(entry => {
      const button = element("button", "entry", "")
      const title = element("span", "entry-title", entry.label)
      button.type = "button"
      button.title = entry.name
      title.dir = "auto"
      button.setAttribute("aria-current", String(entry.selected))
      button.append(title, element("span", "entry-info", entry.detail))
      button.addEventListener("click", () => this.open(entry.path, entry.line))
      return button
    })
    if (!nodes.length) nodes.push(element("p", "empty", this.mode === "files" ? "No files found." : "No matching declarations or headings."))
    if (entries.length > this.shown) {
      const more = element("button", "small more", "Show more")
      more.type = "button"
      more.addEventListener("click", () => {
        this.shown += SourceView.#listed
        this.#showList()
      })
      nodes.push(more)
    }
    get("library-list").replaceChildren(...nodes)
    get("library-count").textContent = number(entries.length) + (this.mode === "files" ? " files" : " entries")
  }

  #showLines() {
    const {file} = this
    const go = get("go-line")
    const rows = file ? this.engine.text(file.path, this.start, SourceView.#batch) : []
    get("file-path").textContent = file?.path || "Empty collection"
    get("file-meta").textContent = file ? number(file.words) + " words  ·  " + number(file.bytes) + " bytes" : ""
    get("previous").disabled = !file || this.start <= 1
    get("next").disabled = !file || this.start + SourceView.#batch > file.lines
    get("line-total").textContent = "of " + number(file?.lines || 0)
    go.disabled = !file?.lines
    go.max = String(file?.lines || 1)
    go.value = file?.lines ? String(this.line) : ""
    const nodes = rows.map(row => this.#row(row))
    if (!nodes.length) nodes.push(element("p", "empty", file ? "This file is empty." : "There are no files."))
    get("source-lines").replaceChildren(...nodes)
    this.reveal()
  }

  #row({line, text}) {
    const selected = line === this.line
    const row = element("div", selected ? "code-line active" : "code-line", "")
    const gutter = element("button", "gutter", String(line))
    const body = element("span", "line-body", "")
    gutter.type = "button"
    gutter.tabIndex = selected ? 0 : -1
    gutter.title = "Select this line and inspect the active query"
    gutter.setAttribute("aria-label", "Select line " + line)
    gutter.addEventListener("click", () => this.open(this.file.path, line, null, true))
    gutter.addEventListener("keydown", event => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
      event.preventDefault()
      this.open(this.file.path, line + (event.key === "ArrowUp" ? -1 : 1), null, true)
      get("source-scroll").querySelector(".active .gutter")?.focus({preventScroll: true})
    })
    body.dir = "auto"
    paint(body, text, selected ? this.spans : [])
    row.append(gutter, body)
    return row
  }

  #showNames() {
    const {distinct, names} = this.file.lines ? this.engine.links(this.file.path, this.line) : {distinct: 0, names: []}
    const select = get("symbol-name")
    this.names = names
    get("symbol-tools").hidden = !names.length
    if (!names.length) return
    const options = names.map(({name}) => new Option(name, name))
    if (distinct > names.length) {
      const extra = new Option("Showing the first " + names.length + " of " + number(distinct))
      extra.disabled = true
      options.push(extra)
    }
    select.replaceChildren(...options)
    const marked = names.find(item => this.spans.some(({start, end}) => item.start < end && item.end > start))
    if (marked) select.value = marked.name
    this.#showCounts()
  }

  #showCounts() {
    const chosen = this.names[get("symbol-name").selectedIndex]
    if (!chosen) return
    const searchable = !/[\u0000-\u001f]/.test(chosen.name) && encoder.encode(JSON.stringify(chosen.name)).length <= 1020
    for (const [action, sites] of [["def", chosen.definitions], ["ref", chosen.references]]) {
      const button = get("show-" + action + "s")
      get(action + "-count").textContent = number(sites.count)
      button.disabled = !searchable || !sites.count
      button.title = !searchable ? "This name is too long for a query"
        : sites.count ? "First site · " + sites.first.path + " · line " + number(sites.first.line) : "No recorded sites"
    }
  }
}
