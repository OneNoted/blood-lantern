import {digits, element, paint, placed} from "./text.js"

const get = id => document.getElementById(id)
const BEFORE = 60
const BATCH = 160

const spelled = name => name.replace(/^text=/, "").replace(/^prefix="(.*)"$/, "$1*").replace(/^(\w+)="([^" ]+)"$/, "$1:$2").replace("=", ":")

export class Pane {
  #ask
  #open
  #run
  #files = new Map()
  #origin = null
  #path = ""
  #line = 0
  #first = 0
  #last = 0
  #asked = false
  #marks = new Map()
  #turn = 0
  #loading = false

  constructor({ask, open, run}) {
    this.#ask = ask
    this.#open = open
    this.#run = run
    const lines = get("lines")
    lines.addEventListener("scroll", () => this.#extend())
    lines.addEventListener("click", event => {
      const number = event.target.closest("button.number")
      if (number) this.#judge(Number(number.textContent))
    })
    lines.addEventListener("keydown", event => {
      const step = {ArrowDown: 1, ArrowUp: -1}[event.key]
      if (!step || !event.target.matches(".number")) return
      event.preventDefault()
      const next = lines.querySelector(`[data-line="${this.#line + step}"] .number`)
      if (!next) return
      this.#judge(this.#line + step)
      next.focus()
    })
  }

  furnish(files, origin) {
    this.#files = new Map(files.map(file => [file.path, file.lines]))
    this.#origin = origin
    this.#path = ""
  }

  clear(text) {
    this.#turn++
    this.#path = ""
    get("place").textContent = ""
    get("origin").hidden = true
    get("why").replaceChildren()
    get("lines").replaceChildren(element("p", "", text))
  }

  async show(path, line, asked) {
    const turn = ++this.#turn
    const from = Math.max(1, line - BEFORE)
    const seen = await this.#ask("look", {path, line, from, count: BATCH, asked})
    if (turn !== this.#turn) return
    this.#path = path
    this.#asked = asked
    this.#marks = new Map(seen.marks)
    this.#first = from
    this.#last = from + seen.rows.length - 1
    get("lines").replaceChildren(...seen.rows.length ? seen.rows.map(row => this.#row(row)) : [element("p", "", "This file is empty.")])
    this.#choose(line, seen)
    const row = get("lines").querySelector(".on")
    if (row) get("lines").scrollTop = row.offsetTop - Math.min(100, get("lines").clientHeight * 0.3)
  }

  async #judge(line) {
    const turn = this.#turn
    const seen = await this.#ask("judge", {path: this.#path, line, asked: this.#asked})
    if (turn === this.#turn) this.#choose(line, seen)
  }

  #choose(line, {trace, names}) {
    const lines = get("lines")
    lines.querySelector(".on")?.classList.remove("on")
    lines.querySelector(`[data-line="${line}"]`)?.classList.add("on")
    for (const number of lines.querySelectorAll(".number")) number.tabIndex = Number(number.textContent) === line ? 0 : -1
    this.#line = line
    get("place").replaceChildren(...placed(this.#path, line).childNodes)
    get("origin").hidden = !this.#origin
    if (this.#origin) get("origin").href = this.#origin(this.#path, line)
    const why = get("why")
    why.replaceChildren()
    if (trace) why.append(...this.#reasons(trace))
    const known = names.filter(({name, definitions, references}) => definitions.count && references.count && name.length < 40).slice(0, 4)
    if (known.length) {
      const follow = element("span", "names", "Follow ")
      for (const {name, definitions, references} of known) {
        const button = element("button", "", name)
        button.type = "button"
        button.title = `Declared ${digits(definitions.count)}×, used ${digits(references.count)}×`
        button.addEventListener("click", () => this.#run("symbol:" + (/^\w+$/.test(name) ? name : JSON.stringify(name))))
        follow.append(button, " ")
      }
      why.append(follow)
    }
  }

  #reasons({status, source, clauses, lines}) {
    if (status === "unindexed") return ["This line has no words."]
    if (status === "matched") {
      if (!source.proof.length) return ["This line matches."]
      const parts = source.proof.map(({name, count, lines: common, points}) => {
        const often = count > 1 ? ` ${count} times here,` : ""
        return element("span", "fact", `${spelled(name)}${source.proof.length > 1 ? " +" + digits(points) : ""}:${often} on ${digits(common)} of ${digits(lines)} lines`)
      })
      return [element("strong", "", "Score " + digits(source.score)), ...parts]
    }
    return [element("strong", "", "Not a match"), ...clauses.map(({name, present}) =>
      element("span", present ? "fact" : "fact lacking", (present ? "has " : "lacks ") + spelled(name)))]
  }

  #row({line, text}) {
    const row = element("div", "row")
    const number = element("button", "number", String(line))
    const code = element("code")
    row.dataset.line = line
    number.type = "button"
    number.tabIndex = -1
    number.setAttribute("aria-label", `Line ${line}, explain`)
    paint(code, text, this.#marks.get(line) ?? [])
    row.append(number, code)
    return row
  }

  async #extend() {
    const lines = get("lines")
    if (this.#loading || !this.#path) return
    const up = lines.scrollTop < 300 && this.#first > 1
    const down = lines.scrollTop + lines.clientHeight > lines.scrollHeight - 300 && this.#last < (this.#files.get(this.#path) ?? 0)
    if (!up && !down) return
    this.#loading = true
    const turn = this.#turn
    const from = up ? Math.max(1, this.#first - BATCH) : this.#last + 1
    const rows = await this.#ask("rows", {path: this.#path, from, count: up ? this.#first - from : BATCH})
    if (turn === this.#turn && rows.length) {
      const nodes = rows.map(row => this.#row(row))
      if (up) {
        const before = lines.scrollHeight
        lines.prepend(...nodes)
        lines.scrollTop += lines.scrollHeight - before
        this.#first = from
      } else {
        lines.append(...nodes)
        this.#last = from + rows.length - 1
      }
    }
    this.#loading = false
  }
}
