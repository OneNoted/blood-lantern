"use strict"

try {
  const data = document.getElementById("snapshot")
  const index = LanternReader.open(data.textContent)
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
