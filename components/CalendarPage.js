'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useApp } from './AppContext'
import { useTasks } from './tasks/TasksContext'
import { Button, EmptyState, LoadingState, ErrorState } from './ui'
import Icon from './Icon'
import { plural } from './plural'
import TaskEditor from './tasks/TaskEditor'
import TaskRow from './tasks/TaskRow'
import CalendarFeeds from './CalendarFeeds'
import { highlight, Stage, useMatterData } from './matter/store'
import { monthRelief } from './matter/numbers'
import { api } from '@/lib/client'
import { addDays, todayInZone, validDate, weekday, displayDate } from '@/lib/dates'

const clock = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export default function CalendarPage() {
  const { t, language, settings, notify } = useApp(),
    { tasks, loading, error, reload, saveTask } = useTasks(),
    router = useRouter(),
    params = useSearchParams()
  const today = todayInZone(settings.timezone),
    selected = validDate(params.get('date')) ? params.get('date') : today
  const [month, setMonth] = useState(selected.slice(0, 7) + '-01'),
    [editing, setEditing] = useState(null),
    [feedsOpen, setFeedsOpen] = useState(false),
    [timetable, setTimetable] = useState([]),
    [dragged, setDragged] = useState(null),
    [over, setOver] = useState(null)
  const start = addDays(month, -weekday(month)),
    days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  useEffect(() => {
    // the month still works without the timetable
    api('/api/timetable')
      .then(setTimetable)
      .catch(() => {})
  }, [])
  const byDay = useMemo(() => {
    const map = new Map()
    for (const task of tasks) {
      const day = task.due_date?.slice(0, 10)
      if (!day) continue
      if (!map.has(day)) map.set(day, [])
      map.get(day).push(task)
    }
    for (const list of map.values())
      list.sort(
        (a, b) =>
          Number(a.completed) - Number(b.completed) ||
          (a.due_time || '99:99').localeCompare(b.due_time || '99:99'),
      )
    return map
  }, [tasks])
  const entriesOn = (day) => timetable.filter((entry) => entry.weekday === weekday(day) + 1)
  const dayTasks = byDay.get(selected) || [],
    dayEntries = entriesOn(selected)
  useMatterData(
    'calendar',
    loading
      ? null
      : monthRelief(days, {
          month,
          today,
          tasksOn: (day) => byDay.get(day) || [],
          entriesOn: (day) => entriesOn(day).length,
        }),
  )
  // the block of the chosen day stands out of the relief, or of the one under the pointer
  const chosen = days.indexOf(selected) + 1
  useEffect(() => {
    highlight(chosen)
    return () => highlight(0)
  }, [chosen])
  async function drop(day) {
    const task = dragged
    setDragged(null)
    setOver(null)
    if (!task || task.due_date?.slice(0, 10) === day) return
    try {
      await saveTask({ id: task.id, due_date: day })
      notify(`${task.title}: ${displayDate(day, language, { month: 'long' })}`)
    } catch {
      notify(t('Не удалось перенести задачу', 'Could not move the task'), 'error')
    }
  }
  function moveMonth(amount) {
    const date = new Date(month + 'T12:00:00Z')
    date.setUTCMonth(date.getUTCMonth() + amount)
    setMonth(date.toISOString().slice(0, 10))
  }
  function select(day) {
    router.push('/app/calendar?date=' + day, { scroll: false })
    if (day.slice(0, 7) !== month.slice(0, 7)) setMonth(day.slice(0, 7) + '-01')
  }
  return (
    <div className="page calendar-page">
      <header className="page-header">
        <div>
          <h1>{t('Календарь', 'Calendar')}</h1>
        </div>
        <div className="row">
          <Button onClick={() => setFeedsOpen(true)}>
            <Icon name="download" />
            {t('Импорт из LMS', 'Import from LMS')}
          </Button>
          <Button variant="primary" onClick={() => setEditing({ due_date: selected })}>
            <Icon name="plus" />
            {t('Новая задача', 'New task')}
          </Button>
        </div>
      </header>
      <CalendarFeeds open={feedsOpen} onClose={() => setFeedsOpen(false)} onImported={reload} />
      <div className="calendar-layout">
        <Stage className="calendar-stage" />
        <section className="panel">
          <div className="calendar-toolbar">
            <h2>
              {displayDate(month, language, { month: 'long', year: 'numeric', day: undefined })}
            </h2>
            <div className="row">
              <Button variant="ghost" onClick={() => select(today)}>
                {t('Сегодня', 'Today')}
              </Button>
              <Button
                variant="ghost"
                aria-label={t('Предыдущий месяц', 'Previous month')}
                onClick={() => moveMonth(-1)}
              >
                <Icon name="back" />
              </Button>
              <Button
                variant="ghost"
                aria-label={t('Следующий месяц', 'Next month')}
                onClick={() => moveMonth(1)}
              >
                <Icon name="chevron" />
              </Button>
            </div>
          </div>
          <div className="calendar-grid" onPointerLeave={() => highlight(chosen)}>
            {(language === 'ru'
              ? ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
              : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
            ).map((label) => (
              <div key={label} className="calendar-weekday">
                {label}
              </div>
            ))}
            {days.map((day, place) => {
              const list = byDay.get(day) || [],
                classes = entriesOn(day).filter((entry) => entry.kind === 'study').length
              return (
                <div
                  key={day}
                  className={`calendar-day ${day === selected ? 'selected' : ''} ${day === today ? 'today' : ''} ${day.slice(0, 7) !== month.slice(0, 7) ? 'outside' : ''} ${over === day ? 'is-over' : ''}`}
                  onPointerEnter={() => highlight(place + 1)}
                  onDragOver={(event) => {
                    if (!dragged) return
                    event.preventDefault()
                    if (over !== day) setOver(day)
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setOver(null)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    drop(day)
                  }}
                >
                  <button
                    type="button"
                    className="calendar-open"
                    aria-pressed={day === selected}
                    aria-label={`${displayDate(day, language, { month: 'long', year: 'numeric' })}, ${t('задач', 'tasks')}: ${list.length}${classes ? `, ${t('пар', 'classes')}: ${classes}` : ''}`}
                    onClick={() => select(day)}
                  />
                  <span className="calendar-head" aria-hidden="true">
                    <span className="calendar-number">{Number(day.slice(-2))}</span>
                    {classes > 0 && (
                      <span className="calendar-classes">
                        {t(
                          `${classes} ${plural(classes, ['пара', 'пары', 'пар'])}`,
                          `${classes} cl.`,
                        )}
                      </span>
                    )}
                  </span>
                  <span className="calendar-chips" aria-hidden="true">
                    {list.slice(0, 2).map((task) => (
                      <span
                        key={task.id}
                        className={`calendar-chip ${task.completed ? 'is-done' : ''} ${task.priority === 'high' ? 'is-high' : ''}`}
                        // the due date of an LMS assignment is set by the LMS
                        draggable={task.source !== 'lms'}
                        title={task.title}
                        onClick={() => select(day)}
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', task.title)
                          setDragged(task)
                        }}
                        onDragEnd={() => {
                          setDragged(null)
                          setOver(null)
                        }}
                      >
                        {task.title}
                      </span>
                    ))}
                    {list.length > 2 && <span className="calendar-rest">+{list.length - 2}</span>}
                  </span>
                  <span className="calendar-dots" aria-hidden="true">
                    {list.slice(0, 3).map((task) => (
                      <i key={task.id} />
                    ))}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
        <section className="panel calendar-agenda">
          <div className="panel-heading">
            <h2>{displayDate(selected, language, { month: 'long' })}</h2>
            <span className="count-badge">{dayTasks.length}</span>
          </div>
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState t={t} error={error} onRetry={reload} />
          ) : dayTasks.length ? (
            dayTasks.map((task) => <TaskRow key={task.id} task={task} onEdit={setEditing} />)
          ) : (
            !dayEntries.length && (
              <EmptyState
                icon="calendar"
                title={t('На эту дату ничего нет', 'Nothing on this date')}
              />
            )
          )}
          {dayEntries.length > 0 && (
            <>
              <div className="list-group-label">{t('Расписание', 'Timetable')}</div>
              <ul className="calendar-entries">
                {dayEntries.map((entry) => (
                  <li key={entry.id}>
                    <time>
                      {clock(entry.start_min)}-{clock(entry.end_min)}
                    </time>
                    <span>{entry.title}</span>
                    {entry.room && <small>{entry.room}</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <button className="add-task-inline" onClick={() => setEditing({ due_date: selected })}>
            <Icon name="plus" size={18} />
            {t('Запланировать задачу', 'Plan a task')}
          </button>
        </section>
      </div>
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
