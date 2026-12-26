'use client'
// Clock square: the day unfolds down a cobble street of hanging signs, the next event closest to you,
// and the astronomical clock tower holds the whole week.
import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, displayDate, weekday } from '@/lib/dates'
import { useDay } from '../../data/day'
import { useSky } from '../../data/sky'
import { useData, useStore } from '../../data/store'
import { useTasks } from '../../data/tasks'
import { clock, DAYS_LONG, DAYS_SHORT, paint, span, toMinutes } from '../../data/words'
import { useRouter } from '../../ui/router'
import { Hot, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Choice, Field, Icon, Line, Pick, Prop, Sheet, Tick, useTall } from '../../ui/things'
import { useNow, useWorld } from '../../ui/World'
import './schedule.css'

const SHOTS = {
  square: {
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [640, 1344, 2048] },
  },
}
const SKIES = { night: 'schedule_night', dusk: 'schedule_dusk', dawn: 'schedule_dawn' }
const SHOPS = ['shop-1', 'shop-2', 'shop-3', 'shop-4']
const KINDS = [
  ['study', 'Учёба', 'Study'],
  ['work', 'Работа', 'Work'],
  ['sport', 'Спорт', 'Sport'],
  ['food', 'Еда', 'Food'],
  ['rest', 'Отдых', 'Rest'],
  ['other', 'Другое', 'Other'],
]
const COLORS = ['accent', 'blue', 'indigo', 'teal', 'green', 'orange', 'red', 'pink', 'graphite']

// Perspective positions along left and right sides of the street (closest first)
const SIGN_SLOTS = [
  { at: [540, 1055], size: [430, 325], near: 1.25, side: 'left' },
  { at: [2150, 1055], size: [430, 325], near: 1.25, side: 'right' },
  { at: [645, 745], size: [350, 268], near: 1.0, side: 'left' },
  { at: [2045, 745], size: [350, 268], near: 1.0, side: 'right' },
  { at: [770, 480], size: [290, 224], near: 0.78, side: 'left' },
  { at: [1920, 480], size: [290, 224], near: 0.78, side: 'right' },
]

export default function Schedule() {
  const sky = useSky()
  useBed('square')
  return (
    <Room shots={SHOTS} light={[0.5, 0.42]} className={`square time-${sky.time}`}>
      <Plate name="schedule_day" variant={SKIES[sky.time] ?? 'schedule_day'} ms={2400}>
        <Motes kind={sky.season === 'winter' ? 'snow' : 'dust'} box={[200, 100, 2480, 1400]} near={[0.7, 1.3]} power={sky.dark ? 0.35 : 0.48} />
        {sky.dark && (
          <>
            <Light at={[525, 805]} kind="candle" color={[1, 0.68, 0.3]} reach={720} power={0.62} />
            <Light at={[2490, 965]} kind="candle" color={[1, 0.68, 0.3]} reach={720} power={0.62} />
          </>
        )}
        <Square />
      </Plate>
    </Room>
  )
}

function Square() {
  const { t, today, lang, api, say, ask } = useWorld()
  const { minutes } = useNow()
  const tall = useTall()
  const router = useRouter()
  const store = useStore()
  const tasks = useTasks()
  const [offset, setOffset] = useState(0)
  const [shift, setShift] = useState(0)
  const [weekOpen, setWeekOpen] = useState(false)
  const [editing, setEditing] = useState(null) // null | { mode: 'new' | 'week' | 'plan', item }
  const handledNew = useRef(false)

  const activeDay = addDays(today, offset)
  const activeWeekday = weekday(activeDay) + 1
  const day = useDay(activeDay, tasks.list)
  const { data: weekAll, load: reloadWeek } = useData('/api/timetable')

  useEffect(() => {
    if (router.params.get('new') && !handledNew.current) {
      handledNew.current = true
      setEditing({ mode: 'new', day: activeDay, weekday: activeWeekday })
    }
  }, [router.params, activeDay, activeWeekday])

  // Put current or next entry closest on the street
  const ordered = useMemo(() => {
    const list = day.list
    if (!list.length) return []
    const focusIdx = offset === 0 ? list.findIndex((e) => e.end > minutes) : 0
    const startIdx = Math.max(0, (focusIdx < 0 ? Math.max(0, list.length - 1) : focusIdx) + shift)
    return list.slice(startIdx, startIdx + SIGN_SLOTS.length)
  }, [day.list, offset, minutes, shift])

  const hourAngle = ((minutes % 720) / 720) * 360
  const minAngle = ((minutes % 60) / 60) * 360

  const saveEntry = async (payload, isPlan, editId) => {
    try {
      if (isPlan) {
        if (editId) await api(`/api/day-plans/${editId}`, { method: 'PATCH', body: payload })
        else await api('/api/day-plans', { method: 'POST', body: payload })
      } else {
        if (editId) await api(`/api/timetable/${editId}`, { method: 'PATCH', body: payload })
        else await api('/api/timetable', { method: 'POST', body: payload })
      }
      sound.play('chime')
      store.refresh('/api/timetable', '/api/day-plans', '/api/hub')
      reloadWeek()
      setEditing(null)
      say(t('Расписание обновлено', 'Schedule saved'))
    } catch {
      say({ text: t('Не удалось сохранить запись. Проверьте время.', 'Could not save entry. Check the times.'), tone: 'bad' })
      throw new Error('save')
    }
  }

  const removeEntry = async (entry) => {
    const yes = await ask({ title: t('Удалить из расписания?', 'Delete schedule entry?'), text: entry.title, yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
    if (!yes) return
    const isPlan = entry.plan || entry.day
    await api(isPlan ? `/api/day-plans/${entry.id}` : `/api/timetable/${entry.id}`, { method: 'DELETE' })
    store.refresh('/api/timetable', '/api/day-plans', '/api/hub')
    reloadWeek()
    setEditing(null)
    say(t('Запись удалена', 'Entry deleted'))
  }

  return (
    <>
      {/* Live astronomical clock dial on the tower */}
      <Hot
        label={t('Недельные часы', 'Weekly clock')}
        hint={t('Открыть всю неделю и редактор расписания', 'Open full week and schedule editor')}
        rect={[1240, 540, 1448, 748]}
        glow={[1344, 646]}
        color={[1, 0.82, 0.4]}
        ribbon="top"
        className="square-clock"
        onPress={() => {
          sound.play('clasp')
          setWeekOpen(true)
        }}
      >
        <Prop name="dial" className="square-dial-bg" />
        <i className="square-hand-h" style={{ rotate: `${hourAngle}deg` }} aria-hidden="true" />
        <i className="square-hand-m" style={{ rotate: `${minAngle}deg` }} aria-hidden="true" />
      </Hot>

      {/* Current status pill over the square */}
      <Spot at={[1344, 210]} near={0.95} className="square-banner">
        <h1>{t(...DAYS_LONG[weekday(activeDay)])}</h1>
        <p>
          {displayDate(activeDay, lang, { day: 'numeric', month: 'long' })} · {clock(minutes)}
          {offset === 0 && day.now ? ` · ${day.now.title} (${span(day.now.end - minutes, t)})` : ''}
        </p>
      </Spot>

      {/* Hanging shop signs along both sides of the street */}
      {ordered.map((entry, idx) => {
        const slot = SIGN_SLOTS[idx]
        const isNow = offset === 0 && day.now?.key === entry.key
        return (
          <Spot
            key={entry.key}
            at={slot.at}
            size={slot.size}
            near={slot.near}
            className="shop-sign"
            data-now={isNow || undefined}
            data-done={entry.done || undefined}
            style={{ '--own': paint(entry.color) }}
          >
            <Prop name={SHOPS[idx % SHOPS.length]} className="shop-sign-bg" />
            <div className="shop-sign-body">
              <button
                type="button"
                className="shop-sign-open"
                onClick={() => {
                  sound.play('press')
                  const raw = entry.plan ? entry : (weekAll ?? []).find((w) => w.id === entry.id) ?? entry
                  setEditing({ mode: entry.plan ? 'plan' : 'week', item: raw, day: activeDay, weekday: activeWeekday })
                }}
              >
                <time>
                  {clock(entry.start)} - {clock(entry.end)}
                </time>
                <strong>{entry.title}</strong>
                {entry.room && <small>{entry.room}</small>}
              </button>
              {entry.markable && (
                <button
                  type="button"
                  className="shop-sign-check"
                  aria-pressed={!!entry.done}
                  aria-label={entry.done ? t('Снять отметку', 'Unmark') : t('Отметить сделанным', 'Mark done')}
                  onClick={() => {
                    sound.play(entry.done ? 'press' : 'seal')
                    day.mark(entry, !entry.done)
                  }}
                >
                  <Icon name={entry.done ? 'check' : 'circle'} />
                </button>
              )}
            </div>
          </Spot>
        )
      })}

      {day.ready && !day.list.length && (
        <Spot at={[1344, 1020]} near={1.15} className="square-empty">
          <p>{t('В этот день площадь тиха и свободна', 'The square is quiet and free this day')}</p>
          <Button tone="wax" icon="plus" onClick={() => setEditing({ mode: 'new', day: activeDay, weekday: activeWeekday })}>
            {t('Добавить дело', 'Add entry')}
          </Button>
        </Spot>
      )}

      {/* Day & navigation controls along the cobblestones */}
      <Spot at={[1344, tall ? 1235 : 1345]} near={1.28} className="square-bar">
        <div className="square-days">
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(today, i - weekday(today))
            const diff = Math.round((new Date(`${d}T12:00:00Z`) - new Date(`${today}T12:00:00Z`)) / 86400000)
            return (
              <button
                key={i}
                type="button"
                data-on={d === activeDay || undefined}
                data-today={d === today || undefined}
                onClick={() => {
                  sound.play('step')
                  setOffset(diff)
                  setShift(0)
                }}
              >
                {t(...DAYS_SHORT[i])}
              </button>
            )
          })}
        </div>
        <div className="square-actions">
          {day.list.length > SIGN_SLOTS.length && (
            <>
              <Button tone="wood" icon="left" disabled={shift <= 0} onClick={() => setShift((s) => Math.max(0, s - 2))}>
                {t('Раньше', 'Earlier')}
              </Button>
              <Button tone="wood" icon="right" onClick={() => setShift((s) => (s + 2 < day.list.length ? s + 2 : 0))}>
                {t('Позже', 'Later')}
              </Button>
            </>
          )}
          <Button tone="wood" icon="clock" onClick={() => setWeekOpen(true)}>
            {t('Вся неделя', 'Full week')}
          </Button>
          <Button tone="wax" icon="plus" onClick={() => setEditing({ mode: 'new', day: activeDay, weekday: activeWeekday })}>
            {t('Новое дело', 'New entry')}
          </Button>
        </div>
      </Spot>

      {weekOpen && (
        <WeekSheet
          entries={weekAll ?? []}
          onEdit={(item) => {
            setWeekOpen(false)
            setEditing({ mode: 'week', item, day: activeDay, weekday: item.weekday })
          }}
          onAdd={() => {
            setWeekOpen(false)
            setEditing({ mode: 'new', day: activeDay, weekday: activeWeekday })
          }}
          onClose={() => setWeekOpen(false)}
        />
      )}

      {editing && (
        <EntrySheet
          state={editing}
          onSave={saveEntry}
          onDelete={editing.item?.id ? () => removeEntry(editing.item) : null}
          onClose={() => {
            setEditing(null)
            if (router.params.get('new')) router.swap('/app/schedule')
          }}
        />
      )}
    </>
  )
}

function WeekSheet({ entries, onEdit, onAdd, onClose }) {
  const { t } = useWorld()
  return (
    <Sheet
      title={t('Недельные часы', 'Weekly timetable')}
      closeLabel={t('Закрыть', 'Close')}
      size="xl"
      kind={2}
      onClose={onClose}
      foot={
        <Button tone="wax" icon="plus" onClick={onAdd}>
          {t('Добавить в расписание', 'Add entry')}
        </Button>
      }
    >
      <div className="week-grid">
        {DAYS_LONG.map((label, i) => {
          const wd = i + 1
          const list = entries.filter((e) => e.weekday === wd).sort((a, b) => a.start_min - b.start_min)
          return (
            <section key={wd} className="week-col">
              <h3>{t(...label)}</h3>
              {!list.length && <p className="week-empty">{t('Свободно', 'Free')}</p>}
              <ul>
                {list.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => onEdit(e)} style={{ '--own': paint(e.color) }}>
                      <time>{clock(e.start_min)}-{clock(e.end_min)}</time>
                      <b>{e.title}</b>
                      {e.room && <small>{e.room}</small>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </Sheet>
  )
}

function EntrySheet({ state, onSave, onDelete, onClose }) {
  const { t } = useWorld()
  const item = state.item
  const isNew = state.mode === 'new'
  const [isPlan, setIsPlan] = useState(state.mode === 'plan')
  const [title, setTitle] = useState(item?.title ?? '')
  const [start, setStart] = useState(item ? clock(item.start_min ?? item.start ?? 540) : '09:00')
  const [end, setEnd] = useState(item ? clock(item.end_min ?? item.end ?? 600) : '10:00')
  const [weekdays, setWeekdays] = useState(item?.weekday ? [item.weekday] : [state.weekday ?? 1])
  const [planDay, setPlanDay] = useState(item?.day ?? state.day)
  const [kind, setKind] = useState(item?.kind ?? 'study')
  const [room, setRoom] = useState(item?.room ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [color, setColor] = useState(item?.color ?? 'blue')
  const [checkable, setCheckable] = useState(item?.checkable ?? true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggleDay = (d) => setWeekdays((old) => (old.includes(d) ? old.filter((x) => x !== d) : [...old, d].sort()))

  const submit = async () => {
    if (!title.trim()) return setError(t('Укажите название.', 'Enter a title.'))
    const start_min = Math.round(toMinutes(start) / 5) * 5
    const end_min = end === '00:00' ? 1440 : Math.round(toMinutes(end) / 5) * 5
    if (end_min <= start_min) return setError(t('Конец должен быть позже начала.', 'End time must be after start time.'))
    if (!isPlan && !weekdays.length) return setError(t('Выберите хотя бы один день недели.', 'Choose at least one weekday.'))
    setBusy(true)
    setError('')
    try {
      const base = { title: title.trim(), start_min, end_min, kind, room: room.trim(), note: note.trim(), color }
      if (isPlan) await onSave({ ...base, day: planDay }, true, item?.id)
      else if (item?.id) await onSave({ ...base, weekday: weekdays[0], checkable }, false, item.id)
      else await onSave({ ...base, weekdays, checkable }, false, null)
    } catch {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={isNew ? t('Новое дело в расписание', 'New schedule entry') : t('Изменить расписание', 'Edit entry')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          {onDelete && (
            <Button tone="quiet" icon="trash" onClick={onDelete}>
              {t('Удалить', 'Delete')}
            </Button>
          )}
          {error && <p className="sheet-error" role="alert">{error}</p>}
          <Button tone="wax" type="submit" busy={busy}>
            {isNew ? t('Добавить', 'Add') : t('Сохранить', 'Save')}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        {isNew && (
          <Choice
            label={t('Тип', 'Type')}
            value={isPlan ? 'plan' : 'week'}
            onChange={(v) => setIsPlan(v === 'plan')}
            options={[
              { value: 'week', label: t('Каждую неделю', 'Weekly') },
              { value: 'plan', label: t('Разовое на дату', 'One-off date') },
            ]}
          />
        )}
        <Field label={t('Название', 'Title')}>
          <Line value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={t('Пара, смена, тренировка…', 'Class, shift, workout…')} data-first />
        </Field>
        <div className="row">
          <Field label={t('Начало', 'Start')}>
            <Line type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label={t('Конец', 'End')}>
            <Line type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label={t('Вид', 'Kind')}>
            <Pick label={t('Вид', 'Kind')} value={kind} onChange={setKind} options={KINDS.map(([v, ru, en]) => ({ value: v, label: t(ru, en) }))} />
          </Field>
        </div>
        {isPlan ? (
          <Field label={t('Дата', 'Date')}>
            <Line type="date" value={planDay} onChange={(e) => setPlanDay(e.target.value)} />
          </Field>
        ) : (
          <div className="square-pick-days">
            {DAYS_SHORT.map((d, i) => {
              const wd = i + 1
              const on = weekdays.includes(wd)
              return (
                <button key={wd} type="button" data-on={on || undefined} onClick={() => (item?.id ? setWeekdays([wd]) : toggleDay(wd))}>
                  {t(...d)}
                </button>
              )
            })}
          </div>
        )}
        <Field label={t('Место / аудитория', 'Room / place')}>
          <Line value={room} onChange={(e) => setRoom(e.target.value)} maxLength={120} />
        </Field>
        <Field label={t('Заметка', 'Note')}>
          <Area value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />
        </Field>
        <Field label={t('Цвет вывески', 'Sign colour')} group>
          <Choice label={t('Цвет', 'Colour')} value={color} onChange={setColor} bare options={COLORS.map((c) => ({ value: c, label: c, color: paint(c) }))} />
        </Field>
        {!isPlan && (
          <Tick checked={checkable} onChange={setCheckable}>
            {t('Можно отмечать как выполненное', 'Can be checked off')}
          </Tick>
        )}
      </div>
    </Sheet>
  )
}
