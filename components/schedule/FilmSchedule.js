'use client'
// One-off items for a date, as a film strip: a frame is one item, in order of date and time.
// Wind it left for the history and right for the days ahead. Nothing here repeats next week.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useApp } from '@/components/AppContext'
import { Button, ErrorState } from '@/components/ui'
import Icon from '@/components/Icon'
import { api } from '@/lib/client'
import { addDays, displayDate, weekday } from '@/lib/dates'
import TimetableEditor from './TimetableEditor'
import { fmt, kindLabel } from './timetable-shape'
import './film.css'

const FilmStrip = dynamic(() => import('@/components/vendor/beui/FilmStrip'), {
  ssr: false,
  loading: () => <div className="film-loading" />,
})
const HISTORY = 60 // days of history read at a time

const byTime = (a, b) => a.day.localeCompare(b.day) || a.start_min - b.start_min || a.id - b.id

export default function FilmSchedule({ today, minutes, entries }) {
  const { t, settings, notify } = useApp()
  const language = settings?.language
  const [items, setItems] = useState(null),
    [earlier, setEarlier] = useState(null),
    [error, setError] = useState(null),
    [picked, setPicked] = useState(null),
    [editing, setEditing] = useState(null)
  const reading = useRef(false)

  const load = useCallback(async (from) => {
    if (reading.current) return
    reading.current = true
    setError(null)
    try {
      const result = await api('/api/day-plans?from=' + from)
      setItems(result.items)
      setEarlier(result.earlier)
    } catch (err) {
      setError(err)
    } finally {
      reading.current = false
    }
  }, [])
  const firstDay = useRef(today)
  useEffect(() => {
    load(addDays(firstDay.current, -HISTORY))
  }, [load])

  const frames = useMemo(() => {
    if (!items) return []
    const list = items.map((item) => ({ id: String(item.id), day: item.day, item }))
    // today always has a frame, and a film that goes past it ends with an empty one
    if (!items.some((item) => item.day === today)) {
      const at = list.findIndex((frame) => frame.day > today)
      list.splice(at < 0 ? list.length : at, 0, { id: 'today', day: today })
    }
    if (list.at(-1).item) list.push({ id: 'new', day: list.at(-1).day })
    return list
  }, [items, today])

  // starts on what is on now, else on what comes next today, else on today's last frame
  const start = useMemo(() => {
    const now = frames.filter((frame) => frame.day === today)
    return (now.find((frame) => frame.item && frame.item.end_min > minutes) || now.at(-1))?.id
  }, [frames, today, minutes])
  const value = frames.some((frame) => frame.id === picked) ? picked : start
  const index = frames.findIndex((frame) => frame.id === value),
    day = frames[index]?.day || today

  // winding close to the beginning reads the next piece of history
  useEffect(() => {
    if (picked && earlier && index >= 0 && index < 3) load(addDays(earlier, -HISTORY))
  }, [picked, earlier, index, load])

  const add = (forDay) => {
    const last = items
      .filter((item) => item.day === forDay)
      .reduce((end, item) => Math.max(end, item.end_min), 0)
    const soon = forDay === today ? Math.ceil((minutes + 1) / 30) * 30 : 9 * 60
    const from = Math.min(1380, Math.max(last, soon))
    setEditing({
      day: forDay,
      start_min: from,
      end_min: from + 60,
      title: '',
      kind: 'other',
      room: '',
      note: '',
      color: 'accent',
    })
  }
  async function toggle(item) {
    const flip = (done) =>
      setItems((list) => list.map((other) => (other.id === item.id ? { ...other, done } : other)))
    flip(!item.done)
    try {
      await api('/api/day-plans/' + item.id, { method: 'PATCH', body: { done: !item.done } })
    } catch {
      flip(item.done)
      notify(t('Не удалось сохранить отметку', 'Could not save the mark'), 'error')
    }
  }
  const onSaved = (saved, removedId) => {
    setItems((list) =>
      [...list.filter((item) => item.id !== (saved?.id ?? removedId)), ...(saved ? [saved] : [])]
        .slice()
        .sort(byTime),
    )
    if (saved) setPicked(String(saved.id))
    else setPicked(null)
  }

  const dayTitle = (date) =>
    date === today
      ? t('Сегодня', 'Today')
      : date === addDays(today, 1)
        ? t('Завтра', 'Tomorrow')
        : date === addDays(today, -1)
          ? t('Вчера', 'Yesterday')
          : displayDate(date, language, {
              weekday: 'long',
              day: undefined,
              month: undefined,
            }).replace(/^./, (letter) => letter.toUpperCase())
  const drawn = frames.map((frame) => {
    const { item } = frame,
      date = displayDate(frame.day, language, { weekday: 'short' })
    if (!item) {
      const text =
        frame.id === 'today'
          ? t('Добавить на сегодня', 'Add for today')
          : t('Новый кадр', 'New frame')
      return {
        ...frame,
        className: 'film-blank',
        label: text,
        edge: <span>{date}</span>,
        content: (
          <span className="film-empty">
            <Icon name="plus" size={20} />
            {text}
          </span>
        ),
      }
    }
    const sameDay = items.filter((other) => other.day === item.day),
      live = item.day === today && item.start_min <= minutes && minutes < item.end_min,
      past = item.day < today || (item.day === today && item.end_min <= minutes)
    return {
      ...frame,
      className: `${item.done ? 'film-done' : ''} ${past ? 'film-past' : ''} ${live ? 'film-live' : ''}`,
      accent: item.color !== 'accent' ? item.color : undefined,
      label: `${date}, ${fmt(item.start_min)}–${fmt(item.end_min)}, ${item.title}${item.room ? ', ' + item.room : ''}${item.done ? ', ' + t('сделано', 'done') : ''}`,
      edge: (
        <>
          <span>{date}</span>
          <span>
            {sameDay.indexOf(item) + 1}/{sameDay.length}
          </span>
        </>
      ),
      content: (
        <span className="film-item">
          <span className="film-kind">
            {live ? <b>{t('Сейчас', 'Now')}</b> : kindLabel(item.kind, t)}
          </span>
          <strong>{item.title}</strong>
          <span className="film-place">{item.room}</span>
          <span className="film-time">
            {fmt(item.start_min)} <small>– {fmt(item.end_min)}</small>
          </span>
        </span>
      ),
      extra: (
        <button
          type="button"
          className="tt-check film-check"
          aria-pressed={item.done}
          tabIndex={frame.id === value ? 0 : -1}
          aria-label={
            item.done
              ? t('Снять отметку: ', 'Unmark: ') + item.title
              : t('Отметить сделанным: ', 'Mark done: ') + item.title
          }
          onClick={() => toggle(item)}
        >
          <Icon name="check" size={14} />
        </button>
      ),
    }
  })

  const ofDay = items?.filter((item) => item.day === day) || []
  return (
    <section className="film-section" aria-labelledby="film-title">
      <header className="film-header">
        <div>
          <h2 id="film-title">{t('Разовые дела', 'One-off items')}</h2>
          <p className="muted" aria-live="polite">
            {dayTitle(day)}, {displayDate(day, language, { month: 'long' })}
            {ofDay.length > 0 &&
              ` · ${t('сделано', 'done')} ${ofDay.filter((item) => item.done).length} ${t('из', 'of')} ${ofDay.length}`}
          </p>
        </div>
        {day !== today && (
          <Button variant="ghost" onClick={() => setPicked(start)}>
            {t('К сегодня', 'Back to today')}
          </Button>
        )}
        <Button disabled={!items} onClick={() => add(day < today ? today : day)}>
          <Icon name="plus" size={16} />
          {t('Разовое дело', 'One-off item')}
        </Button>
      </header>
      {error && !items ? (
        <ErrorState error={error} onRetry={() => load(addDays(today, -HISTORY))} t={t} />
      ) : !items ? (
        <div className="film-loading" />
      ) : (
        <FilmStrip
          frames={drawn}
          value={value}
          onValueChange={setPicked}
          onOpen={(frame) => (frame.item ? setEditing(frame.item) : add(frame.day))}
          label={t('Плёнка разовых дел', 'Film of one-off items')}
          hint={t(
            'Стрелки влево и вправо переходят между кадрами: слева история, справа будущие дни',
            'Left and right arrows move between frames: history on the left, days ahead on the right',
          )}
        />
      )}
      <TimetableEditor
        value={editing}
        today={today}
        entries={
          editing
            ? [
                ...entries.map((entry) => ({ ...entry, id: 'week-' + entry.id })),
                ...(items || []).map((item) => ({ ...item, weekday: weekday(item.day) + 1 })),
              ]
            : []
        }
        onClose={() => setEditing(null)}
        onSaved={onSaved}
      />
    </section>
  )
}
