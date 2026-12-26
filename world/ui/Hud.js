'use client'
// Things that are at hand in every place: the compass (where to go), the crystal (a spell: add or find),
// the flute (sound), the candle of the focus timer, and the ribbon that leads one step back.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useData } from '../data/store'
import { PLACES, placeByKey } from '../data/places'
import { useBackStep } from './back'
import { mmss, useTimer } from './focus'
import { Circle } from './Magic'
import { useRouter } from './router'
import { useStage } from './scene'
import { sound, useSoundOn } from './sound'
import { Spell } from './Spell'
import { Icon, Prop, useHaze } from './things'
import { useWorld } from './World'

export const PLACE_ICONS = {
  home: 'tower', tasks: 'note', habits: 'sprout', challenges: 'dungeon', schedule: 'clock', calendar: 'orbit', board: 'map', learning: 'bookOpen', notes: 'archive',
  diary: 'book', lab: 'flask', brain: 'crystals', office: 'golem', progress: 'laurels', profile: 'chest', focus: 'candle', portals: 'portal',
}

/** What waits in each place: { tasks: 3, habits: 2, ... } */
export function useWaiting() {
  const { data } = useData('/api/hub', { stale: 30000 })
  if (!data) return {}
  const { tasks, habits, schedule, challenges, experiments } = data
  return {
    tasks: tasks?.today_open,
    habits: habits && habits.scheduled_today - habits.done_today,
    schedule: schedule && Math.max(0, schedule.today_total - schedule.today_done),
    challenges: challenges?.active,
    lab: experiments?.drafts,
  }
}

export function Hud() {
  const { t } = useWorld()
  const router = useRouter()
  const step = useBackStep()
  const key = router.place?.key ?? 'home'
  const [open, setOpen] = useState(null) // 'compass' | 'spell'
  const on = useSoundOn()
  const stage = useStage()
  const close = useSyncExternalStore(
    (fn) => stage.on('shot', fn),
    () => !!stage.room?.shots[stage.room.shot]?.close,
  )

  // the spell answers to its keys anywhere, in the Russian layout too
  useEffect(() => {
    const press = (e) => {
      if (e.code !== 'KeyK' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.defaultPrevented) return
      e.preventDefault()
      setOpen((old) => (old === 'spell' ? null : 'spell'))
    }
    const call = (e) => setOpen(e.detail === 'compass' ? 'compass' : 'spell')
    window.addEventListener('keydown', press)
    window.addEventListener('chronicle:world-open', call)
    return () => {
      window.removeEventListener('keydown', press)
      window.removeEventListener('chronicle:world-open', call)
    }
  }, [])

  return (
    <>
      <div className="hud" data-close={close || undefined}>
        {step ? (
          <button type="button" className="hud-back" onClick={step.run}>
            <Icon name="back" />
            <span>{step.label}</span>
          </button>
        ) : (
          key !== 'home' && (
            <a className="hud-back" href={router.href('/app')}>
              <Icon name="tower" />
              <span>{t('В башню', 'To the tower')}</span>
            </a>
          )
        )}
        <div className="hud-top">
          <Candle />
          <button type="button" className="hud-thing hud-lute" aria-pressed={on} onClick={() => sound.set(!on)} aria-label={on ? t('Выключить звук', 'Turn the sound off') : t('Включить звук', 'Turn the sound on')}>
            <Prop name="hud-lute" />
            <Icon name={on ? 'sound' : 'mute'} />
          </button>
        </div>
        <button
          type="button"
          className="hud-thing hud-compass"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('chronicle:world-guide', { detail: false }))
            setOpen('compass')
          }}
          onPointerEnter={(e) => e.pointerType === 'mouse' && window.dispatchEvent(new CustomEvent('chronicle:world-guide', { detail: true }))}
          onPointerLeave={() => window.dispatchEvent(new CustomEvent('chronicle:world-guide', { detail: false }))}
          onFocus={(e) => e.target.matches(':focus-visible') && window.dispatchEvent(new CustomEvent('chronicle:world-guide', { detail: true }))}
          onBlur={() => window.dispatchEvent(new CustomEvent('chronicle:world-guide', { detail: false }))}
          aria-haspopup="dialog"
        >
          <Prop name="hud-compass" />
          <span>{t('Все места', 'All places')}</span>
        </button>
        <button type="button" className="hud-thing hud-crystal" onClick={() => setOpen('spell')} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">
          <Prop name="hud-crystal" />
          <span>{t('Заклинание', 'Spell')}</span>
        </button>
      </div>
      {open === 'compass' && <Compass here={key} onClose={() => setOpen(null)} />}
      {open === 'spell' && <Spell onClose={() => setOpen(null)} />}
      <Frames />
    </>
  )
}
export const callSpell = () => window.dispatchEvent(new CustomEvent('chronicle:world-open', { detail: 'spell' }))
export const callCompass = () => window.dispatchEvent(new CustomEvent('chronicle:world-open', { detail: 'compass' }))

/** The running focus timer: a candle that melts. */
function Candle() {
  const { t } = useWorld()
  const router = useRouter()
  const { run, left, share, paused } = useTimer()
  if (!run) return null
  const label = run.kind === 'break' ? t('Перерыв', 'Break') : (run.task?.title ?? t('Фокус', 'Focus'))
  return (
    <a className="hud-candle" href={router.href('/app/focus')} data-paused={paused || undefined} aria-label={`${label}: ${mmss(left)}`}>
      <i style={{ '--left': 1 - share }} aria-hidden="true">
        <b />
      </i>
      <span>{mmss(left)}</span>
    </a>
  )
}

const OUTER = ['tasks', 'schedule', 'calendar', 'board', 'notes', 'diary', 'learning', 'progress', 'challenges', 'habits']
const INNER = ['home', 'lab', 'brain', 'office', 'profile', 'focus']

/** The big compass: every place is a mark on its dial, the needle looks where you are about to go. */
function Compass({ here, onClose }) {
  const { t, lang } = useWorld()
  const router = useRouter()
  const waiting = useWaiting()
  const dialog = useRef(null)
  const needle = useRef(0)
  const [aim, setAim] = useState(here)
  useHaze(true, { blur: 8, dim: 0.42 })
  useEffect(() => {
    const d = dialog.current
    const back = document.activeElement
    if (!d.open) d.showModal()
    d.querySelector('[aria-current]')?.focus({ preventScroll: true })
    sound.play('clasp')
    return () => back?.isConnected && back.focus({ preventScroll: true })
  }, [])
  const marks = [
    ...OUTER.map((key, i) => ({ key, ring: 'outer', a: (i / OUTER.length) * 360 })),
    ...INNER.map((key, i) => ({ key, ring: 'inner', a: (i / INNER.length) * 360 })),
  ]
  const goal = marks.find((m) => m.key === aim)?.a ?? 0
  // the needle takes the short way round
  needle.current += ((goal - needle.current + 540) % 360) - 180
  const place = placeByKey[aim] ?? placeByKey.home
  return (
    <dialog
      ref={dialog}
      className="compass"
      aria-label={t('Все места', 'All places')}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => (e.target === dialog.current || e.target.closest('a')) && onClose()}
    >
      <nav className="compass-dial" lang={lang}>
        <span className="compass-brass" aria-hidden="true" />
        <Circle seed="compass" star={8} runes={40} turn={0} className="compass-rose" />
        <i className="compass-needle" style={{ rotate: `${needle.current}deg` }} aria-hidden="true" />
        {marks.map(({ key, ring, a }) => (
          <a
            key={key}
            href={router.href(key)}
            className="compass-mark"
            data-ring={ring}
            aria-current={key === here ? 'page' : undefined}
            style={{ '--a': `${a}deg` }}
            onPointerEnter={() => setAim(key)}
            onFocus={() => setAim(key)}
          >
            <Icon name={PLACE_ICONS[key]} />
            <span>{t(...placeByKey[key].name)}</span>
            {waiting[key] > 0 && <small>{waiting[key] > 99 ? '99+' : waiting[key]}</small>}
          </a>
        ))}
        <p className="compass-words" aria-hidden="true">
          <b>{t(...place.place)}</b>
          {t(...place.motto)}
        </p>
        <a className="compass-hill" href={router.href('portals')} onPointerEnter={() => setAim('portals')}>
          <Icon name="portal" />
          {t('Холм порталов', 'Hill of portals')}
        </a>
      </nav>
    </dialog>
  )
}

/** Frames per second in the corner, when asked for in the settings. */
function Frames() {
  const stage = useStage()
  const shown = useSyncExternalStore(
    (fn) => (window.addEventListener('chronicle:world-fps', fn), () => window.removeEventListener('chronicle:world-fps', fn)),
    () => localStorage.getItem('chronicle-world-fps') === 'on',
    () => false,
  )
  const [fps, setFps] = useState(0)
  useEffect(() => (shown ? stage.on('fps', setFps) : undefined), [stage, shown])
  if (!shown) return null
  return (
    <output className="hud-fps" aria-hidden="true">
      {Math.round(fps)} fps · {stage.level.key}
    </output>
  )
}
export const allPlaces = PLACES
