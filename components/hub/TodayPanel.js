'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { api } from '@/lib/client'
import { celebrate, taskXp } from '../rewards'

const ANYTIME_MAX = 8
const SITE_OF = { class: 'schedule', task: 'tasks', habit: 'habits' }
const keyOf = (item) => `${item.kind}-${item.id}`
const clock = (minutes) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const minutesNow = (zone) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  })
    .format(new Date())
    .split(':')
  return Number(h) * 60 + Number(m)
}

function save(item, today, done) {
  if (item.kind === 'task')
    return api(`/api/tasks/${item.id}`, { method: 'PATCH', body: { completed: done } })
  if (item.kind === 'habit')
    return api(`/api/habits/${item.id}/log`, {
      method: 'PUT',
      body: { date: today, completed: done },
    })
  return api(`/api/timetable/${item.id}/done`, { method: 'PUT', body: { day: today, done } })
}

function Row({ item, done, now, t, onToggle }) {
  const live = item.start != null && item.end != null && item.start <= now && now < item.end
  return (
    <li
      className={`today-row ${done ? 'is-done' : ''} ${live ? 'is-live' : ''}`}
      data-site={SITE_OF[item.kind]}
    >
      {item.start != null && <time className="today-time">{clock(item.start)}</time>}
      {item.checkable ? (
        <button
          type="button"
          className={`hub-check ${done ? 'checked' : ''}`}
          aria-pressed={done}
          aria-label={`${done ? t('Вернуть', 'Undo') : t('Готово', 'Done')}: ${item.title}`}
          onClick={(event) => onToggle(item, event.currentTarget)}
        >
          {done && <Icon name="check" size={12} />}
        </button>
      ) : (
        <span className="today-dot" aria-hidden="true" />
      )}
      <span className="today-title">{item.title}</span>
      {live && (
        <span className="today-note is-now">
          {t('до', 'until')} {clock(item.end)}
        </span>
      )}
      {!live && item.room && <span className="today-note">{item.room}</span>}
      {item.overdue && !done && (
        <span className="today-note is-late">{t('просрочено', 'overdue')}</span>
      )}
    </li>
  )
}

/** The whole day in one place: by the clock on the left, everything without a time on the right. */
export default function TodayPanel({ agenda, reviews, today, onDone }) {
  const { t, settings, notify } = useApp(),
    zone = settings.timezone || 'UTC',
    [marks, setMarks] = useState({}),
    [now, setNow] = useState(() => minutesNow(zone)),
    [earlier, setEarlier] = useState(false),
    [all, setAll] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setNow(minutesNow(zone)), 30000)
    return () => clearInterval(timer)
  }, [zone])
  // fresh data from the server wins over what was ticked here
  useEffect(() => setMarks({}), [agenda])
  if (!agenda) return null

  const isDone = (item) => marks[keyOf(item)] ?? item.done
  async function toggle(item, button) {
    const done = !isDone(item),
      key = keyOf(item)
    setMarks((value) => ({ ...value, [key]: done }))
    try {
      await save(item, today, done)
      if (done && item.kind !== 'class') {
        const same = [...agenda.timed, ...agenda.anytime].filter((x) => x.kind === item.kind)
        celebrate(button, {
          ...(item.kind === 'habit' ? { kind: 'habit', site: 'habits' } : { xp: taskXp(item) }),
          allDone: same.every((x) => keyOf(x) === key || isDone(x)),
        })
      }
      onDone()
    } catch {
      setMarks((value) => ({ ...value, [key]: !done }))
      notify(t('Не удалось сохранить отметку', 'Could not save the mark'), 'error')
    }
  }

  // over: ended, or a task with a time that is already done
  const over = (item) => (item.end != null ? item.end <= now : isDone(item) && item.start <= now)
  const past = agenda.timed.filter(over),
    ahead = agenda.timed.filter((item) => !over(item)),
    anytime = all ? agenda.anytime : agenda.anytime.slice(0, ANYTIME_MAX),
    hidden = agenda.anytime.length - anytime.length
  const row = (item) => (
    <Row key={keyOf(item)} item={item} done={isDone(item)} now={now} t={t} onToggle={toggle} />
  )
  if (!agenda.timed.length && !agenda.anytime.length && !reviews?.length) return null

  return (
    <section className="today panel" aria-label={t('План на сегодня', 'Plan for today')}>
      <div className="today-column">
        <h2>{t('По времени', 'By the clock')}</h2>
        {past.length > 0 && (
          <>
            <button
              type="button"
              className="today-more"
              aria-expanded={earlier}
              onClick={() => setEarlier((value) => !value)}
            >
              <Icon name="chevron" size={13} />
              {t('Раньше сегодня', 'Earlier today')} · {past.length}
            </button>
            {earlier && <ul className="today-list is-past">{past.map(row)}</ul>}
          </>
        )}
        {ahead.length > 0 ? (
          <ul className="today-list">{ahead.map(row)}</ul>
        ) : (
          <p className="today-empty">
            {past.length
              ? t('По расписанию на сегодня всё', 'Nothing else on the clock today')
              : t('Дел со временем нет', 'Nothing with a time')}
          </p>
        )}
      </div>
      <div className="today-column">
        <h2>{t('В любое время', 'Any time')}</h2>
        {reviews?.length > 0 && (
          <ul className="today-list">
            {reviews.map((exam) => (
              <li key={exam.id} className="today-row" data-site="learning">
                <span className="today-icon" aria-hidden="true">
                  <Icon name="cards" size={16} />
                </span>
                <Link className="today-title" href={`/app/learning/exams/${exam.id}`}>
                  {t('Повторить', 'Review')}: {exam.title}
                </Link>
                <span className="today-note">
                  {exam.due} {t('карт.', 'cards')}
                </span>
              </li>
            ))}
          </ul>
        )}
        {anytime.length > 0 ? (
          <ul className="today-list">{anytime.map(row)}</ul>
        ) : (
          !reviews?.length && (
            <p className="today-empty">{t('Дел без времени нет', 'Nothing without a time')}</p>
          )
        )}
        {(hidden > 0 || all) && agenda.anytime.length > ANYTIME_MAX && (
          <button
            type="button"
            className="today-more"
            aria-expanded={all}
            onClick={() => setAll((value) => !value)}
          >
            <Icon name="chevron" size={13} />
            {all ? t('Свернуть', 'Show less') : `${t('Ещё', 'More')} ${hidden}`}
          </button>
        )}
      </div>
    </section>
  )
}
