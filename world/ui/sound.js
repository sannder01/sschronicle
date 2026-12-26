'use client'
// The sound of the world, made on the spot: no files. Off until the lute is touched.
import { useEffect, useSyncExternalStore } from 'react'

const KEY = 'chronicle-world-sound'
let context = null
let master = null
let bed = null // what is heard all the time in this place
let wanted = null
let on = false
const users = new Set()
const tell = () => users.forEach((fn) => fn())

const noise = (() => {
  let buffer = null
  return () => {
    if (buffer) return buffer
    buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
    const data = buffer.getChannelData(0)
    let brown = 0
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1
      brown = (brown + 0.03 * white) / 1.03
      data[i] = brown * 3.2 + white * 0.06
    }
    return buffer
  }
})()

function wake() {
  if (context) return
  context = new AudioContext()
  master = context.createGain()
  master.gain.value = 0
  const soft = context.createDynamicsCompressor()
  master.connect(soft).connect(context.destination)
}

function hiss(out, { type = 'lowpass', at = 500, q = 0.6, gain = 0.2, slow = 0, deep = 0 }) {
  const source = context.createBufferSource()
  source.buffer = noise()
  source.loop = true
  source.loopStart = Math.random()
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.frequency.value = at
  filter.Q.value = q
  const level = context.createGain()
  level.gain.value = gain
  source.connect(filter).connect(level).connect(out)
  const parts = [source]
  if (slow) {
    const wave = context.createOscillator()
    const amount = context.createGain()
    wave.frequency.value = slow
    amount.gain.value = gain * deep
    wave.connect(amount).connect(level.gain)
    wave.start()
    parts.push(wave)
  }
  source.start(0, Math.random() * 3)
  return parts
}

/** A short grain of noise: a crackle, a step, a page. */
function grain(out, { type = 'bandpass', at = 1800, q = 1, gain = 0.2, attack = 0.002, hold = 0.03, to, when = 0 }) {
  const t = context.currentTime + when
  const source = context.createBufferSource()
  source.buffer = noise()
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.Q.value = q
  filter.frequency.setValueAtTime(at, t)
  if (to) filter.frequency.exponentialRampToValueAtTime(to, t + attack + hold)
  const level = context.createGain()
  level.gain.setValueAtTime(0.0001, t)
  level.gain.exponentialRampToValueAtTime(gain, t + attack)
  level.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold)
  source.connect(filter).connect(level).connect(out)
  source.start(t, Math.random() * 3, attack + hold + 0.05)
}

function tone(out, { at = 440, to, type = 'sine', gain = 0.12, attack = 0.01, hold = 0.6, when = 0 }) {
  const t = context.currentTime + when
  const wave = context.createOscillator()
  wave.type = type
  wave.frequency.setValueAtTime(at, t)
  if (to) wave.frequency.exponentialRampToValueAtTime(to, t + attack + hold)
  const level = context.createGain()
  level.gain.setValueAtTime(0.0001, t)
  level.gain.exponentialRampToValueAtTime(gain, t + attack)
  level.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold)
  wave.connect(level).connect(out)
  wave.start(t)
  wave.stop(t + attack + hold + 0.05)
}

/** Things that happen by themselves now and then: { every: seconds, run(out) } */
const crackle = { every: 0.22, run: (out) => grain(out, { at: 900 + Math.random() * 3600, q: 2.5, gain: 0.05 + Math.random() ** 3 * 0.4, hold: 0.012 + Math.random() * 0.03 }) }
const bird = {
  every: 4.5,
  run: (out) => {
    const base = 2300 + Math.random() * 1500
    for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) tone(out, { at: base * (1 + Math.random() * 0.2), to: base * (0.8 + Math.random() * 0.5), gain: 0.022, attack: 0.02, hold: 0.09, when: i * 0.13 })
  },
}
const drip = { every: 2.6, run: (out) => tone(out, { at: 620 + Math.random() * 700, to: 1500 + Math.random() * 500, gain: 0.05, attack: 0.004, hold: 0.12 }) }
const cricket = {
  every: 1.7,
  run: (out) => {
    for (let i = 0; i < 3; i++) tone(out, { at: 4300, type: 'triangle', gain: 0.008, attack: 0.01, hold: 0.035, when: i * 0.07 })
  },
}
const shimmer = {
  every: 2.4,
  run: (out) => {
    const notes = [523, 587, 659, 784, 880, 1047]
    tone(out, { at: notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.3 ? 2 : 1), gain: 0.02, attack: 0.3, hold: 2.6 })
  },
}
const clockwork = { every: 1, exact: true, run: (out) => grain(out, { at: 2600, q: 6, gain: 0.05, hold: 0.012 }) }
const pageTurn = { every: 7, run: (out) => grain(out, { at: 1500, to: 4200, q: 0.8, gain: 0.03, attack: 0.08, hold: 0.22 }) }
const bubble = { every: 0.5, run: (out) => tone(out, { at: 180 + Math.random() * 240, to: 420 + Math.random() * 400, gain: 0.03, attack: 0.01, hold: 0.07 }) }
const gust = { type: 'bandpass', at: 420, q: 0.5, gain: 0.16, slow: 0.07, deep: 0.8 }
const air = { type: 'lowpass', at: 300, gain: 0.12 }

const BEDS = {
  hearth: { hiss: [{ type: 'lowpass', at: 380, gain: 0.3, slow: 0.4, deep: 0.25 }, { ...gust, gain: 0.05 }], now: [crackle] },
  tower: { hiss: [gust, air], now: [bird] },
  towerNight: { hiss: [{ ...gust, gain: 0.2 }, air], now: [cricket] },
  hall: { hiss: [{ type: 'lowpass', at: 420, gain: 0.16, slow: 0.13, deep: 0.35 }], now: [{ ...crackle, every: 0.7 }] },
  garden: { hiss: [{ type: 'bandpass', at: 900, q: 0.4, gain: 0.07, slow: 0.09, deep: 0.6 }], now: [bird, drip] },
  cave: { hiss: [{ type: 'lowpass', at: 170, gain: 0.35 }], now: [drip, shimmer] },
  square: { hiss: [gust, { type: 'bandpass', at: 640, q: 0.4, gain: 0.05, slow: 0.21, deep: 0.5 }], now: [clockwork, bird] },
  sky: { hiss: [{ ...gust, at: 300 }], now: [shimmer] },
  library: { hiss: [air], now: [pageTurn] },
  lab: { hiss: [air, { type: 'highpass', at: 5200, gain: 0.02, slow: 0.3, deep: 0.8 }], now: [bubble] },
  forge: { hiss: [{ type: 'lowpass', at: 330, gain: 0.32, slow: 0.3, deep: 0.4 }], now: [{ ...crackle, every: 0.4 }, { every: 3.3, run: (out) => (tone(out, { at: 2100, gain: 0.03, attack: 0.002, hold: 0.5 }), grain(out, { at: 3000, q: 3, gain: 0.08, hold: 0.03 })) }] },
  cell: { hiss: [{ ...air, gain: 0.07 }], now: [{ ...crackle, every: 1.6 }] },
  hill: { hiss: [{ ...gust, gain: 0.24 }], now: [bird, { ...shimmer, every: 4 }] },
}

function lay(name) {
  bed?.stop()
  bed = null
  if (!on || !context || !BEDS[name]) return
  const out = context.createGain()
  out.gain.value = 0
  out.gain.linearRampToValueAtTime(1, context.currentTime + 1.6)
  out.connect(master)
  const spec = BEDS[name]
  const sources = spec.hiss.flatMap((one) => hiss(out, one))
  const timers = new Set()
  const loop = (one) => {
    const timer = setTimeout(
      () => {
        timers.delete(timer)
        if (!document.hidden) one.run(out)
        loop(one)
      },
      one.every * 1000 * (one.exact ? 1 : 0.3 + Math.random() * 1.6),
    )
    timers.add(timer)
  }
  spec.now.forEach(loop)
  bed = {
    stop() {
      timers.forEach(clearTimeout)
      out.gain.cancelScheduledValues(context.currentTime)
      out.gain.setValueAtTime(out.gain.value, context.currentTime)
      out.gain.linearRampToValueAtTime(0, context.currentTime + 0.9)
      setTimeout(() => {
        sources.forEach((s) => s.stop())
        out.disconnect()
      }, 1100)
    },
  }
}

const SHOTS = {
  press: (o) => grain(o, { at: 700, q: 1.4, gain: 0.22, hold: 0.05 }),
  page: (o) => (grain(o, { at: 900, to: 5200, q: 0.7, gain: 0.2, attack: 0.09, hold: 0.24 }), grain(o, { at: 2400, q: 0.8, gain: 0.1, hold: 0.06, when: 0.3 })),
  paper: (o) => (grain(o, { at: 3200, q: 0.8, gain: 0.12, hold: 0.07 }), grain(o, { at: 2300, q: 0.8, gain: 0.1, hold: 0.09, when: 0.08 })),
  seal: (o) => (grain(o, { type: 'lowpass', at: 240, gain: 0.9, hold: 0.13 }), grain(o, { at: 1500, q: 1.5, gain: 0.12, hold: 0.05, when: 0.05 })),
  clasp: (o) => (grain(o, { at: 3600, q: 8, gain: 0.4, hold: 0.02 }), grain(o, { at: 1900, q: 7, gain: 0.3, hold: 0.03, when: 0.07 })),
  book: (o) => (grain(o, { type: 'lowpass', at: 330, gain: 0.6, hold: 0.2 }), grain(o, { at: 1200, to: 2600, q: 0.7, gain: 0.1, attack: 0.1, hold: 0.3 })),
  drawer: (o) => (grain(o, { at: 420, to: 760, q: 1.1, gain: 0.34, attack: 0.1, hold: 0.3 }), grain(o, { type: 'lowpass', at: 260, gain: 0.6, hold: 0.09, when: 0.4 })),
  water: (o) => {
    for (let i = 0; i < 9; i++) tone(o, { at: 500 + Math.random() * 900, to: 900 + Math.random() * 900, gain: 0.05, attack: 0.006, hold: 0.09, when: i * 0.06 + Math.random() * 0.04 })
    grain(o, { at: 2600, q: 0.5, gain: 0.09, attack: 0.14, hold: 0.5 })
  },
  spark: (o) => [1319, 1760, 2637].forEach((at, i) => tone(o, { at, gain: 0.05, attack: 0.004, hold: 0.5, when: i * 0.055 })),
  chime: (o) => [523, 659, 784, 1047].forEach((at, i) => tone(o, { at, gain: 0.08, attack: 0.006, hold: 1.5, when: i * 0.1 })),
  flame: (o) => grain(o, { at: 300, to: 1500, q: 0.6, gain: 0.35, attack: 0.05, hold: 0.35 }),
  stone: (o) => (grain(o, { type: 'lowpass', at: 160, gain: 1, attack: 0.05, hold: 0.7 }), grain(o, { at: 500, q: 0.8, gain: 0.14, attack: 0.1, hold: 0.6 })),
  step: (o) => grain(o, { type: 'lowpass', at: 210, gain: 0.5, hold: 0.09 }),
  bell: (o) => [880, 1320, 2217].forEach((at, i) => tone(o, { at, gain: 0.1 / (i + 1), attack: 0.003, hold: 1.4 })),
  whoosh: (o) => grain(o, { at: 260, to: 1700, q: 0.5, gain: 0.3, attack: 0.28, hold: 0.55 }),
}

export const sound = {
  get on() {
    return on
  },
  set(value) {
    on = value
    localStorage.setItem(KEY, value ? 'on' : 'off')
    if (value) {
      wake()
      context.resume()
      master.gain.cancelScheduledValues(context.currentTime)
      master.gain.linearRampToValueAtTime(0.55, context.currentTime + 0.4)
      lay(wanted)
    } else if (context) {
      master.gain.cancelScheduledValues(context.currentTime)
      master.gain.setValueAtTime(master.gain.value, context.currentTime)
      master.gain.linearRampToValueAtTime(0, context.currentTime + 0.3)
      lay(null)
    }
    tell()
  },
  /** play('page'): press page paper seal clasp book drawer water spark chime flame stone step bell whoosh */
  play(name) {
    if (on && context?.state === 'running') SHOTS[name]?.(master)
  },
  /** Two notes that are heard even when the world is silent: the end of a focus run. */
  alarm() {
    wake()
    context.resume()
    const level = context.createGain()
    level.gain.value = 1
    level.connect(context.destination)
    tone(level, { at: 660, gain: 0.2, hold: 0.5 })
    tone(level, { at: 880, gain: 0.2, hold: 0.7, when: 0.22 })
  },
}

/** What is heard in this place: useBed('hearth'). Names: BEDS above. */
export function useBed(name) {
  useEffect(() => {
    wanted = name
    lay(name)
    return () => {
      if (wanted !== name) return
      wanted = null
      lay(null)
    }
  }, [name])
}

export const useSoundOn = () =>
  useSyncExternalStore(
    (fn) => (users.add(fn), () => users.delete(fn)),
    () => on,
    () => false,
  )
