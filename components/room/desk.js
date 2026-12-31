// The site on the monitor of the 3D room. When the hero sits down at the computer, a window opens on
// the screen of his monitor and grows over the whole browser: the whole site with all its sections.
// It can go back to the monitor, and the room is alive behind it. The page of the room and the pages
// of the site take turns, so the room is kept here, outside both. This file comes with every page of
// the site: no React, no three.js.
import { placeOn } from './place'
import './desk.css'

const GROW = 850, // the window opens and grows, see desk-grow in desk.css
  STEP = 460, // it goes to the monitor or from it
  MONITOR =
    '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="7.6" rx="1.4"/><path d="M5.8 13.4h4.4M8 10.6v2.8"/></svg>',
  root = () => document.documentElement,
  still = () => root().dataset.motion === 'off',
  ROOM = /^\/room$/,
  SITE_OR_ROOM = /^\/(app(\/.*)?|room)$/
let kept = null,
  desk = null,
  timer = 0,
  later = 0,
  rising = 0,
  growing = 0,
  stuck = 0

/**
 * The styles of the site stay in the tab when the site has gone, and the room and its painted diary
 * have their own: while the room is on the screen the common styles of the site are switched off.
 */
export function siteLook(on) {
  for (const sheet of document.styleSheets) {
    try {
      const mine = [...sheet.cssRules].some(({ selectorText }) =>
        selectorText?.includes('[data-accent'),
      )
      if (mine) sheet.disabled = !on
    } catch {
      // the styles of a browser extension cannot be read
    }
  }
}

/** The living room, if there is one: `{ id, engine, canvas, ... }`. */
export const keptRoom = (id) => (kept && (id === undefined || kept.id === id) ? kept : null)
/** The page of the room holds the room from now on. */
export function keepRoom(room) {
  clearInterval(timer)
  clearTimeout(later)
  shut()
  kept = room
}
export function dropRoom() {
  clearInterval(timer)
  shut()
  kept?.engine.dispose()
  kept?.canvas.remove()
  kept = null
}
/**
 * A page has gone, and the room waits for the next one while the address says that it is coming, but
 * not longer than `ms`. Not at once: React may take a page off and put it back.
 */
function waitFor(next, ms) {
  clearInterval(timer)
  const end = performance.now() + ms
  timer = setInterval(() => {
    if (!next.test(location.pathname) || performance.now() > end) dropRoom()
  }, 60)
}
/**
 * The page of the room goes away. On the way to the site the room stays behind the monitor, and also
 * when the user changes his mind halfway.
 */
export const leaveRoom = () => waitFor(desk ? SITE_OR_ROOM : ROOM, 20000)

function lay() {
  if (!desk) return
  const { k, x, y } = placeOn(kept.engine.screenBox(), innerWidth, innerHeight),
    set = (name, value) => root().style.setProperty(name, value)
  set('--desk-k', k.toFixed(4))
  set('--desk-x', `${x.toFixed(1)}px`)
  set('--desk-y', `${y.toFixed(1)}px`)
}
function shut() {
  if (!desk) return
  for (const one of [rising, growing, stuck]) clearTimeout(one)
  rising = 0
  kept?.engine.sleep(false)
  // without the window the picture of the room has no place behind a page
  if (kept?.canvas.parentNode === root()) kept.canvas.remove()
  removeEventListener('resize', lay)
  desk.sheet.remove()
  desk.remove()
  desk = null
  for (const name of ['desk', 'deskFull', 'deskGrow']) delete root().dataset[name]
  for (const name of ['--desk-k', '--desk-x', '--desk-y']) root().style.removeProperty(name)
}

const button = (name, label, onClick) => {
  const made = document.createElement('button')
  made.type = 'button'
  made.className = name
  made.textContent = label
  made.addEventListener('click', onClick)
  return made
}

/** The window takes the whole browser (the room under it sleeps) or goes back to the monitor. */
function setFull(on) {
  const { dataset } = root()
  if (on) dataset.deskFull = ''
  else {
    delete dataset.deskFull
    kept?.engine.sleep(false)
  }
  desk.size.textContent = on ? desk.small : desk.full
  clearTimeout(growing)
  growing = setTimeout(
    () => {
      delete dataset.deskGrow
      if (on) kept?.engine.sleep(true)
    },
    still() || !dataset.deskGrow ? 0 : STEP,
  )
}

/**
 * Opens an empty window on the monitor, and it grows over the whole browser while the site is on its
 * way. `onStand` is for the user who has changed his mind before it came.
 */
export function openDesk({ stand, full, small, onStand }) {
  shut()
  siteLook(true)
  desk = document.createElement('div')
  desk.className = 'desk'
  const bar = document.createElement('div'),
    logo = Object.assign(new Image(16, 16), { src: '/logo.svg', alt: '' }),
    name = document.createElement('span'),
    size = button('desk-size', full, () => {
      const { dataset } = root()
      if (dataset.desk === 'closing' || dataset.deskGrow) return
      dataset.deskGrow = 'page'
      setFull(!('deskFull' in dataset))
    }),
    // what is left of the bar at the edge of the browser when the site takes it whole
    tab = document.createElement('i'),
    // the empty page of the window: it grows, and the site takes its place
    sheet = document.createElement('div')
  bar.className = 'desk-bar'
  name.textContent = 'Chronicle'
  bar.append(
    logo,
    name,
    size,
    button('desk-stand', stand, () => desk?.leave?.()),
  )
  tab.className = 'desk-tab'
  tab.innerHTML = MONITOR
  sheet.className = 'desk-sheet'
  sheet.append(Object.assign(new Image(64, 64), { src: '/logo.svg', alt: '' }))
  desk.append(bar, tab)
  Object.assign(desk, { sheet, size, full, small })
  // the picture of the room goes behind the page and stays there when the page changes
  for (const one of [kept.canvas, desk, sheet]) root().insertBefore(one, document.body)
  root().dataset.desk = 'opening'
  root().dataset.deskGrow = 'first'
  growing = setTimeout(
    () => {
      delete root().dataset.deskGrow
      setFull(true)
    },
    still() ? 0 : GROW,
  )
  desk.leave = () => {
    shut()
    onStand()
  }
  addEventListener('resize', lay)
  lay()
}

/** He was getting up, but another page of the site has come instead of the room. */
export const stayAtDesk = () => desk?.stay?.()

/**
 * The site has come: `page`, the element around all of it, sits down in the window and scrolls inside.
 * `stand` is called when the user wants to get up. Returns how to put everything back.
 */
export function seatPage(page, stand) {
  if (!desk) return undefined
  clearInterval(timer)
  clearTimeout(later)
  root().dataset.desk = 'open'
  const leave = () => {
    desk.leave = null
    clearTimeout(growing)
    kept.engine.sleep(false)
    delete root().dataset.deskGrow
    root().dataset.desk = 'closing'
    rising = setTimeout(() => {
      rising = 0
      stand()
      stuck = setTimeout(desk.stay, 8000)
    }, 200)
  }
  /** The page of the room does not come: the site takes its place again. */
  desk.stay = () => {
    if (root().dataset.desk !== 'closing' || rising) return
    clearTimeout(stuck)
    desk.leave = leave
    root().dataset.desk = 'open'
    if ('deskFull' in root().dataset) kept.engine.sleep(true)
  }
  desk.leave = leave
  // the parts of the site that follow the scroll of the window follow the scroll of the page here
  const { scrollTo } = window,
    own = Object.getOwnPropertyDescriptor(window, 'scrollY'),
    tell = () => window.dispatchEvent(new Event('scroll'))
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => page.scrollTop })
  window.scrollTo = (...to) => page.scrollTo(...to)
  page.addEventListener('scroll', tell, { passive: true })
  return () => {
    clearTimeout(stuck)
    page.removeEventListener('scroll', tell)
    window.scrollTo = scrollTo
    if (own) Object.defineProperty(window, 'scrollY', own)
    else delete window.scrollY
    // he gets up: the page of the room is on its way and takes everything as it is. Or the user went
    // somewhere else, then the page is a page again
    const up = root().dataset.desk === 'closing' && !rising
    if (!up) later = setTimeout(shut, 0)
    waitFor(ROOM, up ? 15000 : 4000)
  }
}
