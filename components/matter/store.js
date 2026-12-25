'use client'
// The quiet line between the pages and the scene. Pages say what they have in numbers, types
// and dates (never texts); the scene listens. In the other styles nobody listens and nothing
// here loads three.js.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../AppContext'

const state = { data: {}, stage: null, stages: [], highlight: 0, overlay: null }
const listeners = new Set()
const say = (event) => listeners.forEach((listener) => listener(event))

export const matterState = () => state
export function listen(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
/** What a space is made of now: tell('tasks', { tasks: [...], done: 3 }) */
export function tell(section, data) {
  state.data[section] = data
  say({ type: 'data', section })
}
/** Lifts one group of cubes: the row under the pointer. 0 lets it down. */
export function highlight(group) {
  if (state.highlight === (group || 0)) return
  state.highlight = group || 0
  say({ type: 'highlight' })
}
/** The scene turns to another space before its page has even arrived; null turns it back. */
export function headFor(section) {
  say({ type: 'head', section })
}
export function stir(amount) {
  say({ type: 'stir', amount })
}
/** Another form for a while, over whatever the page shows: the focus timer, the sleeping cat. */
export function overlay(name, data) {
  state.overlay = name ? { name, data } : null
  say({ type: 'overlay' })
}
/** The newest box wins: an opened menu takes the scene over and gives it back when it closes. */
export function addStage(element) {
  state.stages.push(element)
  state.stage = element
  say({ type: 'stage' })
  return () => {
    state.stages = state.stages.filter((other) => other !== element)
    state.stage = state.stages[state.stages.length - 1] || null
    say({ type: 'stage' })
  }
}

/** The place has moved by itself, without a scroll or a resize. */
export function moved() {
  say({ type: 'moved' })
}

/** Keeps the scene in step with a page's numbers. `data` may be null while they load. */
export function useMatterData(section, data) {
  const json = data ? JSON.stringify(data) : null
  useEffect(() => {
    if (json) tell(section, JSON.parse(json))
  }, [section, json])
}

/**
 * The place on a page where the form stands. An empty box laid out by CSS; the scene draws
 * itself exactly there, behind the page. Only the matter style has it.
 */
export function Stage(props) {
  const { style } = useApp() || {}
  return style === 'matter' ? <StageBox {...props} /> : null
}
/** edge: what is drawn past the place is cut ("hard") or melts away ("soft"). */
export function StageBox({ className = '', children, ratioFor, edge }) {
  const ref = useRef(null)
  useEffect(() => addStage(ref.current), [])
  useEffect(moved, [edge])
  // a form that must have the very shape of its place: the frame around a note
  useEffect(() => {
    if (!ratioFor) return
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect,
        ratio = Math.round((width / height) * 50) / 50
      if (width && height && state.data[ratioFor]?.ratio !== ratio) tell(ratioFor, { ratio })
    })
    watcher.observe(ref.current)
    return () => watcher.disconnect()
  }, [ratioFor])
  return (
    <div
      ref={ref}
      className={`matter-stage ${className}`}
      data-edge={edge}
      aria-hidden={children ? undefined : true}
    >
      {children}
    </div>
  )
}

/** A phone held upright: some forms are laid out differently there. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const media = matchMedia('(max-width: 860px)'),
      read = () => setNarrow(media.matches)
    read()
    media.addEventListener('change', read)
    return () => media.removeEventListener('change', read)
  }, [])
  return narrow
}
