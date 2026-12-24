async function unpack(id) {
  const node = get(id)
  const packed = Uint8Array.from(atob(node.textContent.trim()), char => char.charCodeAt(0))
  node.remove()
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

try {
  const settings = JSON.parse(get("settings").textContent)
  const engine = await Lantern.load(await unpack("engine"))
  const overview = engine.read(JSON.parse(decoder.decode(await unpack("sources"))))
  document.title = settings.title + " · Lantern"
  get("book-title").textContent = settings.title
  get("book-count").textContent = number(overview.totals.files) + " files  ·  " + number(overview.totals.words) + " words"
  new ResultList(engine, new SourceView(engine, overview), overview, settings)
} catch (error) {
  get("failure").textContent = "This page cannot be opened. " + error.message
  get("failure").hidden = false
  get("workspace").hidden = true
}
