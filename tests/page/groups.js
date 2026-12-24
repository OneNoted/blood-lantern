{
  const get = id => document.getElementById(id)
  const filter = get("group-filter")
  const group = get("group")
  const check = (condition, name) => {
    if (!condition) throw new Error(name)
  }
  const input = text => {
    filter.value = text
    filter.dispatchEvent(new Event("input", {bubbles: true}))
  }
  const select = (name, value) => {
    get(name).value = value
    get(name).dispatchEvent(new Event("change"))
  }
  while (document.title === "Lantern" && get("failure").hidden) await new Promise(resolve => setTimeout(resolve, 10))
  try {
    check(get("group-by").value === "project", "preset grouping")
    check(get("match-count").textContent === "539", "all source lines")
    check(!filter.hidden && group.options.length === 514, "bounded menu")
    check(group.options[513].disabled && group.options[513].text.includes("19 more"), "truncation label")
    input("Yard-052")
    check(get("result-count").textContent === "10 lines in 10 files", "group union")
    check(group.options.length === 11 && group.options[1].text.startsWith("yard-0520"), "case-insensitive filter")
    select("group", "8")
    check(get("result-count").textContent === "1 line in 1 file", "one selected group")
    check(get("file-path").textContent === "yard-0528/demo.md", "late group")
    input("yard")
    check(group.options[1].text === "yard · 1", "exact group precedes prefixes")
    input("yard-0529")
    filter.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}))
    check(get("file-path").textContent === "yard-0529/demo.md", "last file")
    check(get("result-count").textContent === "1 line in 1 file", "last file count")
    input("unknown project")
    check(group.disabled && get("match-list").textContent.includes("No matching groups"), "zero groups")
    filter.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}))
    check(get("page-counter").textContent === "1–20 of 539" && !group.disabled && !filter.value, "reset")
    select("group-by", "ext")
    check(filter.hidden && group.options.length === 2, "short list has no filter")
    select("group-by", "path")
    input("yard-0000/demo")
    check(get("result-count").textContent === "9 lines in 1 file", "full paths")
    check(document.documentElement.scrollWidth <= innerWidth, "horizontal overflow")
    document.body.dataset.verified = "yes"
  } catch (error) {
    document.body.append("Failed: " + error.stack)
  }
}
