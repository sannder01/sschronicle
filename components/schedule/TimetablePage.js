'use client'
// Daily routine that repeats every week (Mon–Sat, Sunday when used): wake up, workout, study…
// Desktop: a side column (now, next, today's progress, hours per category) and a week grid with
// the days of the current week on top; every item is its own card, so two classes in a row read
// as two. Phone: day tabs with the first start time, then the day as a time column and cards,
// with long free windows drawn as hatched blocks. Today's items can be ticked off per date.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { boardRows } from '@/components/matter/numbers'
import { Stage, useMatterData } from '@/components/matter/store'
import { plural } from '@/components/plural'
import { useApp } from '@/components/AppContext'
import { useOpenNew } from '@/components/search'
import { Button, EmptyState, ErrorState, LoadingState } from '@/components/ui'
import Icon from '@/components/Icon'
import { api } from '@/lib/client'
import { todayInZone as dateInZone } from '@/lib/dates'
import TimetableEditor from './TimetableEditor'
import FilmSchedule from './FilmSchedule'
import { DAYS, KINDS, entryLanes, fmt, kindLabel, todayInZone, breakLabel } from './timetable-shape'
import './timetable.css'

const HOUR_PX = 76
const GAP_PX = 1 // space above and below every block, so back-to-back items stay apart
const VIEW_KEY = 'chronicle.timetable.view' // 'day' or 'week', the computer's choice
const BIG_GAP = 30 // free windows from this many minutes get their own hatched block on the phone

function useWide() {
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const media = matchMedia('(min-width: 900px)'),
      update = () => setWide(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return wide
}

/** The calendar date of weekday n in the week of `today` (YYYY-MM-DD, weekday 1–7). */
function dateOfWeekday(today, todayWeekday, n) {
  const [y, m, d] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + (n - todayWeekday)))
}

/** Minutes of free time between consecutive items of one day. */
function freeBetween(list) {
  let free = 0,
    end = null
  for (const e of list) {
    if (end != null && e.start_min > end) free += e.start_min - end
    end = end == null ? e.end_min : Math.max(end, e.end_min)
  }
  return free
}

function DoneButton({ entry, done, onToggle, t }) {
  return (
    <button
      className="tt-check"
      aria-pressed={done}
      aria-label={
        done
          ? t('Снять отметку: ', 'Unmark: ') + entry.title
          : t('Отметить сделанным: ', 'Mark done: ') + entry.title
      }
      onClick={(e) => {
        e.stopPropagation()
        onToggle(entry)
      }}
    >
      <Icon name="check" size={13} />
    </button>
  )
}

export default function TimetablePage() {
  const { t, style, settings, notify } = useApp(),
    wide = useWide()
  const zone = settings?.timezone || 'UTC'
  const [entries, setEntries] = useState(null),
    [error, setError] = useState(null),
    [editing, setEditing] = useState(null),
    [now, setNow] = useState(() => todayInZone(zone)),
    [date, setDate] = useState(() => dateInZone(zone)),
    [done, setDone] = useState(() => new Set()),
    [day, setDay] = useState(null),
    [ghost, setGhost] = useState(null)
  const pending = useRef(new Map())
  // on a computer: the phone-style day (default) or the whole week as a grid
  const [view, setViewState] = useState('day')
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === 'week') setViewState('week')
    } catch {}
  }, [])
  const setView = (next) => {
    setViewState(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {}
  }

  const load = useCallback(async () => {
    setError(null)
    try {
      setEntries(await api('/api/timetable'))
    } catch (err) {
      setError(err)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])
  // the clock for "now" and "next", in the user's time zone; a new date reloads the ticks
  useEffect(() => {
    const tick = () => {
      setNow(todayInZone(zone))
      setDate(dateInZone(zone))
    }
    tick()
    const id = setInterval(tick, 30000)
    return () => clearInterval(id)
  }, [zone])
  useEffect(() => {
    let alive = true
    pending.current = new Map()
    api('/api/timetable/done?day=' + date)
      .then((r) => {
        if (!alive) return
        // ticks made while this was loading win over the loaded list
        const set = new Set(r.entry_ids)
        for (const [id, on] of pending.current) on ? set.add(id) : set.delete(id)
        setDone(set)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [date])
  const selectedDay = day ?? (now.weekday <= 6 ? now.weekday : 1)

  async function toggleDone(entry) {
    const next = !done.has(entry.id)
    const flip = (on) =>
      setDone((set) => {
        const copy = new Set(set)
        on ? copy.add(entry.id) : copy.delete(entry.id)
        return copy
      })
    flip(next)
    pending.current.set(entry.id, next)
    try {
      await api(`/api/timetable/${entry.id}/done`, {
        method: 'PUT',
        body: { day: date, done: next },
      })
    } catch {
      flip(!next)
      pending.current.set(entry.id, !next)
      notify(t('Не удалось сохранить отметку', 'Could not save the mark'), 'error')
    }
  }

  // Sunday shows up only when something is planned on it
  const days = useMemo(
    () => DAYS.filter((d) => d.n <= 6 || entries?.some((e) => e.weekday === 7)),
    [entries],
  )
  const byDay = useMemo(() => {
    const map = new Map(DAYS.map((d) => [d.n, []]))
    for (const e of entries || []) map.get(e.weekday)?.push(e)
    for (const list of map.values()) list.sort((a, b) => a.start_min - b.start_min || a.id - b.id)
    return map
  }, [entries])

  // hours per category over the week
  const categories = useMemo(() => {
    const sums = new Map()
    for (const e of entries || [])
      sums.set(e.kind, (sums.get(e.kind) || 0) + e.end_min - e.start_min)
    const total = [...sums.values()].reduce((a, b) => a + b, 0)
    return KINDS.filter((k) => sums.get(k.value)).map((k) => ({
      kind: k.value,
      minutes: sums.get(k.value),
      share: sums.get(k.value) / Math.max(1, total),
    }))
  }, [entries])

  // now / next / today's progress
  const today = byDay.get(now.weekday) || []
  const current = today.find((e) => e.start_min <= now.minutes && now.minutes < e.end_min)
  const started = today.some((e) => e.start_min <= now.minutes)
  const laterToday = today.find((e) => e.start_min > now.minutes)
  // only items with a tick count in today's progress (classes can go without one)
  const checkable = (e) => e.checkable !== false
  const todayTicks = today.filter(checkable)
  const doneToday = todayTicks.filter((e) => done.has(e.id)).length
  let upcoming = laterToday,
    upcomingDay = now.weekday
  if (!upcoming)
    for (let i = 1; i <= 7 && !upcoming; i++) {
      const d = ((now.weekday - 1 + i) % 7) + 1
      upcoming = byDay.get(d)?.[0]
      upcomingDay = d
    }
  // the station board of the matter style: when it starts and how long until then
  const daysAway = upcoming && !laterToday ? (upcomingDay - now.weekday + 7) % 7 || 7 : 0,
    board = entries ? boardRows(upcoming, daysAway, now.minutes) : null
  useMatterData('schedule', board && { rows: board, narrow: !wide })
  const dayName = (n) => {
    const d = DAYS.find((x) => x.n === n)
    return t(d.ruFull, d.enFull)
  }
  const locale = t('ru-RU', 'en-US')
  const monthTitle = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(dateOfWeekday(date, now.weekday, now.weekday))
    .replace(/\s*г\.$/, '')
    .replace(/^./, (c) => c.toUpperCase())

  // week grid range: the hours actually used (at least six), 8:00–18:00 for an empty week
  const range = useMemo(() => {
    const list = entries || []
    if (!list.length) return { from: 8 * 60, to: 18 * 60 }
    const from = Math.min(...list.map((e) => Math.floor(e.start_min / 60) * 60))
    const to = Math.max(...list.map((e) => Math.ceil(e.end_min / 60) * 60))
    return { from, to: Math.min(1440, Math.max(to, from + 6 * 60)) }
  }, [entries])
  const hours = []
  for (let m = range.from; m < range.to; m += 60) hours.push(m)

  // a new item takes the most common length and category, e.g. a 50-minute class
  const mostCommon = (values = [], fallback) => {
    const counts = new Map()
    for (const v of values) counts.set(v, (counts.get(v) || 0) + 1)
    let best = fallback,
      top = 0
    for (const [v, c] of counts) if (c > top) [best, top] = [v, c]
    return best
  }
  const usualLength = mostCommon(
    entries?.map((e) => e.end_min - e.start_min),
    60,
  )
  const usualKind = mostCommon(
    entries?.map((e) => e.kind),
    'other',
  )
  const newEntry = (weekday, start) => {
    const s = start ?? 9 * 60
    setEditing({
      weekdays: [weekday ?? selectedDay],
      start_min: s,
      end_min: Math.min(1440, s + usualLength),
      title: '',
      kind: usualKind,
      room: '',
      teacher: '',
      note: '',
      color: 'accent',
    })
  }
  useOpenNew(() => newEntry())

  if (error) return <ErrorState error={error} onRetry={load} t={t} />
  if (!entries) return <LoadingState />

  const percent = (part, whole) => Math.round((100 * part) / Math.max(1, whole))
  const whenLabel = (n) =>
    n === now.weekday
      ? t('сегодня', 'today')
      : n === (now.weekday % 7) + 1
        ? t('завтра', 'tomorrow')
        : dayName(n).toLowerCase()
  const hoursLabel = (min) => breakLabel(min, t)

  const boardNote = style === 'matter' && (
    <p className="tt-board-note">
      {upcoming ? (
        <>
          <span>
            <strong>{upcoming.title}</strong>
            {upcoming.room && <span>{upcoming.room}</span>}
          </span>
          <span>
            {board[1].inDays
              ? t(
                  `${plural(daysAway, ['день', 'дня', 'дней'])} до начала, ${whenLabel(upcomingDay)}`,
                  `${daysAway === 1 ? 'day' : 'days'} to go, ${whenLabel(upcomingDay)}`,
                )
              : laterToday
                ? t('до начала', 'to go')
                : t(`до начала, ${whenLabel(upcomingDay)}`, `to go, ${whenLabel(upcomingDay)}`)}
          </span>
        </>
      ) : (
        <span>{t('Сейчас', 'Now')}</span>
      )}
    </p>
  )

  // ---------- side column ----------
  const nowCard = (
    <section className="tt-hero" aria-live="polite">
      <div className="tt-hero-top">
        <span className="tt-hero-time">
          {current
            ? `${fmt(current.start_min)} – ${fmt(current.end_min)}`
            : t('Сейчас', 'Now') + ' · ' + fmt(now.minutes)}
        </span>
        {current ? (
          <span className="tt-pill">
            <Icon name="clock" size={12} />
            {t('ещё ', '') + breakLabel(current.end_min - now.minutes, t) + t('', ' left')}
          </span>
        ) : (
          laterToday && (
            <span className="tt-pill">
              <Icon name="clock" size={12} />
              {t('через ', 'in ') + breakLabel(laterToday.start_min - now.minutes, t)}
            </span>
          )
        )}
      </div>
      <strong className="tt-hero-title">
        {current
          ? current.title
          : !today.length
            ? t('Свободный день', 'A free day')
            : !started
              ? t('Пока свободно', 'Free for now')
              : laterToday
                ? t('Свободное время', 'Free time')
                : t('На сегодня всё', 'That is all for today')}
      </strong>
      <span className="tt-hero-sub">
        {current
          ? [current.room, kindLabel(current.kind, t)].filter(Boolean).join(' · ')
          : !today.length
            ? t('На сегодня ничего не запланировано', 'Nothing planned for today')
            : laterToday
              ? t('Дальше: ', 'Next: ') + laterToday.title
              : t('Можно отдыхать', 'Time to rest')}
      </span>
      {current && (
        <div
          className="tt-progress"
          role="progressbar"
          aria-label={t('Прошло времени', 'Time passed')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent(
            now.minutes - current.start_min,
            current.end_min - current.start_min,
          )}
        >
          <div
            style={{
              width:
                percent(now.minutes - current.start_min, current.end_min - current.start_min) + '%',
            }}
          />
        </div>
      )}
      {current && checkable(current) && (
        <div className="tt-hero-actions">
          <button
            className="tt-hero-btn"
            aria-pressed={done.has(current.id)}
            onClick={() => toggleDone(current)}
          >
            {done.has(current.id) ? t('Сделано', 'Done') : t('Отметить', 'Mark done')}
          </button>
          <button className="tt-hero-btn ghost" onClick={() => setEditing(current)}>
            {t('Подробнее', 'Details')}
          </button>
        </div>
      )}
    </section>
  )

  const nextCard = (
    <section className="panel tt-side-card">
      <span className="eyebrow">{t('Далее', 'Next')}</span>
      {upcoming ? (
        <button className="tt-next" onClick={() => setEditing(upcoming)}>
          <span className="tt-next-time">
            <b>{fmt(upcoming.start_min)}</b>
            <small>{fmt(upcoming.end_min)}</small>
          </span>
          <span className="tt-next-text">
            <strong>{upcoming.title}</strong>
            <span className="muted">
              {whenLabel(upcomingDay)}
              {upcomingDay === now.weekday
                ? ' · ' + t('через ', 'in ') + breakLabel(upcoming.start_min - now.minutes, t)
                : ''}
            </span>
          </span>
        </button>
      ) : (
        <span className="muted">{t('Добавьте первое дело', 'Add your first item')}</span>
      )}
      {todayTicks.length > 0 && (
        <div className="tt-today-done">
          <span>
            {t('Сегодня сделано', 'Done today')}{' '}
            <b>
              {doneToday} {t('из', 'of')} {todayTicks.length}
            </b>
          </span>
          <div
            className="tt-progress"
            role="progressbar"
            aria-label={t('Сделано сегодня', 'Done today')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent(doneToday, todayTicks.length)}
          >
            <div style={{ width: percent(doneToday, todayTicks.length) + '%' }} />
          </div>
        </div>
      )}
    </section>
  )

  const categoriesCard = categories.length > 0 && (
    <section className="panel tt-side-card tt-cats">
      <span className="eyebrow">{t('За неделю', 'This week')}</span>
      <ul>
        {categories.map((c) => (
          <li key={c.kind}>
            <span className="tt-cat-name">{kindLabel(c.kind, t)}</span>
            <span className="tt-cat-hours">{hoursLabel(c.minutes)}</span>
            <span className="tt-cat-bar" aria-hidden="true">
              <span style={{ width: Math.max(4, Math.round(c.share * 100)) + '%' }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )

  // ---------- desktop week ----------
  const week = (
    <section
      className="panel tt-week"
      style={{ '--cols': days.length, '--hour': HOUR_PX + 'px' }}
      role="grid"
      aria-label={t('Неделя', 'Week')}
    >
      <div className="tt-week-top">
        <h2>{monthTitle}</h2>
        <span className="muted">{t('Повторяется каждую неделю', 'Repeats every week')}</span>
      </div>
      <div className="tt-week-head" role="row">
        <span className="tt-corner" aria-hidden="true">
          <Icon name="calendar" size={18} />
        </span>
        {days.map((d) => {
          const count = byDay.get(d.n).length,
            isToday = d.n === now.weekday
          return (
            <span
              key={d.n}
              role="columnheader"
              className={`tt-day-head ${isToday ? 'today' : ''}`}
              aria-label={t(d.ruFull, d.enFull)}
            >
              <span className="tt-day-name">{t(d.ruFull, d.enFull)}</span>
              <span className="tt-day-num">
                {dateOfWeekday(date, now.weekday, d.n).getUTCDate()}
              </span>
              <small>
                {isToday && todayTicks.length
                  ? doneToday + '/' + todayTicks.length + t(' сделано', ' done')
                  : count
                    ? count + ' ' + t('дел', count === 1 ? 'item' : 'items')
                    : t('свободно', 'free')}
              </small>
            </span>
          )
        })}
      </div>
      <div className="tt-week-body" style={{ height: hours.length * HOUR_PX + 12 }}>
        <div className="tt-hours" aria-hidden="true">
          {hours.map((m) => (
            <span key={m} style={{ top: ((m - range.from) / 60) * HOUR_PX }}>
              {fmt(m)}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const list = byDay.get(d.n),
            lanes = entryLanes(list),
            isToday = d.n === now.weekday
          // hovering an empty spot offers a new item there: on the hour or half hour, or right
          // after the item above it; nothing is offered where it would overlap something
          const slotAt = (y) => {
            const at = range.from + (y / HOUR_PX) * 60
            let start = Math.floor(at / 30) * 30
            const before = list.filter((e) => e.end_min <= at).at(-1)
            if (before && before.end_min > start) start = before.end_min
            start = Math.min(1440 - usualLength, start)
            const end = start + usualLength
            return list.some((e) => e.start_min < end && start < e.end_min) ? null : start
          }
          return (
            <div
              key={d.n}
              role="gridcell"
              aria-label={t(d.ruFull, d.enFull)}
              className={`tt-col ${isToday ? 'today' : ''}`}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return
                const start = slotAt(e.nativeEvent.offsetY)
                if (start != null) newEntry(d.n, start)
              }}
              onMouseMove={(e) => {
                if (e.target !== e.currentTarget) return setGhost(null)
                const start = slotAt(e.nativeEvent.offsetY)
                if (start == null) return setGhost(null)
                if (ghost?.day !== d.n || ghost?.start !== start) setGhost({ day: d.n, start })
              }}
              onMouseLeave={() => setGhost(null)}
            >
              {ghost?.day === d.n && (
                <span
                  className="tt-ghost"
                  aria-hidden="true"
                  style={{
                    top: ((ghost.start - range.from) / 60) * HOUR_PX + GAP_PX,
                    height: (usualLength / 60) * HOUR_PX - GAP_PX * 2,
                  }}
                >
                  <Icon name="plus" size={14} />
                  {fmt(ghost.start)} – {fmt(ghost.start + usualLength)}
                </span>
              )}
              {list.map((e) => {
                const lane = lanes.get(e.id)
                const top = ((e.start_min - range.from) / 60) * HOUR_PX + GAP_PX,
                  height = Math.max(22, ((e.end_min - e.start_min) / 60) * HOUR_PX - GAP_PX * 2)
                const live = isToday && e === current,
                  ticked = isToday && done.has(e.id),
                  short = height < 50
                return (
                  <div
                    key={e.id}
                    className={`tt-block ${e.kind} ${live ? 'live' : ''} ${ticked ? 'done' : ''} ${short ? 'short' : ''} ${isToday && checkable(e) ? 'has-tick' : ''}`}
                    data-accent={e.color !== 'accent' ? e.color : undefined}
                    style={{
                      top,
                      height,
                      left: `calc(${(100 * lane.index) / lane.count}% + 4px)`,
                      width: `calc(${100 / lane.count}% - 8px)`,
                    }}
                  >
                    <button
                      className="tt-block-body"
                      onClick={() => setEditing(e)}
                      aria-label={`${dayName(d.n)}, ${fmt(e.start_min)}–${fmt(e.end_min)}, ${e.title}${e.room ? ', ' + e.room : ''}${ticked ? ', ' + t('сделано', 'done') : ''}`}
                    >
                      <strong className="tt-entry-title">{e.title}</strong>
                      <span className="tt-entry-time">
                        {fmt(e.start_min)} – {fmt(e.end_min)}
                      </span>
                      {height >= 84 && e.room && lane.count === 1 && (
                        <span className="tt-entry-meta">
                          <Icon name="pin" size={11} /> {e.room}
                        </span>
                      )}
                    </button>
                    {isToday && checkable(e) && (
                      <DoneButton entry={e} done={ticked} onToggle={toggleDone} t={t} />
                    )}
                  </div>
                )
              })}
              {isToday && now.minutes >= range.from && now.minutes < range.to && (
                <span
                  className="tt-now-line"
                  style={{ top: ((now.minutes - range.from) / 60) * HOUR_PX }}
                  aria-hidden="true"
                />
              )}
            </div>
          )
        })}
      </div>
    </section>
  )

  // ---------- phone day ----------
  const dayList = byDay.get(selectedDay)
  const dayFree = freeBetween(dayList)
  const phone = (
    <>
      <div className="tt-tabs" role="tablist" aria-label={t('Дни недели', 'Weekdays')}>
        {days.map((d) => {
          const first = byDay.get(d.n)[0]
          return (
            <button
              key={d.n}
              role="tab"
              aria-selected={selectedDay === d.n}
              className={`tt-tab ${selectedDay === d.n ? 'selected' : ''} ${d.n === now.weekday ? 'today' : ''}`}
              onClick={() => setDay(d.n)}
            >
              <span>{t(d.ru, d.en)}</span>
              <small>{first ? fmt(first.start_min) : '–'}</small>
            </button>
          )
        })}
      </div>
      <section role="tabpanel" aria-label={dayName(selectedDay)} className="tt-day">
        <header className="tt-day-title">
          <h2>{dayName(selectedDay)}</h2>
          <span className="muted">
            {dayList.length
              ? dayList.length +
                ' ' +
                t('дел', dayList.length === 1 ? 'item' : 'items') +
                (dayFree ? ' · ' + t('окно ', 'free ') + breakLabel(dayFree, t) : '')
              : t('свободно', 'free')}
          </span>
        </header>
        {dayList.length ? (
          <ol className="tt-list">
            {dayList.map((e, i, list) => {
              const prev = list[i - 1]
              const gap = prev ? e.start_min - prev.end_min : 0
              const isToday = selectedDay === now.weekday
              const live = isToday && e === current,
                ticked = isToday && done.has(e.id)
              return (
                <li key={e.id}>
                  {gap >= BIG_GAP && (
                    <div className="tt-gap">
                      <span className="tt-gap-box">
                        <b>{breakLabel(gap, t)}</b>
                        <span>
                          {fmt(prev.end_min)}–{fmt(e.start_min)}
                        </span>
                      </span>
                    </div>
                  )}
                  {gap < 0 && (
                    <span className="tt-break warn">
                      {t('Пересекается с предыдущим', 'Overlaps the previous one')}
                    </span>
                  )}
                  <div className="tt-row">
                    <span className="tt-row-time">
                      <b>{fmt(e.start_min)}</b>
                      <small>{fmt(e.end_min)}</small>
                    </span>
                    <div
                      className={`tt-card ${e.kind} ${live ? 'live' : ''} ${ticked ? 'done' : ''} ${isToday && checkable(e) ? 'has-tick' : ''}`}
                      data-accent={e.color !== 'accent' ? e.color : undefined}
                    >
                      <button className="tt-card-body" onClick={() => setEditing(e)}>
                        <span className="tt-card-kind">
                          {kindLabel(e.kind, t)}
                          {live && <span className="tt-live-pill">{t('Сейчас', 'Now')}</span>}
                        </span>
                        <strong className="tt-entry-title">{e.title}</strong>
                        {e.room && (
                          <span className="tt-room">
                            <Icon name="pin" size={14} /> {e.room}
                          </span>
                        )}
                        {gap > 0 && gap < BIG_GAP && (
                          <span className="tt-card-meta">
                            {t('Перерыв ', 'Break ') + breakLabel(gap, t)}
                          </span>
                        )}
                      </button>
                      {isToday && checkable(e) && (
                        <DoneButton entry={e} done={ticked} onToggle={toggleDone} t={t} />
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="tt-free muted">{t('Свободный день', 'A free day')}</p>
        )}
        <Button
          className="tt-add-day"
          onClick={() => newEntry(selectedDay, (dayList.at(-1)?.end_min ?? 410) + 10)}
        >
          <Icon name="plus" size={16} />
          {t('Дело в этот день', 'Item on this day')}
        </Button>
      </section>
    </>
  )

  return (
    <div className="page tt-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('Повторяется каждую неделю', 'Repeats every week')}</p>
          <h1>{t('Расписание дня', 'Daily schedule')}</h1>
        </div>
        {wide && entries.length > 0 && (
          <div className="segmented tt-view" role="group" aria-label={t('Вид', 'View')}>
            {[
              ['day', t('День', 'Day')],
              ['week', t('Неделя', 'Week')],
            ].map(([value, label]) => (
              <button
                key={value}
                className={view === value ? 'selected' : ''}
                aria-pressed={view === value}
                onClick={() => setView(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <Button variant="primary" onClick={() => newEntry()}>
          <Icon name="plus" size={18} />
          {t('Добавить дело', 'Add item')}
        </Button>
      </header>

      <Stage className="tt-board" />
      {boardNote}

      <FilmSchedule today={date} minutes={now.minutes} entries={entries} />

      {!entries.length ? (
        <EmptyState
          icon="schedule"
          title={t('Распорядок пока пустой', 'Your routine is empty')}
          description={t(
            'Заполните свой день один раз — подъём, зарядка, учёба, работа, спорт, отдых — и расписание будет повторяться каждую неделю. Одно дело можно сразу поставить на несколько дней',
            'Fill in your day once (wake up, workout, study, work, sport, rest) and it repeats every week. One item can go on several days at once',
          )}
        >
          <Button variant="primary" onClick={() => newEntry(selectedDay, 7 * 60)}>
            <Icon name="plus" size={18} />
            {t('Добавить первое дело', 'Add the first item')}
          </Button>
        </EmptyState>
      ) : wide && view === 'day' ? (
        <div className="tt-layout tt-layout-day">
          <aside className="tt-side">
            {nowCard}
            {nextCard}
            {categoriesCard}
          </aside>
          <div className="tt-phone">{phone}</div>
        </div>
      ) : wide ? (
        <div className="tt-layout">
          <aside className="tt-side">
            {nowCard}
            {nextCard}
            {categoriesCard}
          </aside>
          {week}
        </div>
      ) : (
        <div className="tt-phone">
          {nowCard}
          {phone}
        </div>
      )}

      <TimetableEditor
        value={editing}
        entries={entries}
        onClose={() => setEditing(null)}
        onSaved={load}
      />
    </div>
  )
}
