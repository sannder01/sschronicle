'use client'
// One canvas behind the whole app. It is mounted once and never rebuilt while pages change.
import { useEffect, useRef } from 'react'
import { useMotionOff } from '../motion'
import { FORMS } from './forms'
import { lookFor } from './looks'
import { listen, matterState } from './store'

const LEVEL_KEY = 'chronicle-matter-level'
const savedLevel = () => {
  try {
    const value = sessionStorage.getItem(LEVEL_KEY)
    return value === null ? undefined : Number(value)
  } catch {
    return undefined
  }
}

/**
 * section: whose light it is; form: whose shape (they differ while the timer is open);
 * data: the numbers the shape is made of; level: a fixed quality, for the trial page.
 */
export default function MatterCanvas({ section, form = section, data, theme, level, onEngine }) {
  const canvas = useRef(null),
    engine = useRef(null),
    latest = useRef({}),
    off = useMotionOff()
  latest.current = { section, form, data, theme, off, level }

  useEffect(() => {
    const node = canvas.current
    let dead = false,
      matter = null,
      still = null,
      frame = 0
    const api = matterState()

    const stageBox = () => {
      const element = matterState().stage
      if (!element?.isConnected) return null
      const box = element.getBoundingClientRect()
      return box.width && box.height
        ? { x: box.left, y: box.top, w: box.width, h: box.height }
        : null
    }
    const cut = (place) => {
      const { stage } = matterState(),
        { edge } = stage.dataset
      if (edge) {
        // the place may itself lie in a window that shows only a part of it
        const frame = stage.closest('[data-cut]')?.getBoundingClientRect(),
          box = frame ? { x: frame.x, y: frame.y, w: frame.width, h: frame.height } : place
        node.dataset.edge = edge
        for (const [name, value] of [
          ['top', box.y],
          ['right', innerWidth - box.x - box.w],
          ['bottom', innerHeight - box.y - box.h],
          ['left', box.x],
        ])
          node.style.setProperty(`--cut-${name}`, `${Math.round(value)}px`)
      } else delete node.dataset.edge
    }
    const readStage = () => {
      frame = 0
      const box = stageBox()
      // a page without a place for the form, or with a folded one, shows only its paper
      if (box) delete node.dataset.away
      else node.dataset.away = ''
      if (!box) return
      cut(box)
      if (matter) {
        // out of sight: leave the last picture where it is, the page has scrolled past it
        matter.setStage(box)
      } else still?.()
    }
    const soon = () => {
      frame ||= requestAnimationFrame(readStage)
    }
    const watcher = new ResizeObserver(soon)
    let watched = null
    const watch = () => {
      const { stage } = matterState()
      if (watched === stage) return
      if (watched) watcher.unobserve(watched)
      watched = stage
      if (stage) watcher.observe(stage)
      soon()
    }
    const resize = () => {
      matter?.resize(innerWidth, innerHeight)
      soon()
    }
    const pointer = (event) => {
      if (event.pointerType === 'touch' && event.type === 'pointermove') return
      const box = stageBox()
      const over = box
        ? event.clientX > box.x &&
          event.clientX < box.x + box.w &&
          event.clientY > box.y &&
          event.clientY < box.y + box.h
        : false
      matter?.setPointer(event.clientX, event.clientY, over)
    }
    const leave = () => matter?.setPointer(innerWidth / 2, innerHeight / 2, false)
    const unlisten = listen((event) => {
      if (event.type === 'stage') watch()
      else if (event.type === 'moved') soon()
      else if (event.type === 'highlight') matter?.highlight(matterState().highlight)
      else if (event.type === 'stir') matter?.stir(event.amount)
    })
    addEventListener('resize', resize)
    addEventListener('scroll', soon, { passive: true })
    // a page that slides in carries its place along
    addEventListener('animationend', soon)
    addEventListener('transitionend', soon)
    addEventListener('pointermove', pointer, { passive: true })
    addEventListener('pointerdown', pointer, { passive: true })
    document.addEventListener('pointerleave', leave)

    async function start() {
      const { Matter, supported } = await import('./engine')
      if (dead) return
      const { level: fixedLevel } = latest.current
      if (supported((fixedLevel ?? savedLevel()) !== undefined)) {
        try {
          matter = new Matter(node, {
            level: fixedLevel ?? savedLevel(),
            fixed: fixedLevel !== undefined,
            still: () => latest.current.off,
            onLevel: (value) => {
              try {
                sessionStorage.setItem(LEVEL_KEY, String(value))
              } catch {
                // private mode: the next page simply guesses again
              }
            },
          })
        } catch {
          matter = null
        }
      }
      if (matter) {
        engine.current = matter
        matter.resize(innerWidth, innerHeight)
        matter.setStage(stageBox() || { x: 0, y: 0, w: innerWidth, h: innerHeight })
        api.engine = matter
        node.matter = matter // for tests and drawing scripts
        onEngine?.(matter)
        node.dataset.ready = 'webgl'
      } else {
        const { drawStill } = await import('./still')
        if (dead) return
        let drawn = ''
        still = () => {
          const now = latest.current,
            shape = FORMS[now.form] || FORMS.home,
            box = stageBox(),
            picture = JSON.stringify([now.form, now.section, now.theme, now.data, box, innerWidth])
          // every scroll and transition asks again, most of them change nothing
          if (picture === drawn) return
          drawn = picture
          drawStill(
            node,
            shape.build(1400, now.data || {}),
            lookFor(now.section, now.theme),
            box || { x: 0, y: 0, w: innerWidth, h: innerHeight },
            innerWidth,
            innerHeight,
          )
        }
        engine.current = { redraw: still }
        node.dataset.ready = 'still'
      }
      apply(engine.current, latest.current, null)
      node.dataset.form = latest.current.form
    }
    watch()
    soon()
    start()
    return () => {
      dead = true
      cancelAnimationFrame(frame)
      watcher.disconnect()
      unlisten()
      removeEventListener('resize', resize)
      removeEventListener('scroll', soon)
      removeEventListener('animationend', soon)
      removeEventListener('transitionend', soon)
      removeEventListener('pointermove', pointer)
      removeEventListener('pointerdown', pointer)
      document.removeEventListener('pointerleave', leave)
      matter?.dispose()
      engine.current = null
      api.engine = null
    }
    // everything that changes later is read through `latest`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const before = useRef(null)
  useEffect(() => {
    const now = { section, form, data, theme }
    if (engine.current) {
      apply(engine.current, latest.current, before.current)
      canvas.current.dataset.form = form
    }
    before.current = now
  }, [section, form, data, theme])

  return <canvas ref={canvas} className="matter-canvas" aria-hidden="true" />
}

function apply(engine, now, before) {
  if (engine.redraw) return engine.redraw()
  if (!before || before.section !== now.section || before.theme !== now.theme)
    engine.setLook(lookFor(now.section, now.theme))
  if (!before || before.form !== now.form || before.data !== now.data) {
    const shape = FORMS[now.form] || FORMS.home,
      data = now.data || {}
    const motion = before?.form === now.form && shape.update ? shape.update : shape.motion
    engine.setForm(now.form, (count) => shape.build(count, data), { motion })
  }
}
