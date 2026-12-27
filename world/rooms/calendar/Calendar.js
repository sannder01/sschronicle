'use client'
// The observatory: every day of the month is a glowing moon on brass arcs under the dome.
// Busier days shine brighter, tasks can be moved across moons, and LMS feeds sync through the telescope.
import { useMemo, useState } from 'react'
import { addDays, displayDate, weekday } from '@/lib/dates'
import { useData, useStore } from '../../data/store'
import { useTasks } from '../../data/tasks'
import { clock, count, DAYS_SHORT, isLms, isOverdueTask, isQuest } from '../../data/words'
import { Hot, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { TaskSheet } from '../../ui/TaskSheet'
import { Button, Field, Icon, Line, Paper, Prop, Sheet, Tick, useTall } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './calendar.css'

const SHOTS = {
  dome: {
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [720, 1344, 1960] },
  },
}

function monthDays(year, month) {
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const pad = weekday(first)
  const start = addDays(first, -pad)
  return Array.from({ length: 42 }, (_, i) => {
    const day = addDays(start, i)
    return { day, inMonth: Number(day.slice(5, 7)) === month }
  })
}

export default function Calendar() {
  useBed('sky')
  return (
    <Room shots={SHOTS} light={[0.5, 0.35]} className="observatory">
      <Plate name="calendar_observatory">
        <Motes kind="magic" box={[650, 20, 2040, 1080]} near={[0.7, 1.1]} power={0.62} />
        <Motes kind="dust" box={[300, 180, 2380, 1400]} near={[0.9, 1.4]} power={0.35} />
        <Light at={[1344, 460]} kind="magic" color={[0.62, 0.82, 1]} reach={1400} power={0.45} />
        <Observatory />
      </Plate>
    </Room>
  )
}

function Observatory() {
  const { t, today, lang, api, say } = useWorld()
  const tall = useTall()
  const store = useStore()
  const tasks = useTasks()
  const [ym, setYm] = useState(() => [Number(today.slice(0, 4)), Number(today.slice(5, 7))])
  const [selectedDay, setSelectedDay] = useState(today)
  const [movingTask, setMovingTask] = useState(null)
  const [dragTask, setDragTask] = useState(null)
  const [overDay, setOverDay] = useState(null)
  const [editTask, setEditTask] = useState(null)
  const [feedsOpen, setFeedsOpen] = useState(false)

  const monthStart = `${ym[0]}-${String(ym[1]).padStart(2, '0')}-01`
  const { data: plansData } = useData(`/api/day-plans?from=${addDays(monthStart, -7)}`)
  const { data: feeds, load: reloadFeeds } = useData('/api/calendar-feeds', { stale: 60000 })

  const cells = useMemo(() => monthDays(ym[0], ym[1]), [ym])
  const byDay = useMemo(() => {
    const map = new Map()
    const put = (d, item) => {
      if (!d) return
      if (!map.has(d)) map.set(d, { tasks: [], plans: [] })
      map.get(d)[item.isPlan ? 'plans' : 'tasks'].push(item)
    }
    for (const task of tasks.list) {
      if (isQuest(task)) continue
      const d = task.due_date || task.plan_date
      if (d) put(d, task)
    }
    for (const plan of plansData?.items ?? []) put(plan.day, { ...plan, isPlan: true })
    return map
  }, [tasks.list, plansData])

  const stepMonth = (delta) => {
    sound.play('stone')
    setYm(([y, m]) => {
      const next = m + delta
      if (next < 1) return [y - 1, 12]
      if (next > 12) return [y + 1, 1]
      return [y, next]
    })
  }

  const moveTaskToMoon = async (task, day) => {
    if (!task || task.due_date === day) {
      setMovingTask(null)
      setDragTask(null)
      setOverDay(null)
      if (day) setSelectedDay(day)
      return
    }
    try {
      await tasks.save({ id: task.id, due_date: day })
      sound.play('chime')
      say(t(`Перенесено на ${displayDate(day, lang, { day: 'numeric', month: 'short' })}`, `Moved to ${displayDate(day, lang, { day: 'numeric', month: 'short' })}`))
    } catch {
      say({ text: t('Не удалось перенести задачу', 'Could not move task'), tone: 'bad' })
    } finally {
      setMovingTask(null)
      setDragTask(null)
      setOverDay(null)
      setSelectedDay(day)
    }
  }

  const pickMoon = async (day) => {
    if (movingTask) return moveTaskToMoon(movingTask, day)
    sound.play('press')
    setSelectedDay(day)
  }

  const dayBucket = byDay.get(selectedDay) ?? { tasks: [], plans: [] }
  const monthLabel = displayDate(monthStart, lang, { month: 'long', year: 'numeric', day: undefined }).replace(/\s*г\.?$/i, '')

  return (
    <>
      {/* Celestial sky dome with 6 lunar week arcs */}
      <Spot rect={tall ? [1028, 108, 1660, 1020] : [670, 56, 2020, 1080]} near={0.96} className="obs-dome" as="section" aria-label={t('Механизм месяца', 'Monthly lunar mechanism')}>
        <header className="obs-head">
          <Button tone="wood" icon="left" label={t('Прошлый месяц', 'Previous month')} onClick={() => stepMonth(-1)} />
          <h1>{monthLabel}</h1>
          <Button tone="wood" icon="right" label={t('Следующий месяц', 'Next month')} onClick={() => stepMonth(1)} />
          <Button
            tone="quiet"
            className="obs-today"
            onClick={() => {
              setYm([Number(today.slice(0, 4)), Number(today.slice(5, 7))])
              setSelectedDay(today)
            }}
          >
            {t('Сегодня', 'Today')}
          </Button>
        </header>

        {movingTask && (
          <div className="obs-moving" role="status">
            <span>{t(`Выберите луну для «${movingTask.title}»`, `Pick a moon for "${movingTask.title}"`)}</span>
            <Button tone="quiet" icon="close" onClick={() => setMovingTask(null)}>
              {t('Отмена', 'Cancel')}
            </Button>
          </div>
        )}

        <div className="obs-weekdays" aria-hidden="true">
          {DAYS_SHORT.map((d, i) => (
            <span key={i}>{t(...d)}</span>
          ))}
        </div>

        <div className="obs-moons">
          {cells.map(({ day, inMonth }) => {
            const bucket = byDay.get(day)
            const openTasks = (bucket?.tasks ?? []).filter((x) => !x.completed)
            const totalLoad = openTasks.length + (bucket?.plans?.length ?? 0)
            const late = openTasks.some((x) => isOverdueTask(x, today))
            const glow = Math.min(1, totalLoad / 4)
            return (
              <button
                key={day}
                type="button"
                className="obs-moon"
                data-out={!inMonth || undefined}
                data-today={day === today || undefined}
                data-selected={day === selectedDay || undefined}
                data-late={late || undefined}
                data-target={!!(movingTask || dragTask) || undefined}
                data-over={overDay === day || undefined}
                style={{ '--glow': glow }}
                onClick={() => pickMoon(day)}
                onDragOver={(e) => {
                  if (!dragTask && !e.dataTransfer?.types?.includes('text/plain')) return
                  e.preventDefault()
                  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
                  if (overDay !== day) setOverDay(day)
                }}
                onDragLeave={() => overDay === day && setOverDay(null)}
                onDrop={(e) => {
                  const droppedId = e.dataTransfer?.getData('text/plain')
                  const target = dragTask || (droppedId ? tasks.list.find((x) => String(x.id) === droppedId) : null)
                  if (!target) return
                  e.preventDefault()
                  moveTaskToMoon(target, day)
                }}
                aria-label={`${displayDate(day, lang, { day: 'numeric', month: 'long' })}: ${totalLoad}`}
              >
                <Prop name="moon" className="obs-moon-img" />
                <b>{Number(day.slice(8))}</b>
                {totalLoad > 0 && <small>{totalLoad}</small>}
              </button>
            )
          })}
        </div>
      </Spot>

      {/* Star chart on the observatory desk below: selected day details */}
      <Spot rect={tall ? [1028, 1035, 1660, 1345] : [820, 1105, 1875, 1475]} near={1.2} className="obs-chart" as="section" aria-label={t('Звёздная карта дня', 'Day star chart')}>
        <Paper kind={2} className="obs-chart-paper">
          <header>
            <div>
              <h2>{displayDate(selectedDay, lang, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
              <small>
                {count(dayBucket.tasks.length + dayBucket.plans.length, t, ['событие', 'события', 'событий'], ['event', 'events'])}
              </small>
            </div>
            <Button tone="wax" icon="plus" onClick={() => setEditTask({ due_date: selectedDay })}>
              {t('Задача на день', 'Add task')}
            </Button>
          </header>
          <ul className="obs-day-list">
            {dayBucket.plans.map((p) => (
              <li key={`p${p.id}`} className="obs-plan">
                <Icon name="clock" />
                <span>
                  {clock(p.start_min)} {p.title}
                </span>
              </li>
            ))}
            {dayBucket.tasks.map((task) => {
              const movable = !task.completed && !isLms(task) && !isQuest(task)
              return (
                <li
                  key={task.id}
                  data-done={task.completed || undefined}
                  data-still={movable ? '' : undefined}
                  draggable={movable}
                  onDragStart={(e) => {
                    if (!movable) return
                    e.stopPropagation()
                    e.dataTransfer?.setData('text/plain', String(task.id))
                    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                    setDragTask(task)
                  }}
                  onDragEnd={() => {
                    setDragTask(null)
                    setOverDay(null)
                  }}
                >
                  <Tick checked={task.completed} label={task.title} onChange={(v) => tasks.done(task, v)} />
                  <button type="button" className="obs-task-btn" onClick={() => setEditTask(task)}>
                    <b>{task.title}</b>
                    {task.due_time && <small>{task.due_time}</small>}
                  </button>
                  {movable && (
                    <Button tone="quiet" icon="move" label={t('Перенести на другую луну', 'Move to another moon')} onClick={() => setMovingTask(task)} />
                  )}
                </li>
              )
            })}
            {!dayBucket.tasks.length && !dayBucket.plans.length && (
              <li className="obs-day-empty">{t('На эту луну дел пока нет.', 'No deadlines under this moon.')}</li>
            )}
          </ul>
        </Paper>
      </Spot>

      {/* Telescope / LMS calendar feeds prop */}
      <Hot
        label={t('Календари и LMS', 'Calendars & LMS')}
        hint={feeds?.length ? count(feeds.length, t, ['источник', 'источника', 'источников'], ['feed', 'feeds']) : t('Подключить iCal или файл .ics', 'Connect iCal link or .ics file')}
        at={[2220, 1280]}
        size={[240, 260]}
        near={1.25}
        ribbon="top"
        color={[0.6, 0.85, 1]}
        className="obs-prop"
        onPress={() => {
          sound.play('clasp')
          setFeedsOpen(true)
        }}
      >
        <Prop name="globe" />
      </Hot>

      {editTask && <TaskSheet task={editTask} onClose={() => setEditTask(null)} />}
      {feedsOpen && (
        <FeedsSheet
          feeds={feeds ?? []}
          api={api}
          onChanged={() => {
            store.refresh('/api/calendar-feeds', '/api/tasks', '/api/hub')
            reloadFeeds()
          }}
          onClose={() => setFeedsOpen(false)}
        />
      )}
    </>
  )
}

function FeedsSheet({ feeds, api, onChanged, onClose }) {
  const { t, say } = useWorld()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async (e) => {
    e.preventDefault()
    if (!url.trim()) return
    setBusy(true)
    try {
      await api('/api/calendar-feeds', { method: 'POST', body: { name: name.trim() || 'LMS', url: url.trim() } })
      setName('')
      setUrl('')
      sound.play('chime')
      say(t('Календарь подключён', 'Calendar connected'))
      onChanged()
    } catch {
      say({ text: t('Не удалось подключить ссылку iCal', 'Could not connect iCal link'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  const sync = async (feed) => {
    setBusy(true)
    try {
      await api(`/api/calendar-feeds/${feed.id}`, { method: 'POST' })
      say(t('События обновлены', 'Feed synced'))
      onChanged()
    } catch {
      say({ text: t('Не удалось синхронизировать', 'Sync failed'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (feed) => {
    setBusy(true)
    try {
      await api(`/api/calendar-feeds/${feed.id}`, { method: 'DELETE' })
      say(t('Источник отключён', 'Feed removed'))
      onChanged()
    } catch {
      say({ text: t('Не удалось отключить календарь', 'Could not remove calendar'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  const importFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const ics = await file.text()
      const res = await api('/api/calendar-feeds/import', { method: 'POST', body: { ics } })
      say(t(`Импортировано: ${res?.created ?? 0}`, `Imported: ${res?.created ?? 0}`))
      onChanged()
    } catch {
      say({ text: t('Не удалось прочитать .ics файл', 'Could not read .ics file'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('Внешние календари и LMS', 'External calendars & LMS')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={onClose}>
      <div className="sheet-form">
        <ul className="obs-feeds">
          {feeds.map((f) => (
            <li key={f.id}>
              <div>
                <b>{f.name}</b>
                <small>{f.last_error || f.url}</small>
              </div>
              <Button tone="quiet" icon="refresh" label={t('Обновить', 'Sync')} disabled={busy} onClick={() => sync(f)} />
              <Button tone="quiet" icon="trash" label={t('Удалить', 'Remove')} disabled={busy} onClick={() => remove(f)} />
            </li>
          ))}
          {!feeds.length && <li className="obs-day-empty">{t('Подключённых календарей пока нет.', 'No connected calendars yet.')}</li>}
        </ul>
        <form onSubmit={add} className="sheet-form">
          <Field label={t('Название', 'Name')}>
            <Line value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Например: Moodle', 'For example: University LMS')} />
          </Field>
          <Field label={t('Ссылка iCal (https:// или webcal://)', 'iCal link (https:// or webcal://)')}>
            <Line value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
          </Field>
          <div className="row">
            <Button tone="wax" type="submit" busy={busy} disabled={!url.trim()}>
              {t('Подключить ссылку', 'Add link')}
            </Button>
            <label className="button" data-tone="wood">
              <Icon name="upload" />
              <span>{t('Загрузить .ics', 'Import .ics')}</span>
              <input type="file" accept=".ics,text/calendar" hidden onChange={importFile} />
            </label>
          </div>
        </form>
      </div>
    </Sheet>
  )
}
