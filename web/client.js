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
  document.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.target.matches("input, textarea")) return
    if (event.key === "/") {
      event.preventDefault()
      source.browse()
    }
    if (event.key === "g") {
      document.getElementById("go-line").focus()
      document.getElementById("go-line").select()
    }
  })
} catch (error) {
  const failure = document.getElementById("failure")
  failure.textContent = error.message
  failure.hidden = false
  document.getElementById("workspace").hidden = true
}
