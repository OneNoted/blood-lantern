const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const digits = n => n.toLocaleString("en-US")

export function element(tag, className = "", text = "") {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

export function paint(node, text, spans) {
  const raw = encoder.encode(text)
  let at = 0
  node.replaceChildren()
  for (const {start, end} of spans) {
    node.append(decoder.decode(raw.subarray(at, start)), element("mark", "", decoder.decode(raw.subarray(start, end))))
    at = end
  }
  node.append(decoder.decode(raw.subarray(at)))
}

export function placed(path, line) {
  const node = element("span", "place")
  const cut = path.includes("/") ? path.indexOf("/") : 0
  if (cut) node.append(element("b", "", path.slice(0, cut)))
  node.append(path.slice(cut), element("i", "", digits(line)))
  return node
}
