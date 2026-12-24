class Lantern {
  #exports
  #handle

  static async load(library) {
    const {instance} = await WebAssembly.instantiate(library, {})
    instance.exports.__wasm_call_ctors?.()
    return new Lantern(instance.exports)
  }

  constructor(exports) {
    this.#exports = exports
    this.#handle = this.#lend(new Uint8Array(0), (at, size) => exports.lantern_open(at, size))
  }

  open(snapshot) {
    this.#exports.lantern_close(this.#handle)
    this.#handle = this.#lend(snapshot, (at, size) => this.#exports.lantern_open(at, size))
    return this.overview()
  }

  read(sources) { return this.#ask({ask: "read", sources}) }
  overview() { return this.#ask({ask: "overview"}) }
  search(query) { return this.#ask({ask: "search", query}) }
  groups(by) { return this.#ask({ask: "groups", by}) }
  hits({by = "path", groups = null, order = "score", skip = 0, limit = 20} = {}) {
    return this.#ask({ask: "hits", by, groups, order, skip, limit})
  }
  trace(path, line) { return this.#ask({ask: "trace", path, line}) }
  links(path, line) { return this.#ask({ask: "links", path, line}) }
  text(path, from, count) { return this.#ask({ask: "text", path, from, count}) }

  #lend(bytes, use) {
    const size = Math.max(bytes.length, 1)
    const at = this.#exports.blood_alloc(size, 16) >>> 0
    if (!at) throw new Error("There is not enough memory for this.")
    new Uint8Array(this.#exports.memory.buffer, at, bytes.length).set(bytes)
    try {
      return use(at, bytes.length)
    } finally {
      this.#exports.blood_free(at, size)
    }
  }

  #ask(request) {
    const size = this.#lend(new TextEncoder().encode(JSON.stringify(request)), (at, length) =>
      this.#exports.lantern_ask(this.#handle, at, length) >>> 0)
    const text = this.#lend(new Uint8Array(size), (at, length) => {
      this.#exports.lantern_reply(this.#handle, at, length)
      return new TextDecoder().decode(new Uint8Array(this.#exports.memory.buffer, at, length))
    })
    const reply = JSON.parse(text)
    if (reply?.error !== undefined) throw Object.assign(new Error(reply.error), {at: reply.at})
    return reply
  }
}
