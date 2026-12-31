'use client'
// The picture of the office on a canvas. The list next to it says the same in words.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../AppContext'
import { useMotionOff } from '../motion'
import { TILE, officePlan } from './engine/plan'
import { Life } from './engine/life'
import { headOf, loadArt, paint, personAt, prepare } from './engine/paint'
import { doing } from './words'

const PHONE = 620
const FRAME = 1000 / 30
const BADGE = 17 // CSS pixels

export default function OfficeView({ agents, selected, onSelect }) {
  const { t, theme } = useApp(),
    still = useMotionOff(),
    box = useRef(null),
    canvas = useRef(null),
    tip = useRef(null),
    office = useRef({ selected: null }),
    [failed, setFailed] = useState(false),
    [kind, setKind] = useState(null),
    [hovered, setHovered] = useState(null)
  const shown = agents.find((agent) => agent.id === (hovered ?? selected))
  office.current.agents = agents
  office.current.still = still
  office.current.selected = shown?.id ?? null

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setKind(entry.contentRect.width < PHONE ? 'tall' : 'wide'),
    )
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!kind) return
    let raf = 0,
      closed = false,
      last = 0
    const plan = officePlan(kind),
      life = new Life(plan),
      view = office.current,
      ctx = canvas.current.getContext('2d')
    view.life = life
    life.still = view.still
    life.update(view.agents)

    // whole canvas pixels per art pixel keep the art sharp; when that would leave wide empty
    // margins, draw bigger and let the browser scale down smoothly
    const measure = () => {
      const ratio = window.devicePixelRatio || 1,
        width = box.current.clientWidth,
        exact = (width * ratio) / (plan.width * TILE),
        whole = Math.max(1, Math.floor(exact)),
        fits = whole / exact > 0.86,
        scale = fits ? whole : Math.ceil(exact),
        // free pixels at the sides are painted as a thicker wall
        left = fits ? Math.floor((width * ratio - plan.width * TILE * whole) / 2) : 0,
        size = [plan.width * TILE * scale + left * 2, plan.height * TILE * scale],
        css = fits ? size[0] / ratio : width,
        zoom = (css / size[0]) * scale
      if (canvas.current.width !== size[0] || canvas.current.height !== size[1])
        [canvas.current.width, canvas.current.height] = size
      canvas.current.style.width = css + 'px'
      Object.assign(view, { scale, zoom, left, margin: (left * css) / size[0] })
    }

    loadArt()
      .then((art) => {
        if (closed) return
        const scene = prepare(art, plan, theme)
        const draw = (now) => {
          measure()
          paint(ctx, {
            art,
            scene,
            life,
            plan,
            scale: view.scale,
            left: view.left,
            time: view.still ? 0 : now / 1000,
            selected: view.selected,
            badge: (BADGE * view.scale) / view.zoom,
          })
          placeTip(tip.current, life.people.get(view.selected), view, plan)
        }
        view.redraw = () => draw(0)
        const loop = (now) => {
          raf = requestAnimationFrame(loop)
          if (now - last < FRAME - 2) return
          // after a hidden tab the first step is short, nobody jumps through walls
          const seconds = Math.min(0.1, (now - last) / 1000)
          last = now
          life.tick(seconds)
          draw(now)
        }
        if (still) {
          draw(0)
          const observer = new ResizeObserver(() => draw(0))
          observer.observe(box.current)
          view.stop = () => observer.disconnect()
        } else raf = requestAnimationFrame(loop)
        canvas.current.dataset.ready = 'true'
      })
      .catch(() => !closed && setFailed(true))
    return () => {
      closed = true
      cancelAnimationFrame(raf)
      view.stop?.()
      view.stop = view.redraw = null
    }
  }, [kind, theme, still])

  useEffect(() => {
    office.current.life?.update(agents)
    if (still) office.current.redraw?.()
  }, [agents, still])
  useEffect(() => {
    if (still) office.current.redraw?.()
  }, [selected, hovered, still])

  const find = (event) => {
    const { life, zoom, margin } = office.current
    if (!life) return null
    const rect = canvas.current.getBoundingClientRect(),
      scale = rect.width / canvas.current.offsetWidth || 1, // less than 1 on the monitor of the 3D room
      x = (event.clientX - rect.left) / scale - margin,
      y = (event.clientY - rect.top) / scale
    return personAt(life, x / zoom, y / zoom)?.id ?? null
  }
  const summary = agents.length
    ? agents.map((agent) => `${agent.name}: ${doing(agent, t).toLowerCase()}`).join(', ')
    : t('никого нет', 'nobody is here')
  if (failed)
    return (
      <p className="office-failed" role="status">
        {t(
          'Картинка офиса не загрузилась. Обновите страницу.',
          'The office picture did not load. Refresh the page.',
        )}
      </p>
    )
  return (
    <div className="office-view" ref={box}>
      <div className="office-stage">
        <canvas
          ref={canvas}
          role="img"
          aria-label={t('Офис: ', 'Office: ') + summary}
          className={hovered ? 'on-person' : ''}
          onPointerMove={(event) => event.pointerType === 'mouse' && setHovered(find(event))}
          onPointerLeave={() => setHovered(null)}
          onClick={(event) => onSelect(find(event))}
        />
        <div className="office-tip" ref={tip} hidden={!shown} aria-hidden="true">
          {shown && (
            <>
              <strong>{shown.name}</strong>
              <span>{doing(shown, t)}</span>
              <small>{shown.device}</small>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** The label follows a walking agent and stays inside the picture. */
function placeTip(tip, person, { zoom, margin }, plan) {
  if (!tip || !person || tip.hidden) return
  const head = headOf(person),
    half = tip.offsetWidth / 2 + 6,
    x = Math.max(
      half,
      Math.min(plan.width * TILE * zoom + 2 * margin - half, head.x * zoom + margin),
    ),
    above = head.y * zoom - BADGE * 1.9 - tip.offsetHeight,
    y = above > 4 ? above : (person.y + 4) * zoom
  tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(-50%)`
}
