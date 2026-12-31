'use client'
// The world in React: a <Room> has <Plate>s (paintings), a plate has living things and HTML in it.
// All coordinates are pixels of the painting file, whatever the screen is.
import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { burst, flames, light, motes, quad } from '../engine/fx'
import { hash } from '../engine/math'
import { Room as Place } from '../engine/room'
import { Node } from '../engine/view'
import { useRouter } from './router'

export const StageContext = createContext(null)
export const FrameContext = createContext(null)
export const RoomContext = createContext(null)
export const ViewContext = createContext(null)

export const useStage = () => useContext(StageContext)
export const useView = () => useContext(ViewContext)
export const cx = (...names) => names.filter(Boolean).join(' ')

/** { room, shot, go(shot, options), view, burst } of the place this component is in. */
export function useRoom() {
  const room = useContext(RoomContext)
  const shot = useSyncExternalStore(
    room.subscribe,
    () => room.shot,
    () => room.shot,
  )
  return useMemo(
    () => ({
      room,
      shot,
      go: (name, options) => room.go(name, options),
      skip: () => room.skip(),
      face: (x) => room.view.face(x),
      burst: (options) => burst(room.view, options),
    }),
    [room, shot],
  )
}

/** true since the moment the place is on the screen. */
export function useArrived() {
  const room = useContext(RoomContext)
  return useSyncExternalStore(
    room.subscribe,
    () => !!room.arrived,
    () => false,
  )
}

/** The size of the screen, { w, h }. */
export function useSize() {
  const stage = useStage()
  return useSyncExternalStore(
    (fn) => stage.on('size', fn),
    () => stage.size,
    () => stage.size,
  )
}

/**
 * A place. shots: see View.solve(), plus { plate: id of the painting, door, ms }.
 * light: [x, y] in parts of the picture, where colour starts from on the very first visit.
 */
export function Room({ shots, start, light: from, className, children }) {
  const stage = useStage()
  const frame = useContext(FrameContext)
  const [room] = useState(() => new Place(stage, { id: frame.key, shots, start: start ?? Object.keys(shots)[0] }))
  room.shots = shots
  useEffect(() => {
    room.light = from
    clearTimeout(room.farewell)
    frame.enter(room)
    return () => {
      // React may take a component off and put it straight back; a real farewell lasts longer
      room.farewell = setTimeout(() => {
        frame.leave(room)
        room.dispose()
      }, 60)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room])
  return (
    <RoomContext.Provider value={room}>
      <div className={cx('room', className)}>{children}</div>
    </RoomContext.Provider>
  )
}

/**
 * A painting of the place. name: file in public/world/art, variant: another hour or season of it,
 * blend: 0..1 how much of the variant is seen (without it the variant takes over completely).
 */
export function Plate({ id = 'main', name, variant, ms, children }) {
  const { room, shot } = useRoom()
  const view = useMemo(() => {
    const v = room.add(id, name)
    if (!v.plate.loading) v.variant = variant
    return v
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, id, name])
  useEffect(() => {
    if (variant && view.plate.loading) view.plate.turn(variant, { ms }).catch(() => {})
  }, [view, variant, ms])
  const seen = () => room.before === view
  const on = useSyncExternalStore(room.subscribe, seen, seen)
  // the things of another painting come together with it, not one by one
  const was = useRef({ shot, on, arriving: false })
  if (was.current.shot !== shot || was.current.on !== on) was.current = { shot, on, arriving: on && !was.current.on }
  return (
    <ViewContext.Provider value={view}>
      <div className="view" data-on={on} inert={room.plateOf(shot) !== id} data-arriving={was.current.arriving || undefined} style={{ '--flight': `${room.ms ?? 0}ms` }}>
        {children}
      </div>
    </ViewContext.Provider>
  )
}

function useLevel() {
  const stage = useStage()
  return useSyncExternalStore(
    (fn) => stage.on('level', fn),
    () => stage.level,
    () => null,
  )
}

/** A living thing made by the engine; it is made anew when `props` change. */
function useThing(make, props, ref) {
  const view = useView()
  const level = useLevel()
  const thing = useRef(null)
  const key = JSON.stringify(props)
  useEffect(() => {
    const one = make(view, props)
    thing.current = one
    return () => {
      thing.current = null
      one.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, level, key])
  useImperativeHandle(ref, () => ({
    get now() {
      return thing.current
    },
  }))
  return thing
}

/**
 * <Flames list={[{ at: [x, y], size: [w, h] }]} tint="fire" wide={3} /> : a hearth, torches, candles.
 * heat (one for all) or heats (a list) may change every render: flames catch and die softly.
 */
export const Flames = forwardRef(function Flames({ list, heat = 1, heats, ...props }, ref) {
  const thing = useThing(flames, { list: list.map(({ at, size, near }) => ({ at, size, near, heat: 0 })), ...props }, ref)
  useEffect(() => {
    list.forEach((one, i) => thing.current?.heat(i, heats?.[i] ?? one.heat ?? heat))
  })
  return null
})

/** <Motes kind="snow" box={[x0, y0, x1, y1]} near={[0.6, 0.8]} /> */
export const Motes = forwardRef(function Motes(props, ref) {
  useThing(motes, props, ref)
  return null
})

/** <Light at={[x, y]} kind="fire" color={[1, .6, .3]} power={1} reach={600} />, power may change every render. */
export const Light = forwardRef(function Light({ power = 1, ...props }, ref) {
  const thing = useThing(light, props, ref)
  const stage = useStage()
  const start = useRef(0)
  useEffect(() => {
    const from = start.current
    if (Math.abs(power - from) < 0.001) {
      if (thing.current) thing.current.power = power
      return
    }
    const flight = stage.tweens.run(450, (t) => {
      start.current = from + (power - from) * t
      if (thing.current) thing.current.power = start.current
    })
    return () => flight.stop()
  })
  return null
})

/** The paint itself moves: <Flow poly={[[x, y], ...]} stream={[0, -0.5]} />, sway={0.3} pin="top" or burn={1}, see engine/flow.js. */
export function Flow(props) {
  const view = useView()
  const key = JSON.stringify(props)
  useEffect(() => view.plate.flow.add(JSON.parse(key)), [view, key])
  return null
}

/** A piece of light or matter with its own shader, see quad() in engine/fx.js. */
export const Glow = forwardRef(function Glow({ live, uniforms, ...props }, ref) {
  const values = useRef(uniforms)
  values.current = uniforms
  const thing = useThing((view, p) => quad(view, { ...p, uniforms: values.current }), props, ref)
  useEffect(() => {
    if (!thing.current) return
    thing.current.live = live
    for (const [key, value] of Object.entries(uniforms ?? {})) thing.current.uniforms[key].value = value
  })
  return null
})

/**
 * HTML that stands in the painting. One of:
 *   rect={[x0, y0, x1, y1]}             a flat place facing the viewer: a sheet, a shelf, a page
 *   quad={[[x, y], [x, y], [x, y], [x, y]]}   a place in perspective: a table top, a side wall
 *   at={[x, y]} size={[w, h]}           a thing standing on a point (origin [0.5, 1] by default)
 *   at={[x, y]}                         a point; the element keeps its own size and is centred on it
 * shots: names of the shots it is seen in. In CSS var(--s) is the size of one picture pixel on the screen.
 */
export const Spot = forwardRef(function Spot(
  { as: Tag = 'div', rect, quad: corners, at, size, origin, near, lift, dense, box, shots, off, className, style, children, ...rest },
  ref,
) {
  const view = useView()
  const { room, shot: now } = useRoom()
  const element = useRef(null)
  const node = useRef(null)
  // a painting that is being left keeps its things as they were
  const shot = room.plateOf(now) === view.id ? now : view.shot
  const on = !off && (!shots || [shots].flat().includes(shot))
  const spec = { rect, quad: corners, at, size, origin, near, lift, dense, box }
  const key = JSON.stringify(spec)
  useImperativeHandle(ref, () => element.current)
  useLayoutEffect(() => {
    const one = new Node(view, element.current, JSON.parse(key))
    node.current = one
    view.nodes.add(one)
    return () => view.nodes.delete(one)
  }, [view, key])
  useLayoutEffect(() => {
    const one = node.current
    if (on && !one.on) {
      one.on = true
      one.measure()
      one.place(true)
    } else one.on = on
  }, [on])
  return (
    <Tag
      ref={element}
      className={cx('spot', at && !size && 'spot-point', className)}
      data-on={on}
      inert={!on}
      style={style}
      {...(Tag === 'button' ? { type: 'button' } : null)}
      {...rest}
    >
      {children}
    </Tag>
  )
})

/**
 * A place for a big thing before the eyes, told in pixels of the screen: useBox('desk', (w, h) => [x0, y0, x1, y1])
 * → { rect for <Spot>, w, h of the thing on the screen }. It goes along with every flight of the camera.
 */
export function useBox(shot, make) {
  const { room } = useRoom()
  const view = useView()
  const size = useSize()
  const [x0, y0, x1, y1] = make(size.w, size.h)
  const goal = view.solve(room.shots[shot])
  const k = goal.w / size.w
  const [left, top] = [goal.x - goal.w / 2, goal.y - (goal.w * size.h) / size.w / 2]
  return { rect: [x0, y0, x1, y1].map((v, i) => Math.round(((i % 2 ? top : left) + v * k) * 100) / 100), w: x1 - x0, h: y1 - y0 }
}

/**
 * A thing painted in the picture that can be pressed. It lights up under the pointer and has a ribbon with a name.
 * href makes it a real link, onPress a button. ribbon: 'top' | 'bottom' | false.
 */
export function Hot({ label, hint, href, onPress, glow, reach = 340, power = 0.75, color = [1, 0.8, 0.5], ribbon = 'bottom', className, style, children, ...place }) {
  const [lit, setLit] = useState(false)
  const router = useRouter()
  const rect = place.rect ?? (place.quad ? [place.quad[0][0], place.quad[0][1], place.quad[2][0], place.quad[2][1]] : null)
  const at = glow ?? (rect ? [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2] : place.at)
  const Tag = href ? 'a' : 'button'
  const delay = ((hash(label || href || 'hot') % 110) / 10).toFixed(1)
  return (
    <>
      <Light at={at} reach={reach} color={color} power={lit ? power : 0} />
      <Spot
        as={Tag}
        href={href && router.href(href)}
        onClick={onPress}
        aria-label={hint ? `${label}. ${hint}` : label}
        className={cx('hot', className)}
        data-lit={lit}
        style={{ ...style, '--glint': `${delay}s` }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setLit(true)}
        onPointerLeave={() => setLit(false)}
        onFocus={(e) => e.target.matches(':focus-visible') && setLit(true)}
        onBlur={() => setLit(false)}
        {...place}
      >
        {children}
        {ribbon && (
          <span className="ribbon" data-side={ribbon} aria-hidden="true">
            {label}
          </span>
        )}
      </Spot>
    </>
  )
}
