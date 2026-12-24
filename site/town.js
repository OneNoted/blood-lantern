const EARTH = "#092425"
const DARK = "#1c4543"
const LIT = ["#d39a45", "#f0b957", "#ffdf9f"]
const MOST_HOUSES = 48
const still = matchMedia("(prefers-reduced-motion: reduce)")

const sum = (list, value) => list.reduce((total, item) => total + value(item), 0)

function plan(houses, width, height, name) {
  for (let size = 20; size >= 1.5; size -= 0.5) {
    const most = Math.floor(height / (size * 1.12)) - 2
    if (most < 1) continue
    for (const slender of [1.2, 1.9, 3, 5, 9]) {
      const built = houses.map(house => {
        const rows = Math.max(1, Math.min(most, Math.round(Math.sqrt(house.files * slender))))
        const columns = Math.max(2, Math.ceil(house.files / rows))
        const wall = Math.max(size * 0.7, (name(house.label ?? house.name) - columns * size) / 2)
        return {...house, columns, rows: Math.ceil(house.files / columns), wall, width: columns * size + 2 * wall}
      })
      const used = sum(built, house => house.width)
      const gap = Math.min(size * 4, (width - used) / (built.length + 1))
      if (gap >= Math.min(size * 0.8, 6)) return {size, built, gap, left: (width - used - gap * (built.length - 1)) / 2}
    }
  }
  return null
}

export class Town {
  #canvas
  #pen
  #houses = []
  #map = {built: []}
  #levels = new Float32Array(0)
  #from = new Float32Array(0)
  #goal = new Float32Array(0)
  #chosen = -1
  #only = ""
  #began = 0

  constructor(canvas) {
    this.#canvas = canvas
    this.#pen = canvas.getContext("2d")
    new ResizeObserver(() => this.#lay()).observe(canvas.parentElement)
    document.fonts?.ready.then(() => this.#lay())
  }

  build(houses) {
    const kept = houses.length > MOST_HOUSES
      ? [...houses].sort((a, b) => b.files - a.files).slice(0, MOST_HOUSES) : houses
    let first = 0
    this.#houses = houses.map(house => {
      const placed = {...house, first}
      first += house.files
      return placed
    }).filter((_, i) => kept.includes(houses[i]))
    this.#levels = new Float32Array(first)
    this.#from = new Float32Array(first)
    this.#goal = new Float32Array(first)
    this.#chosen = -1
    this.#only = ""
    this.#lay()
  }

  light(files, only = "") {
    this.#from = this.#levels.slice()
    this.#goal.fill(0)
    for (const {file, lines} of files) this.#goal[file] = lines > 7 ? 3 : lines > 1 ? 2 : 1
    this.#only = only
    this.#began = performance.now()
    this.#step()
  }

  choose(file) {
    this.#chosen = file
    this.#paint()
  }

  at(x, y) {
    const {built, size, ground} = this.#map
    for (const house of built) {
      if (x < house.x || x > house.x + house.width || y < house.top - house.roof) continue
      const column = Math.floor((x - house.x - house.wall) / size)
      const row = Math.floor((y - house.top) / size)
      const window = row * house.columns + column
      const inside = y < ground && column >= 0 && column < house.columns && row >= 0 && window < house.files
      return {house, file: inside ? house.first + window : -1}
    }
    return null
  }

  #step() {
    const past = still.matches ? 1 : Math.min(1, (performance.now() - this.#began) / 260)
    const ease = 1 - (1 - past) ** 3
    for (let i = 0; i < this.#goal.length; i++) this.#levels[i] = this.#from[i] + (this.#goal[i] - this.#from[i]) * ease
    this.#paint()
    if (past < 1) requestAnimationFrame(() => this.#step())
  }

  #lay() {
    const {clientWidth: width, clientHeight: height} = this.#canvas
    if (!width || !height || !this.#houses.length) return
    const ratio = Math.min(devicePixelRatio || 1, 3)
    this.#canvas.width = Math.round(width * ratio)
    this.#canvas.height = Math.round(height * ratio)
    const pen = this.#pen
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.font = "12px system-ui, sans-serif"
    const street = width > 700 ? 30 : 10
    const roomy = street > 10 && plan(this.#houses, width, height - street, name => pen.measureText(name).width + 5)
    const map = roomy || plan(this.#houses, width, height - street, () => 0)
    if (!map) return
    const ground = height - street
    let x = map.left
    for (const [i, house] of map.built.entries()) {
      house.x = x
      house.top = ground - house.rows * map.size - map.size * 0.5
      house.roof = house.width * 0.3 < map.size * 2.6 && i % 3 !== 1 ? house.width * 0.3 : map.size * 0.7
      house.gable = house.roof !== map.size * 0.7
      x += house.width + map.gap
    }
    this.#map = {...map, width, height, ground, named: Boolean(roomy)}
    this.#paint()
  }

  #paint() {
    const {built, size, ground, width, height, named} = this.#map
    if (!built.length) return
    const pen = this.#pen
    pen.clearRect(0, 0, width, height)
    pen.fillStyle = EARTH
    pen.fillRect(0, ground, width, height - ground)
    for (const house of built) this.#raise(house, size, ground)
    for (const house of built) this.#glow(house, size)
    if (named) for (const house of built) this.#name(house, ground)
  }

  #raise(house, size, ground) {
    const pen = this.#pen
    pen.fillStyle = EARTH
    pen.fillRect(house.x, house.top - size * 0.5, house.width, ground - house.top + size * 0.5 + 1)
    pen.beginPath()
    if (house.gable) {
      const eaves = size * 0.4
      pen.moveTo(house.x - eaves, house.top - size * 0.45)
      pen.lineTo(house.x + house.width / 2, house.top - size * 0.45 - house.roof)
      pen.lineTo(house.x + house.width + eaves, house.top - size * 0.45)
      pen.fill()
    } else {
      pen.fillRect(house.x - size * 0.3, house.top - size * 0.85, house.width + size * 0.6, size * 0.45)
      pen.fillRect(house.x + house.width * 0.7, house.top - size * 2, size, size * 1.6)
    }
    pen.fillStyle = DARK
    for (let i = 0; i < house.files; i++) this.#window(house, size, i, 0)
  }

  #glow(house, size) {
    const pen = this.#pen
    const away = this.#only && house.name !== this.#only
    for (const halo of [true, false]) {
      for (let i = 0; i < house.files; i++) {
        const level = this.#levels[house.first + i]
        if (level < 0.02) continue
        pen.globalAlpha = Math.min(1, level) * (halo ? 0.11 + level * 0.04 : 1) * (away ? 0.35 : 1)
        pen.fillStyle = LIT[Math.min(2, Math.max(0, Math.round(level) - 1))]
        this.#window(house, size, i, halo ? size * 0.42 : 0)
      }
    }
    pen.globalAlpha = 1
    const chosen = this.#chosen - house.first
    if (chosen < 0 || chosen >= house.files) return
    pen.fillStyle = "#ffdf9f40"
    this.#window(house, size, chosen, size)
    pen.fillStyle = "#fffaf0"
    this.#window(house, size, chosen, size * 0.16)
  }

  #window(house, size, i, more) {
    const x = house.x + house.wall + (i % house.columns) * size + size * 0.2
    const y = house.top + Math.floor(i / house.columns) * size + size * 0.12
    this.#pen.fillRect(x - more, y - more, size * 0.6 + 2 * more, size * 0.7 + 2 * more)
  }

  #name(house, ground) {
    const pen = this.#pen
    let bright = false
    for (let i = 0; i < house.files && !bright; i++) bright = this.#goal[house.first + i] > 0
    pen.font = "12px system-ui, sans-serif"
    pen.textAlign = "center"
    pen.fillStyle = this.#only === house.name ? "#ffffff" : bright && !this.#only ? "#ffd281" : "#8fb0a8"
    pen.fillText(house.label ?? house.name, house.x + house.width / 2, ground + 19)
  }
}
