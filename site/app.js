import {Town} from "./town.js"
import {Pane} from "./pane.js"
import {digits, element, paint, placed} from "./text.js"

const get = id => document.getElementById(id)
const PAGE = 30
const HOME = "https://github.com/OneNoted/"

const worker = new Worker("worker.js", {type: "module"})
const waiting = new Map()
let asked = 0

worker.onmessage = ({data: {id, answer, problem}}) => {
  const {resolve, reject} = waiting.get(id)
  waiting.delete(id)
  if (problem) reject(Object.assign(new Error(problem.message), {at: problem.at}))
  else resolve(answer)
}
worker.onerror = () => { get("problem").textContent = "The search engine could not be started in this browser." }

const ask = (kind, question = {}) => new Promise((resolve, reject) => {
  waiting.set(++asked, {resolve, reject})
  worker.postMessage({id: asked, ask: kind, ...question})
})

const field = get("query")
const town = new Town(get("town"))
const start = JSON.parse(get("town-data").textContent)
const samples = [...get("tries").querySelectorAll("button")].map(button => button.textContent)
const intro = [...get("about").childNodes]
const pane = new Pane({ask, open: (path, line) => open(path, line), run})

let book = null
let hits = []
let total = 0
let chosen = -1
let busy = false
let again = false

const house = path => path.includes("/") ? path.slice(0, path.indexOf("/")) : "."
const origin = (path, line) => `${HOME}blood-${house(path)}/blob/main/${encodeURI(path.slice(path.indexOf("/") + 1))}#L${line}`

function furnish(opened, houses, title) {
  book = {...opened, title, at: new Map(opened.files.map((file, i) => [file.path, i]))}
  pane.furnish(opened.files, title ? null : origin)
  town.build(houses)
  const names = [new Option("All folders", ""), ...houses.map(({name, label}) => new Option(label ?? name, name))]
  get("tip").hidden = true
  get("project").replaceChildren(...names)
  get("project").hidden = houses.length < 2
}

function housesOf(files, title) {
  const houses = new Map()
  for (const {path} of files) houses.set(house(path), (houses.get(house(path)) ?? 0) + 1)
  return [...houses].map(([name, files]) => name === "." ? {name, files, label: title} : {name, files})
}

function inOrder(files) {
  return files.every(({path}, i) => !i || house(files[i - 1].path) <= house(path))
}

function card(hit, i) {
  const item = element("li")
  const link = element("a")
  link.href = book.title ? "#pane" : origin(hit.path, hit.line)
  const lead = hit.snippet.length - hit.snippet.trimStart().length
  const code = element("code", hit.path.endsWith(".md") ? "prose" : "")
  const shift = hit.offset + lead
  paint(code, hit.snippet.slice(lead), hit.spans.map(({start, end}) => ({start: start - shift, end: end - shift})))
  if (hit.offset) code.prepend("…")
  link.append(code, placed(hit.path, hit.line), element("span", "scope", hit.scope?.qualified ?? ""))
  link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    choose(i, true)
  })
  item.append(link)
  return item
}

function list(from) {
  const cards = hits.slice(from).map((hit, i) => card(hit, from + i))
  if (from) get("hits").append(...cards)
  else get("hits").replaceChildren(...cards)
  get("more")?.parentElement.remove()
  if (hits.length < total) {
    const item = element("li")
    const more = element("button", "", "Show more")
    more.id = "more"
    more.addEventListener("click", async () => {
      const from = hits.length
      more.disabled = true
      hits.push(...await ask("more", {project: get("project").value, skip: from, limit: PAGE}))
      list(from)
      get("hits").children[from]?.firstChild.focus()
    })
    item.append(more)
    get("hits").append(item)
  }
}

async function choose(i, moved = false) {
  if (i < 0 || i >= hits.length) return
  chosen = i
  for (const [at, item] of [...get("hits").children].entries()) {
    if (item.firstChild.tagName !== "A") continue
    if (at === i) item.firstChild.setAttribute("aria-current", "true")
    else item.firstChild.removeAttribute("aria-current")
  }
  if (moved) {
    const list = get("hits")
    const item = list.children[i]
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  }
  await open(hits[i].path, hits[i].line, moved)
}

async function open(path, line, moved = false) {
  town.choose(book.at.get(path))
  await pane.show(path, line, Boolean(field.value.trim()))
  if (moved && matchMedia("(max-width: 860px)").matches) get("pane").scrollIntoView({block: "start"})
}

function remember(query) {
  if (book.title) return
  const address = new URL(location)
  if (query === start.query) address.searchParams.delete("q")
  else address.searchParams.set("q", query)
  try { history.replaceState(null, "", address) } catch { return }
}

let noted = 0
let told = 0
let settled = 0

const UNFINISHED = /\s+(A|AN|O|N|NO|NE|NEA|B|BE|BEF|BEFO|BEFOR)$/
const time = ms => ms < 1 ? "under 1 ms" : Math.round(ms) + " ms"

function explain(problem, query) {
  const box = get("problem")
  field.setAttribute("aria-invalid", String(Boolean(problem)))
  get("tries").hidden = Boolean(problem)
  box.replaceChildren()
  if (!problem) return
  box.append(problem.message[0].toUpperCase() + problem.message.slice(1).replace(/\.$/, "") + ".")
  if (Number.isInteger(problem.at) && query) {
    const at = new TextDecoder().decode(new TextEncoder().encode(query).slice(0, problem.at)).length
    box.append(" ", element("code", "", query.slice(0, at)), element("code", "here", query.slice(at) || " "))
  }
}

async function find(typing = false) {
  if (!book) return
  if (busy) {
    again = true
    return
  }
  busy = true
  clearTimeout(told)
  clearTimeout(settled)
  const whole = field.value.trim()
  const query = typing ? whole.replace(UNFINISHED, "") : whole
  if (query !== whole) settled = setTimeout(find, 700)
  const project = get("project").value
  try {
    if (query) {
      const found = await ask("find", {query, project, skip: 0, limit: PAGE})
      const wanted = project ? found.groups.filter(({value}) => house(value) === project) : found.groups
      hits = found.hits
      total = wanted.reduce((lines, group) => lines + group.lines, 0)
      explain(null)
      town.light(found.groups.map(({value, lines}) => ({file: book.at.get(value), lines})), project)
      get("found").textContent = total
        ? `${digits(total)} ${total === 1 ? "line" : "lines"} in ${digits(wanted.length)} ${wanted.length === 1 ? "file" : "files"}, ${time(found.ms)}`
        : `No line matches${project ? " in " + project : ""}`
      list(0)
      get("hits").scrollTop = 0
      if (hits.length) await choose(0)
      else pane.clear("Try fewer words, OR between them, or the beginning of a word and a star, such as lam*")
      clearTimeout(noted)
      noted = setTimeout(remember, 500, query)
    } else {
      hits = []
      total = 0
      explain(null)
      town.light([])
      town.choose(-1)
      get("found").textContent = `${digits(book.totals.lines)} lines in ${digits(book.files.length)} files`
      list(0)
      pane.clear("Type a word, or press a window to read its file.")
    }
  } catch (problem) {
    told = setTimeout(explain, 350, problem, query)
  }
  busy = false
  if (again) {
    again = false
    find(typing)
  }
}

function run(query) {
  field.value = query
  get("project").value = ""
  find()
}

function offer(queries) {
  get("tries").replaceChildren("Try ", ...queries.flatMap(query => {
    const button = element("button", "", query)
    button.type = "button"
    button.dataset.query = query
    return [button, " "]
  }))
}

async function openFolder(files, title) {
  if (!files.length) return
  const before = get("found").textContent
  get("found").textContent = `Reading ${digits(files.length)} files`
  document.body.classList.add("reading")
  try {
    const opened = await ask("folder", {files})
    if (!inOrder(opened.files)) opened.files.sort((a, b) => house(a.path) < house(b.path) ? -1 : 1)
    furnish(opened, housesOf(opened.files, title), title)
    const {totals, ms, skipped, full} = opened
    get("about").textContent = `${digits(totals.lines)} ${totals.lines === 1 ? "line" : "lines"} from “${title}”, indexed in ${time(ms)}. They stay in this tab.`
    get("yours-text").textContent = full ? "There was more than one search can hold, so some files were left out."
      : skipped ? `Left out ${digits(skipped)} ${skipped === 1 ? "file" : "files"}: hidden, built, or not text.` : ""
    get("yours").hidden = false
    const own = opened.samples.filter(query => query !== "*")
    offer(own)
    run(own[0] ?? "*")
    field.focus()
    field.select()
  } catch (problem) {
    get("found").textContent = before
    explain(problem)
  }
  document.body.classList.remove("reading")
}

function comeHome(opened) {
  furnish(opened, start.houses, "")
  get("about").replaceChildren(...intro)
  get("yours").hidden = true
  offer(samples)
}

async function dropped(items) {
  const files = []
  const visit = async (entry, prefix) => {
    if (entry.isFile) {
      files.push({path: prefix + entry.name, file: await new Promise((resolve, reject) => entry.file(resolve, reject))})
      return
    }
    if (/^(\.|node_modules$|target$|build$|dist$)/.test(entry.name)) return
    const reader = entry.createReader()
    for (;;) {
      const some = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
      if (!some.length) break
      for (const inner of some) await visit(inner, prefix + entry.name + "/")
    }
  }
  const entries = [...items].map(item => item.webkitGetAsEntry?.()).filter(Boolean)
  for (const entry of entries) await visit(entry, "")
  const root = entries.length === 1 && entries[0].isDirectory ? entries[0].name : ""
  openFolder(files.map(({path, file}) => ({path: root ? path.slice(root.length + 1) : path, file})), root || "your files")
}

field.addEventListener("input", () => find(true))
field.addEventListener("keydown", event => {
  const step = {ArrowDown: 1, ArrowUp: -1}[event.key]
  if (!step || event.isComposing) return
  event.preventDefault()
  choose(chosen + step, true)
})
get("find").addEventListener("submit", event => {
  event.preventDefault()
  find()
})
get("project").addEventListener("change", () => find())
document.addEventListener("click", event => {
  const button = event.target.closest("button[data-query]")
  if (!button) return
  run(button.dataset.query)
  if (button.closest("table")) document.querySelector(".sky").scrollIntoView({block: "start"})
})
document.addEventListener("keydown", event => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.target.matches("input, select, textarea")) return
  event.preventDefault()
  field.focus()
  field.select()
})

const folder = get("folder")
if (!("webkitdirectory" in folder)) get("open-label").textContent = "Open your own files"
folder.addEventListener("change", () => {
  const files = [...folder.files]
  const root = files[0]?.webkitRelativePath.split("/")[0]
  openFolder(files.map(file => ({path: root ? file.webkitRelativePath.slice(root.length + 1) : file.name, file})), root || "your files")
  folder.value = ""
})
get("return").addEventListener("click", async () => {
  comeHome(await ask("collection"))
  run(start.query)
})
document.addEventListener("dragover", event => {
  if (!event.dataTransfer.types.includes("Files")) return
  event.preventDefault()
  document.body.classList.add("over")
})
document.addEventListener("dragleave", event => { if (!event.relatedTarget) document.body.classList.remove("over") })
document.addEventListener("drop", event => {
  if (!event.dataTransfer.types.includes("Files")) return
  event.preventDefault()
  document.body.classList.remove("over")
  dropped(event.dataTransfer.items)
})

get("save").addEventListener("click", async () => {
  const title = book.title || "The Blood programs"
  get("save").disabled = true
  const link = element("a")
  link.href = URL.createObjectURL(await ask("save", {title, query: field.value.trim()}))
  link.download = title.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") + "-search.html"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  get("save").disabled = false
})

const canvas = get("town")
const tip = get("tip")
const spot = event => town.at(event.offsetX, event.offsetY)

canvas.addEventListener("pointermove", event => {
  const found = spot(event)
  canvas.classList.toggle("over-house", Boolean(found))
  tip.hidden = !found
  if (!found) return
  const file = book?.files[found.file]
  const name = found.house.label ?? found.house.name
  const about = found.house.about ? `${name}, ${found.house.about}` : name
  tip.textContent = file ? file.path : `${about}: ${digits(found.house.files)} ${found.house.files === 1 ? "file" : "files"}`
  const width = canvas.clientWidth
  tip.style.left = Math.min(width - tip.offsetWidth - 4, Math.max(4, event.offsetX - tip.offsetWidth / 2)) + "px"
  tip.style.top = Math.max(0, event.offsetY - 40) + "px"
})
canvas.addEventListener("pointerleave", () => { tip.hidden = true })
canvas.addEventListener("click", async event => {
  const found = spot(event)
  if (!found || !book) return
  const file = book.files[found.file]
  if (file) {
    const best = field.value.trim() && await ask("best", {path: file.path}).catch(() => null)
    chosen = -1
    get("hits").querySelector("[aria-current]")?.removeAttribute("aria-current")
    await open(file.path, best ? best.line : 1, true)
  } else {
    get("project").value = get("project").value === found.house.name ? "" : found.house.name
    find()
  }
})

document.documentElement.classList.add("ready")
town.build(start.houses)
town.light(start.lit)
const wanted = new URL(location).searchParams.get("q")
if (wanted) field.value = wanted
try {
  furnish(await ask("collection"), start.houses, "")
  await find()
} catch (problem) {
  explain(problem)
}
