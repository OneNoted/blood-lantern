"use strict"

try {
  function* payloads() {
    for (const node of document.querySelectorAll("script.pack")) {
      const encoded = node.textContent
      node.textContent = ""
      node.remove()
      yield encoded
    }
  }

  const library = document.getElementById("library")
  const data = library || document.getElementById("snapshot")
  if (!data) throw new Error("Missing snapshot data.")
  const index = library ? LanternBook.open(data.textContent, payloads()) : LanternReader.open(data.textContent)
  data.remove()
  document.title = index.title + " · Lantern"
  document.getElementById("book-title").textContent = index.title
  document.getElementById("book-count").textContent =
    LanternSource.number(index.files.length) + " files  ·  " + LanternSource.number(index.tokens) + " words"
  const source = LanternSource.mount(index)
  LanternResults.mount(index, source)
} catch (error) {
  const failure = document.getElementById("failure")
  failure.textContent = error.message
  failure.hidden = false
  document.getElementById("workspace").hidden = true
}
