// The site on the monitor of the 3D room. When the hero sits down at the computer, the room stays
// alive behind the page and the page becomes a window on the screen of his monitor: the whole site
// with all its sections. The page of the room and the pages of the site take turns, so the room is
// kept here, outside both. This file comes with every page of the site: no React, no three.js.
import { placeOn } from './place'
import './desk.css'

const root = () => document.documentElement,
  ROOM = /^\/room$/,
  SITE_OR_ROOM = /^\/(app(\/.*)?|room)$/
let kept = null,
  desk = null,
  timer = 0,
  later = 0,
  rising = 0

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
    if (!next?.test(location.pathname) || performance.now() > end) dropRoom()
  }, 60)
}
/**
 * The page of the room goes away. On the way to the site the room stays behind the monitor, and also
 * when the user changes his mind halfway.
 */
export const leaveRoom = () => waitFor(desk && SITE_OR_ROOM, 20000)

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
  clearTimeout(rising)
  rising = 0
  kept?.engine.sleep(false)
  // without the window the picture of the room has no place behind a page
  if (kept?.canvas.parentNode === root()) kept.canvas.remove()
  removeEventListener('resize', lay)
  desk.remove()
  desk = null
  delete root().dataset.desk
  delete root().dataset.deskFull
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

/**
 * Opens an empty window on the monitor: the site is on its way. `onStand` is for the user who has
 * changed his mind before it came.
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
      if (root().dataset.desk !== 'open') return
      const now = root().toggleAttribute('data-desk-full')
      size.textContent = now ? small : full
      kept?.engine.sleep(now)
    })
  bar.className = 'desk-bar'
  name.textContent = 'Chronicle'
  bar.append(
    logo,
    name,
    size,
    button('desk-stand', stand, () => desk?.leave?.()),
  )
  const wait = document.createElement('div')
  wait.className = 'desk-wait'
  wait.append(Object.assign(new Image(64, 64), { src: '/logo.svg', alt: '' }))
  desk.append(bar, wait)
  // the picture of the room goes behind the page and stays there when the page changes
  root().insertBefore(kept.canvas, document.body)
  root().insertBefore(desk, document.body)
  root().dataset.desk = 'opening'
  desk.leave = () => {
    shut()
    onStand()
  }
  addEventListener('resize', lay)
  lay()
}

/**
 * The site has come: `page`, the element around all of it, sits down in the window and scrolls inside.
 * `stand` is called when the user wants to get up. Returns how to put everything back.
 */
export function seatPage(page, stand) {
  if (!desk) return undefined
  clearInterval(timer)
  clearTimeout(later)
  root().dataset.desk = 'open'
  desk.leave = () => {
    desk.leave = null
    kept.engine.sleep(false)
    root().removeAttribute('data-desk-full')
    root().dataset.desk = 'closing'
    rising = setTimeout(() => {
      rising = 0
      stand()
    }, 200)
  }
  // the parts of the site that follow the scroll of the window follow the scroll of the page here
  const { scrollTo } = window,
    own = Object.getOwnPropertyDescriptor(window, 'scrollY'),
    tell = () => window.dispatchEvent(new Event('scroll'))
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => page.scrollTop })
  window.scrollTo = (...to) => page.scrollTo(...to)
  page.addEventListener('scroll', tell, { passive: true })
  return () => {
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
