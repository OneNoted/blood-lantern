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
    check(get("query").value === "def:lamp" && get("match-count").textContent === "1", "query preset")
    check(get("file-path").textContent === "doors.blood" && !get("evidence").hidden, "preset source")
    check(document.querySelector(".active mark").textContent === "lamp", "exact identifier highlight")
    check(document.documentElement.scrollWidth <= innerWidth, "preset overflow")
    click("browse-files")
    click("files-tab")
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
    const search = text => {
      input("query", text)
      get("find").requestSubmit()
    }
    const change = (id, value) => {
      get(id).value = value
      get(id).dispatchEvent(new Event("change"))
    }
    search("lamp")
    check(get("match-count").textContent === "204", "complete results")
    change("group-by", "project")
    check(get("group").options.length === 2 && get("group").options[1].text.startsWith(". · 204"), "root project")
    change("group-by", "ext")
    check(get("group").options.length === 4, "extension buckets")
    change("group", "0")
    check(get("result-count").textContent === "201 lines in 1 file", "filtered count")
    for (let i = 0; i < 10; i++) click("newer")
    check(get("page-counter").textContent === "201–201 of 201", "last page")
    check(get("newer").disabled && get("file-path").textContent === "route.txt", "last result")
    click("older")
    change("order", "location")
    check(get("page-counter").textContent === "1–20 of 201", "reset pages")
    search("rail BEFORE/0 lamp")
    check(get("match-count").textContent === "201", "distance query")
    document.querySelectorAll(".result")[2].click()
    check(document.querySelector(".active mark").textContent === "rail lamp", "proximity markup")
    get("evidence").open = true
    check(get("explanation").textContent.includes("1.25×") && get("points").textContent.includes("Score"), "score details")
    document.body.dispatchEvent(new KeyboardEvent("keydown", {key: "j", bubbles: true}))
    check(get("go-line").value === "4", "keyboard result selection")
    search("雪 OR")
    check(get("query-error").textContent.includes("query byte 7:"), "byte diagnostics")
    search("section:Repairs lamp")
    check(get("match-count").textContent === "1" && get("query-error").hidden, "recovery")
    search("absent")
    check(get("match-list").textContent.includes("No matching lines") && get("evidence").hidden, "empty state")
    click("help-open")
    check(get("guide").open && get("sample-queries").children.length > 1, "syntax guide")
    get("sample-queries").lastElementChild.click()
    check(!get("guide").open && get("query").value === "*", "live example")
    input("query", "")
    check(get("matches-tab").hidden && !get("library-pane").hidden, "reset query")
    check(document.documentElement.scrollWidth <= innerWidth, "horizontal overflow")
    check(!document.querySelector('script[src], link[href], iframe'), "local-only assets")
    document.body.dataset.verified = "yes"
  } catch (error) {
    document.body.append("Failed: " + error.stack)
  }
}
