// Sheets of a book that are turned. A sheet is made of narrow strips hinged one to another, so it bends like paper;
// every strip shows its own part of the page. The page itself stays usual HTML and is sharp all the way.
import { clamp, lerp } from '../../engine/math'

// the edge of a page on the painting of the book, a page is 458 wide and 668 high (made by scripts/world/cut_book.py)
const TOP = [[0, 52], [12, 38], [32, 26], [62, 14], [92, 7], [132, 4], [172, 4], [217, 7], [262, 13], [312, 17], [372, 18], [428, 13], [434, 60], [440, 200], [447, 360], [454, 500], [458, 576]]
const BOTTOM = [[0, 607], [9, 602], [31, 589], [61, 577], [101, 569], [161, 566], [231, 566], [291, 571], [351, 578], [401, 580], [458, 576]]

const box = (name, style) => {
  const e = document.createElement('div')
  e.className = name
  Object.assign(e.style, style)
  return e
}

const height = (line, x) => {
  const i = Math.max(1, line.findIndex(([at]) => at >= x))
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]]
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

/** The part of the page between two of its columns, as a clip-path of the strip that shows it. */
function outline(from, to, mirror) {
  const inner = (line) => [[from, height(line, from)], ...line.filter(([x]) => x > from && x < to), [to, height(line, to)]]
  const points = [...inner(TOP), ...inner(BOTTOM).reverse()]
  const at = (x) => ((mirror ? to - x : x - from) / (to - from)) * 100
  // a hair wider than the strip itself: neighbours overlap and no light is seen between them
  return `polygon(${points.map(([x, y]) => `${(x === from || x === to ? (at(x) > 50 ? 104 : -4) : at(x)).toFixed(1)}% ${((y / 668) * 100).toFixed(2)}%`).join(',')})`
}

/** A picture of a living page: the same elements, but nobody can press or read them. */
export function snapshot(page) {
  const copy = page.cloneNode(true)
  const [from, to] = [page, copy].map((e) => [...e.querySelectorAll('textarea, input, [data-scroll]')])
  from.forEach((e, i) => {
    if (e.dataset.scroll === undefined) return (to[i].value = e.value)
    // the same lines are seen as before; what is far above and below is left out, a sheet has twenty copies of itself
    const seen = e.getBoundingClientRect()
    to[i].style.overflow = 'hidden'
    if (e.scrollTop) to[i].firstElementChild.style.transform = `translateY(${-e.scrollTop}px)`
    const [text, twin] = [e, to[i]].map((x) => x.querySelector('.writing'))
    if (!text || text.children.length < 30) return
    let above = 0
    for (let n = text.children.length - 1; n >= 0; n--) {
      const place = text.children[n].getBoundingClientRect()
      if (place.top > seen.bottom + 40) twin.children[n].remove()
      else if (place.bottom < seen.top - 40) {
        above ||= text.children[n + 1].getBoundingClientRect().top - text.getBoundingClientRect().top
        twin.children[n].remove()
      }
    }
    twin.style.paddingTop = `${above}px`
  })
  for (const e of copy.querySelectorAll('[id]')) e.removeAttribute('id')
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  return copy
}

/**
 * front is seen while the sheet lies on the right, back when it lies on the left (elements as big as the page).
 * turn(0) lies on the right, turn(1) on the left, everything between is a sheet in the air.
 */
function makeLeaf(host, { front, back, width, strips: count }) {
  const w = width / count
  const root = box('leaf', { width: `${width}px` })
  const strips = []
  let parent = root
  for (let i = 0; i < count; i++) {
    const strip = box('leaf-strip', { width: `${w}px`, left: i ? `${w}px` : 0 })
    const shades = ['front', 'back'].map((side) => {
      const own = side === 'front' ? front : back
      const face = box('leaf-face', { width: `${w}px`, clipPath: outline((i / count) * 458, ((i + 1) / count) * 458, side === 'back') })
      face.dataset.side = side
      const page = box('leaf-page', { width: `${width}px`, left: `${-(side === 'front' ? i : count - 1 - i) * w}px` })
      if (own) page.append(own.cloneNode(true))
      const shade = box('leaf-shade')
      face.append(page, shade)
      strip.append(face)
      return shade
    })
    parent.append(strip)
    parent = strip
    strips.push({ strip, shades })
  }
  host.append(root)
  return {
    root,
    turn(t, z) {
      root.style.transform = `translateZ(${z.toFixed(2)}px)`
      const lead = Math.cos(Math.PI * t) * Math.sin(Math.PI * t) * 64
      const angle = (s) => clamp(180 * t + lead * (s * 2 - 1), 0, 180)
      let before = 0
      strips.forEach(({ strip, shades }, i) => {
        const now = angle((i + 0.5) / count)
        strip.style.transform = `rotateY(${(before - now).toFixed(3)}deg)`
        before = now
        // the light comes from the candle on the left: the sheet turns away from it, then towards it
        const tone = (k, side) => {
          const a = (angle(k / count) * Math.PI) / 180
          const dark = Math.sin(a) * (side ? 0.3 : 0.44) + Math.max(0, Math.sin(2 * a)) * (side ? 0 : 0.1)
          return dark > 0 ? `rgba(96,52,14,${dark.toFixed(3)})` : 'rgba(96,52,14,0)'
        }
        shades[0].style.background = `linear-gradient(90deg, ${tone(i, 0)}, ${tone(i + 1, 0)})`
        shades[1].style.background = `linear-gradient(270deg, ${tone(i, 1)}, ${tone(i + 1, 1)})`
      })
    },
  }
}

const NEXT = 0.13 // the next sheet starts when this part of the way is over

/**
 * Turns one sheet or several. dir: 1 forward (from the right to the left), -1 back.
 * from, to: { left, right } the pages that are seen before and after (null is an empty page).
 * shadows: [left, right] soft shadows on the pages that lie still. → { set(0..1), remove() }
 */
export function turnPages(host, { dir, from, to, count = 1, width, strips = 12, shadows }) {
  const last = count - 1
  const shot = (page) => page && snapshot(page)
  const leaves = Array.from({ length: count }, (_, i) => {
    const front = dir > 0 ? i === 0 && shot(from.right) : i === last && shot(to.right)
    const back = dir > 0 ? i === last && shot(to.left) : i === 0 && shot(from.left)
    // an empty sheet in a hurry may bend more roughly
    return makeLeaf(host, { front, back, width, strips: front || back ? strips : Math.ceil(strips / 2) })
  })
  const [left, right] = shadows
  return {
    set(p) {
      let [onLeft, onRight] = [0, 0]
      leaves.forEach((leaf, i) => {
        const q = clamp((p - i * NEXT) / (1 - last * NEXT))
        const t = dir > 0 ? q : 1 - q
        leaf.turn(t, 1 + lerp(last - i, i, q) * 0.6)
        const bend = Math.sin(Math.PI * t)
        onRight = Math.max(onRight, t < 0.5 ? Math.min(1, bend * 1.3) : bend)
        onLeft = Math.max(onLeft, t > 0.42 ? bend : 0)
      })
      right.style.opacity = onRight * 0.5
      left.style.opacity = onLeft * 0.55
    },
    remove() {
      for (const leaf of leaves) leaf.root.remove()
      left.style.opacity = right.style.opacity = 0
    },
  }
}
