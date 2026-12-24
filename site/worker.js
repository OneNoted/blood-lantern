import {Lantern} from "./engine.js"

const FILE_BYTES = 4_194_304
const LINE_BYTES = 65_535
const MOST_FILES = 8_192
const MOST_BYTES = 128_000_000
const HIDDEN = /(^|\/)(\.[^/]+|node_modules|target|build|dist|__pycache__)(\/|$)/

const strict = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})
let engine
let sources
let packed

async function fetched(name) {
  const reply = await fetch(name)
  if (!reply.ok) throw new Error(name + " could not be loaded")
  return new Uint8Array(await reply.arrayBuffer())
}

const through = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream))

function index(texts) {
  const start = performance.now()
  sources = texts
  for (;;) {
    try {
      const overview = engine.read(sources)
      return {totals: overview.totals, files: overview.files, samples: overview.samples, ms: performance.now() - start}
    } catch (problem) {
      const kept = sources.filter(({path}) => !problem.message.startsWith(path + ": ") && !problem.message.startsWith(path + " "))
      if (kept.length === sources.length) throw problem
      sources = kept
    }
  }
}

function readable(bytes) {
  let start = 0
  for (let at = 0; at <= bytes.length; at++) {
    if (bytes[at] === 0) return false
    if (at === bytes.length || bytes[at] === 10) {
      if (at - start > LINE_BYTES) return false
      start = at + 1
    }
  }
  return true
}

async function read({path, file}) {
  if (file.size > FILE_BYTES) return null
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    return readable(bytes) ? {path, text: strict.decode(bytes)} : null
  } catch {
    return null
  }
}

const answers = {
  async collection() {
    const [library, bytes] = await Promise.all([engine ? null : fetched("lantern.wasm"), fetched("collection.bin")])
    engine ??= await Lantern.load(library)
    const texts = await through(bytes, new DecompressionStream("deflate")).json()
    const opened = index(texts)
    packed = bytes
    return opened
  },

  async folder({files}) {
    engine ??= await Lantern.load(await fetched("lantern.wasm"))
    const wanted = files.filter(({path}) => !HIDDEN.test(path)).sort((a, b) => a.path < b.path ? -1 : 1)
    const texts = []
    let bytes = 0
    let full = false
    for (let at = 0; at < wanted.length && !full; at += 64) {
      for (const source of await Promise.all(wanted.slice(at, at + 64).map(read))) {
        if (!source) continue
        full = texts.length === MOST_FILES || bytes + source.text.length > MOST_BYTES
        if (full) break
        texts.push(source)
        bytes += source.text.length
      }
    }
    if (!texts.length) throw new Error("There are no text files in this folder.")
    const opened = index(texts)
    packed = null
    return {...opened, full, skipped: files.length - opened.files.length}
  },

  find({query, project, skip, limit}) {
    const start = performance.now()
    const {total} = engine.search(query)
    const {groups} = engine.groups("path")
    const {hits} = engine.hits({by: "project", groups: project ? [project] : null, skip, limit})
    return {total, groups, hits, ms: performance.now() - start}
  },

  more({project, skip, limit}) {
    return engine.hits({by: "project", groups: project ? [project] : null, skip, limit}).hits
  },

  best({path}) { return engine.hits({groups: [path], limit: 1}).hits[0] },

  look({path, line, from, count, asked}) {
    const rows = engine.text(path, from, count)
    if (!rows.length) return {rows, marks: [], trace: null, names: []}
    return {
      rows,
      marks: asked ? engine.hits({groups: [path], limit: 2_000}).hits.map(({line, spans}) => [line, spans]) : [],
      ...answers.judge({path, line, asked}),
    }
  },

  judge({path, line, asked}) {
    return {trace: asked ? engine.trace(path, line) : null, names: engine.links(path, line).names}
  },

  rows({path, from, count}) { return engine.text(path, from, count) },

  async save({title, query}) {
    packed ??= new Uint8Array(await through(JSON.stringify(sources), new CompressionStream("deflate")).arrayBuffer())
    const reader = await fetched("reader.page")
    const data = await new Promise((resolve, reject) => {
      const file = new FileReader()
      file.onload = () => resolve(file.result.slice(file.result.indexOf(",") + 1))
      file.onerror = () => reject(file.error)
      file.readAsDataURL(new Blob([packed]))
    })
    const settings = JSON.stringify({title, query, group: "path"}).replaceAll("<", "\\u003c")
    return new Blob([
      reader, `<script id="settings" type="application/json">${settings}</script>\n`,
      `<script id="sources" type="application/octet-stream">`, data, `</script>\n</body></html>\n`,
    ], {type: "text/html"})
  },
}

let turn = Promise.resolve()

onmessage = ({data: {id, ask, ...question}}) => {
  turn = turn.then(async () => {
    try {
      postMessage({id, answer: await answers[ask](question)})
    } catch (problem) {
      postMessage({id, problem: {message: problem.message, at: problem.at ?? null}})
    }
  })
}
