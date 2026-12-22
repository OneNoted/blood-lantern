"use strict"

const LanternSource = (() => {
  const get = id => document.getElementById(id)
  const number = n => n.toLocaleString("en-US")
  const decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})
  const encoder = new TextEncoder()

  function element(tag, className, text) {
    const node = document.createElement(tag)
    node.className = className
    node.textContent = text
    return node
  }

  function paint(node, text, spans) {
    if (!spans?.length) {
      node.textContent = text
      return
    }
    const raw = encoder.encode(text)
    let pos = 0
    for (const [start, end] of spans) {
      if (start < pos || end <= start || end > raw.length) continue
      node.append(decoder.decode(raw.subarray(pos, start)))
      node.append(element("mark", "", decoder.decode(raw.subarray(start, end))))
      pos = end
    }
    node.append(decoder.decode(raw.subarray(pos)))
  }

  function mount(index) {
    const list = get("library-list")
    const filter = get("file-filter")
    const scroll = get("source-scroll")
    const go = get("go-line")
    const batch = 96
    let inspect
    const state = {file: null, line: 1, start: 1, mode: "files", take: 80, spans: []}

    function entry(label, detail, selected, action) {
      const button = element("button", "entry", "")
      button.type = "button"
      button.setAttribute("aria-current", selected ? "true" : "false")
      const title = element("span", "entry-title", label)
      title.dir = "auto"
      button.append(title, element("span", "entry-info", detail))
      button.addEventListener("click", action)
      return button
    }

    function library() {
      const files = state.mode === "files"
      const input = filter.value.trim().toLowerCase()
      const nodes = []
      const items = files ? index.files : index.scopes
      let total = 0
      for (const item of items) {
        const label = files ? item.path : item.qualified
        if (!label.toLowerCase().includes(input)) continue
        total++
        if (total > state.take) continue
        if (files) {
          const base = label.split("/").pop() || label
          const folder = label.slice(0, label.length - base.length)
          const detail = folder || number(item.lines) + " lines"
          const button = entry(base, detail, item === state.file, () => open(item.id, 1))
          button.title = label
          nodes.push(button)
        } else {
          const file = index.files[item.file]
          const selected = file === state.file && state.line === item.first
          const detail = item.kind + " · " + file.path + " · " + number(item.first)
          nodes.push(entry(label, detail, selected, () => open(item.file, item.first)))
        }
      }
      if (!nodes.length) nodes.push(element("p", "empty", files ? "No files found." : "No matching declarations or headings."))
      if (total > state.take) {
        const more = element("button", "small more", "Show more")
        more.type = "button"
        more.addEventListener("click", () => { state.take += 80; library() })
        nodes.push(more)
      }
      list.replaceChildren(...nodes)
      get("library-count").textContent = number(total) + (files ? " files" : " entries")
    }

    function switchList(mode, focus = true) {
      state.mode = mode
      const matches = mode === "matches"
      get("matches").hidden = !matches
      get("library-pane").hidden = matches
      get("workspace").classList.toggle("searching", matches)
      get("matches-tab").setAttribute("aria-pressed", String(matches))
      get("browse-files").textContent = matches ? "Results" : "Files"
      state.take = 80
      const files = mode === "files"
      get("files-tab").setAttribute("aria-pressed", String(files))
      get("outline-tab").setAttribute("aria-pressed", String(mode === "outline"))
      if (matches) return
      filter.value = ""
      filter.placeholder = files ? "Filter files" : "Find a name or heading"
      filter.setAttribute("aria-label", filter.placeholder)
      list.scrollTop = 0
      library()
      if (focus) filter.focus()
    }

    function showPage() {
      const file = state.file
      const content = get("source-lines")
      const lines = file ? LanternReader.sourceLines(file, state.start, batch) : []
      get("file-path").textContent = file?.path || "Empty collection"
      get("file-meta").textContent = file ? number(file.words) + " words  ·  " + number(file.raw.length) + " bytes" : ""
      get("previous").disabled = !file || state.start <= 1
      get("next").disabled = !file || state.start + batch > file.lines
      go.disabled = !file?.lines
      go.max = String(file?.lines || 1)
      go.value = file?.lines ? String(state.line) : ""
      get("line-total").textContent = "of " + number(file?.lines || 0)
      const nodes = lines.map(line => {
        const selected = line.number === state.line
        const row = element("div", selected ? "code-line active" : "code-line", "")
        const counter = element("button", "gutter", String(line.number))
        counter.type = "button"
        counter.setAttribute("aria-label", "Select line " + line.number)
        counter.tabIndex = selected ? 0 : -1
        counter.title = "Select this line and inspect the active query"
        counter.addEventListener("click", () => open(file.id, line.number, null, true))
        counter.addEventListener("keydown", event => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
          event.preventDefault()
          const target = line.number + (event.key === "ArrowUp" ? -1 : 1)
          open(file.id, target, null, true)
          scroll.querySelector(".active .gutter")?.focus({preventScroll: true})
        })
        const body = element("span", "line-body", "")
        body.dir = "auto"
        paint(body, line.text, selected ? state.spans : [])
        row.append(counter, body)
        return row
      })
      if (!nodes.length) nodes.push(element("p", "empty", file ? "This file is empty." : "This snapshot has no files."))
      content.replaceChildren(...nodes)
      reveal()
    }

    function reveal() {
      const active = scroll.querySelector(".active")
      if (!active || !scroll.clientHeight) return
      const mark = active.querySelector("mark")
      const target = mark || active
      scroll.scrollTop = Math.max(0, target.offsetTop - scroll.clientHeight / 3)
      scroll.scrollLeft = mark && mark.offsetLeft > scroll.clientWidth - 60 ? Math.max(0, mark.offsetLeft - 110) : 0
    }

    const names = get("symbol-name")
    let symbols = []

    function symbolCounts() {
      const symbol = symbols[names.selectedIndex]
      if (!symbol) return
      const searchable = !/[\u0000-\u001f]/.test(symbol.name) && encoder.encode(JSON.stringify(symbol.name)).length <= 1020
      for (const [action, sites] of [["def", symbol.definitions], ["ref", symbol.references]]) {
        const button = get("show-" + action + "s")
        get(action + "-count").textContent = number(sites.count)
        button.disabled = !searchable || !sites.count
        button.title = !searchable ? "This name exceeds the query limits"
          : sites.count ? "First site · " + sites.path + " · line " + number(sites.line) : "No recorded sites"
      }
    }

    function symbolTools() {
      const report = LanternSearch.links(index, state.file.id, state.line)
      const panel = get("symbol-tools")
      symbols = report.symbols
      panel.hidden = !symbols.length
      if (panel.hidden) return
      const entries = symbols.map(item => new Option(item.name, item.name))
      if (report.distinct > symbols.length) {
        const extra = new Option("Showing the first " + symbols.length + " of " + number(report.distinct))
        extra.disabled = true
        entries.push(extra)
      }
      names.replaceChildren(...entries)
      const match = symbols.find(item => state.spans.some(([a, b]) => item.start < b && item.end > a))
      if (match) names.value = match.name
      symbolCounts()
    }

    names.addEventListener("change", symbolCounts)

    function open(id, target, spans = null, keepPage = false) {
      const file = index.files[id]
      if (!file) return
      const line = Math.max(1, Math.min(file.lines, Math.trunc(target) || 1))
      const changed = file !== state.file
      state.file = file
      state.line = line
      if (changed || !keepPage || line < state.start || line >= state.start + batch) {
        state.start = Math.floor((line - 1) / batch) * batch + 1
      }
      document.body.dataset.panel = "source"
      get("evidence").hidden = true
      state.spans = spans ?? (file.lines && inspect ? inspect(file, line, keepPage) : [])
      symbolTools()
      showPage()
      if (state.mode !== "matches" && (changed || state.mode === "outline")) library()
    }

    function browse() {
      document.body.dataset.panel = "files"
      if (state.mode === "matches") get("matches-tab").focus()
      else filter.focus()
    }

    get("files-tab").addEventListener("click", () => switchList("files"))
    get("outline-tab").addEventListener("click", () => switchList("outline"))
    get("browse-files").addEventListener("click", browse)
    get("wrapping").addEventListener("click", event => {
      event.currentTarget.setAttribute("aria-pressed", String(scroll.classList.toggle("wrapped")))
      showPage()
    })
    filter.addEventListener("input", () => { state.take = 80; list.scrollTop = 0; library() })
    filter.addEventListener("keydown", event => {
      if (event.key === "Enter") list.querySelector(".entry")?.click()
    })
    go.addEventListener("keydown", event => {
      if (event.key === "Enter" && state.file) open(state.file.id, go.valueAsNumber, null, true)
    })
    get("previous").addEventListener("click", () => open(state.file.id, state.start - batch))
    get("next").addEventListener("click", () => open(state.file.id, state.start + batch))
    if (index.files.length) open(0, 1)
    else { library(); showPage() }
    get("evidence").addEventListener("toggle", reveal)
    return {open, browse, state, switchList, reveal, onInspect(handler) { inspect = handler }}
  }

  return {mount, paint, element, number}
})()
