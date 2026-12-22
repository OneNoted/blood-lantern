"use strict"

{
  const get = id => document.getElementById(id)
  const click = id => get(id).click()
  const check = (condition, label) => {
    if (!condition) throw new Error(label)
  }
  const input = (id, value) => {
    const field = get(id)
    field.value = value
    field.dispatchEvent(new Event("input", {bubbles: true}))
  }
  const enter = id => get(id).dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}))
  try {
    check(get("failure").hidden && document.title === "Morning run · Lantern", "book title")
    click("browse-files")
    input("file-filter", "route")
    enter("file-filter")
    check(get("file-path").textContent === "route.txt", "file filter")
    click("next")
    check(document.querySelector(".active .gutter").textContent === "97", "next source page")
    input("go-line", "201")
    enter("go-line")
    check(document.querySelector(".active .line-body").textContent === "rail lamp stop 201", "last source line")
    check(get("next").disabled, "final page")
    click("previous")
    click("wrapping")
    check(!get("source-scroll").classList.contains("wrapped"), "line wrap toggle")
    click("wrapping")
    click("browse-files")
    click("outline-tab")
    input("file-filter", "Repairs")
    enter("file-filter")
    check(get("file-path").textContent === "manual.md", "heading owner")
    check(document.querySelector(".active .line-body").textContent === "## Repairs", "heading selection")
    check(!document.querySelector("img") && get("source-lines").textContent.includes("<img src=x>"), "inert text")
    check(document.documentElement.scrollWidth <= innerWidth, "horizontal overflow")
    check(!document.querySelector('script[src], link[href], iframe'), "local-only assets")
    document.body.dataset.verified = "yes"
  } catch (error) {
    document.body.append("Failed: " + error.stack)
  }
}
