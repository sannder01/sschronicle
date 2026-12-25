'use client'
// Board: the graph keeps its own layout, gestures and labels (d3-force and SVG); the matter only
// stands under its dots. The stage is a square of the graph's world, so panning and zooming
// move the stage and nothing has to be built again; when dots move, their new places are sent.
import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '../AppContext'
import { WORLD } from './forms/molecule'
import { highlight, matterState, moved, Stage, tell } from './store'

const EVERY = 60

/**
 * svg: the graph's element, cam: { x, y, k }, nodes: id -> { x, y, r } of the simulation.
 * Returns the stage to put inside the graph, `camera()` to call when the view has moved and
 * `ticked()` when the dots have.
 */
export function useMolecule({ cam, nodes, graph, hover, width }) {
  const on = useApp().style === 'matter',
    box = useRef(null),
    numbers = useRef(new Map()),
    latest = useRef(null),
    sent = useRef({ at: 0, timer: 0 })
  latest.current = { on, graph, width }

  // names of the graph can be negative or huge, the video card likes small numbers
  const number = (id) => {
    const map = numbers.current
    if (!map.has(id)) map.set(id, map.size + 1)
    return map.get(id)
  }

  const api = useMemo(() => {
    const send = () => {
      const { graph: now, width: thick } = latest.current
      sent.current.at = performance.now()
      sent.current.timer = 0
      tell('board', {
        width: thick,
        atoms: now.nodes.flatMap((item) => {
          const at = nodes.current.get(item.id)
          if (!at) return []
          return {
            id: number(item.id),
            x: Math.round(at.x * 10) / 10,
            y: Math.round(at.y * 10) / 10,
            r: at.r,
            folder: item.kind === 'folder',
            done: item.done,
            hot: item.raw?.priority === 'high',
          }
        }),
        bonds: now.edges.map((edge) => [number(edge.from_id), number(edge.to_id)]),
      })
    }
    return {
      camera() {
        const node = box.current?.querySelector('.matter-stage')
        if (!node) return
        const { x, y, k } = cam.current,
          size = WORLD * k
        node.style.width = node.style.height = `${size}px`
        node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`
        moved()
      },
      ticked() {
        // a still picture cannot follow: there the page's own dots stay visible
        if (!latest.current.on || !matterState().engine) return
        const { at, timer } = sent.current
        if (timer) return
        sent.current.timer = setTimeout(send, Math.max(0, EVERY - (performance.now() - at)))
      },
    }
    // refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!on) return
    api.camera()
    // the scene may wake up later than the page
    const early = setInterval(() => {
      if (!matterState().engine) return
      clearInterval(early)
      api.ticked()
    }, 200)
    const { current } = sent
    return () => {
      clearInterval(early)
      clearTimeout(current.timer)
      current.timer = 0
    }
  }, [on, api])
  useEffect(() => {
    if (on) highlight(hover == null ? 0 : number(hover))
  }, [on, hover])
  useEffect(() => () => highlight(0), [])

  const stage = on && (
    <div className="molecule-box" ref={box} aria-hidden="true">
      <Stage className="molecule-stage" edge="hard" />
    </div>
  )
  return { stage, ...api }
}
