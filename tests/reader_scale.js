"use strict"

{
  const get = id => document.getElementById(id)
  const check = (id, value) => {
    if (get(id).textContent !== value) throw new Error(id + " returned " + get(id).textContent)
  }
  try {
    check("book-title", "Stations")
    check("match-count", "40,000")
    check("file-path", "line-00/station-0000.txt")
    check("result-count", "40,000 lines in 2,000 files")
    get("group-filter").value = "station-1999"
    get("group-filter").dispatchEvent(new Event("input", {bubbles: true}))
    check("result-count", "20 lines in 1 file")
    check("file-path", "line-19/station-1999.txt")
    get("query").value = '"train 1999" AND line:100'
    get("find").requestSubmit()
    check("match-count", "1")
    check("file-path", "line-19/station-1999.txt")
    if (document.querySelector(".active mark").textContent !== "train 1999") throw new Error("Wrong highlight")
    get("query").value = "*"
    get("find").requestSubmit()
    check("page-counter", "1–20 of 200,000")
    if (document.querySelectorAll(".result").length !== 20) throw new Error("Unbounded result page")
    document.body.dataset.verified = "yes"
  } catch (error) {
    document.body.append("Failed: " + error.stack)
  }
}
