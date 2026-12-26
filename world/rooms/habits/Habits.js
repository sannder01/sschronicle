'use client'
// The greenhouse: every habit is a living plant on wooden shelves. Its size reflects its streak,
// watering makes it bloom, neglect makes it wilt.
import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, displayDate, weekday } from '@/lib/dates'
import { isScheduled } from '@/lib/habits'
import { useHabits } from '../../data/habits'
import { count, DAYS_SHORT } from '../../data/words'
import { hash } from '../../engine/math'
import { useRouter } from '../../ui/router'
import { Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Choice, Field, Icon, Line, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './habits.css'

const SHOTS = {
  greenhouse: {
    focus: 1.0,
    phone: { rect: [560, 0, 1214, 1512], fit: 'cover', look: true, frames: [680, 1344, 2000] },
  },
}
const SPECIES = ['lavender', 'sunflower', 'rose', 'lemon', 'moonflower', 'fern', 'tulip', 'mushroom']
const COLORS = ['#3f7fb5', '#4f8a5b', '#b5733a', '#7a5aa6', '#2f8a8a', '#b5483a']
// 3 tiers of greenhouse shelves: [x0, x1, shelfY, potHeight, near]
const SHELVES = [
  { x0: 440, x1: 2240, y: 590, h: 255, near: 0.94, slots: 6 },
  { x0: 380, x1: 2300, y: 880, h: 270, near: 1.12, slots: 6 },
  { x0: 450, x1: 1920, y: 1150, h: 295, near: 1.32, slots: 5 },
]

function stageFor(streak) {
  if (streak >= 60) return 5
  if (streak >= 21) return 4
  if (streak >= 7) return 3
  if (streak >= 3) return 2
  return 1
}

export default function Habits() {
  useBed('garden')
  return (
    <Room shots={SHOTS} light={[0.5, 0.35]} className="garden">
      <Plate name="habits_greenhouse">
        <Motes kind="dust" box={[250, 100, 2450, 1350]} near={[0.85, 1.35]} power={0.48} />
        <Motes kind="petals" box={[300, 80, 2400, 1250]} near={[0.7, 1.1]} count={14} />
        <Light at={[1344, 340]} kind="steady" color={[1, 0.94, 0.72]} reach={1500} power={0.34} />
        <Greenhouse />
      </Plate>
    </Room>
  )
}

function Greenhouse() {
  const { t, today, say, ask } = useWorld()
  const router = useRouter()
  const { burst } = useRoom()
  const habits = useHabits()
  const [selected, setSelected] = useState(null)
  const [creating, setCreating] = useState(false)
  const [pruning, setPruning] = useState(false)
  const [page, setPage] = useState(0)
  const handled = useRef(null)

  const askedId = router.params.get('habit')
  const askNew = router.params.get('new')
  useEffect(() => {
    if (askNew && handled.current !== 'new') {
      handled.current = 'new'
      setCreating(true)
    } else if (askedId && habits.ready && handled.current !== askedId) {
      const h = habits.list.find((x) => String(x.id) === String(askedId))
      if (h) {
        handled.current = askedId
        setSelected(h)
      }
    }
  }, [askedId, askNew, habits.ready, habits.list])

  const capacity = SHELVES.reduce((s, x) => s + x.slots, 0)
  const pages = Math.max(1, Math.ceil(habits.list.length / capacity))
  const safePage = Math.min(page, pages - 1)
  const shown = habits.list.slice(safePage * capacity, safePage * capacity + capacity)
  const planned = habits.list.filter((h) => h.scheduled_today)
  const doneCount = planned.filter((h) => h.done_today).length

  const placed = useMemo(() => {
    const out = []
    let idx = 0
    for (const shelf of SHELVES) {
      const row = shown.slice(idx, idx + shelf.slots)
      idx += shelf.slots
      const n = row.length
      row.forEach((habit, i) => {
        const share = n === 1 ? 0.5 : (i + 0.5) / n
        const x = shelf.x0 + (shelf.x1 - shelf.x0) * share
        const species = SPECIES[hash(habit.id + habit.name) % SPECIES.length]
        const run = habit.streak ?? habit.current_streak ?? 0
        const stage = stageFor(run)
        const wilted = habit.scheduled_today && !habit.done_today && run === 0
        out.push({ habit, x, y: shelf.y, h: shelf.h, near: shelf.near, prop: `${species}-${stage}`, wilted, run })
      })
    }
    return out
  }, [shown])

  const water = (habit, x, y, near) => (e) => {
    if (!habit.scheduled_today && !habit.done_today) {
      setSelected(habit)
      return
    }
    const next = !habit.done_today
    sound.play(next ? 'water' : 'press')
    if (next) burst({ at: [x, y - 120], kind: 'water', near })
    habits.mark(habit, habits.today, next, e.currentTarget)
  }

  const waterNext = (e) => {
    const target = planned.find((h) => !h.done_today)
    if (!target) {
      say(t('Все растения на сегодня уже политы!', 'All of today’s plants are watered!'))
      return
    }
    const spot = placed.find((p) => p.habit.id === target.id)
    sound.play('water')
    if (spot) burst({ at: [spot.x, spot.y - 120], kind: 'water', near: spot.near })
    habits.mark(target, habits.today, true, e.currentTarget)
  }

  const liveSelected = selected ? habits.list.find((h) => h.id === selected.id) ?? selected : null

  return (
    <>
      {/* Greenhouse summary plaque */}
      <Spot at={[1344, 150]} near={0.9} className="garden-banner">
        <h1>{t('Оранжерея привычек', 'Greenhouse of habits')}</h1>
        <p>
          {planned.length
            ? t(`Полито сегодня: ${doneCount} из ${planned.length}`, `Watered today: ${doneCount} of ${planned.length}`)
            : t('Посадите первое семя, чтобы вырастить привычку', 'Plant your first seed to grow a habit')}
        </p>
      </Spot>

      {/* Living potted plants on the 3 shelves */}
      {placed.map(({ habit, x, y, h, near, prop, wilted, run }) => (
        <Spot
          key={habit.id}
          at={[x, y]}
          size={[260, h + 100]}
          origin={[0.5, 0.82]}
          near={near}
          className="pot"
          data-done={habit.done_today || undefined}
          data-wilted={wilted || undefined}
          data-rest={!habit.scheduled_today || undefined}
        >
          <button
            type="button"
            className="pot-plant"
            onClick={water(habit, x, y, near)}
            aria-pressed={!!habit.done_today}
            aria-label={`${habit.name}: ${habit.done_today ? t('полито', 'watered') : t('полить', 'water')}`}
            title={habit.scheduled_today ? (habit.done_today ? t('Снять полив', 'Undo watering') : t('Полить привычку', 'Water habit')) : t('Сегодня день отдыха', 'Rest day today')}
          >
            <Prop name={prop} />
          </button>
          <button
            type="button"
            className="pot-tag"
            onClick={() => {
              sound.play('paper')
              setSelected(habit)
            }}
            aria-label={`${t('Гербарий', 'Herbarium')}: ${habit.name}`}
          >
            <Prop name="plant-tag" className="pot-tag-bg" />
            <span className="pot-tag-text">
              <b>{habit.name}</b>
              <small>
                {run > 0 ? count(run, t, ['день', 'дня', 'дней'], ['day', 'days']) : t('росток', 'sprout')}
              </small>
            </span>
          </button>
        </Spot>
      ))}

      {pages > 1 && (
        <Spot at={[1344, 1390]} near={1.32} className="garden-pager">
          <Button tone="wood" icon="left" disabled={safePage === 0} onClick={() => setPage((p) => p - 1)}>
            {t('Назад', 'Back')}
          </Button>
          <span>
            {safePage + 1} / {pages}
          </span>
          <Button tone="wood" icon="right" disabled={safePage >= pages - 1} onClick={() => setPage((p) => p + 1)}>
            {t('Дальше', 'Next')}
          </Button>
        </Spot>
      )}

      {/* Interactive garden tools in the foreground */}
      <Hot
        label={t('Посадить привычку', 'Plant a habit')}
        hint={t('Пакетик семян для новой привычки', 'Seed packet for a new habit')}
        at={[580, 1412]}
        size={[186, 220]}
        near={1.38}
        ribbon="top"
        className="garden-tool"
        onPress={() => {
          sound.play('paper')
          setCreating(true)
        }}
      >
        <Prop name="seed-packet" />
      </Hot>

      <Hot
        label={t('Полить следующее', 'Water next')}
        hint={planned.length - doneCount > 0 ? t(`Осталось полить: ${planned.length - doneCount}`, `${planned.length - doneCount} left to water`) : t('Всё полито', 'All watered')}
        at={[1940, 1385]}
        size={[265, 155]}
        near={1.38}
        ribbon="top"
        color={[0.45, 0.85, 1]}
        className="garden-tool"
        onPress={waterNext}
      >
        <Prop name="watering-can" />
      </Hot>

      <Hot
        label={t('Порядок полок', 'Arrange shelves')}
        hint={t('Переставить горшки или найти привычку', 'Reorder pots or browse all habits')}
        at={[2175, 1385]}
        size={[126, 200]}
        near={1.38}
        ribbon="top"
        className="garden-tool"
        onPress={() => {
          sound.play('clasp')
          setPruning(true)
        }}
      >
        <Prop name="shears" />
      </Hot>

      {creating && (
        <HabitFormSheet
          onSave={async (body) => {
            await habits.save(body)
            sound.play('chime')
            say(t('Семя посажено', 'Seed planted'))
            setCreating(false)
            if (askNew) router.swap('/app/habits')
          }}
          onClose={() => {
            setCreating(false)
            if (askNew) router.swap('/app/habits')
          }}
        />
      )}

      {liveSelected && (
        <HerbariumSheet
          habit={liveSelected}
          today={habits.today || today}
          onMark={(date, completed, el) => {
            sound.play(completed ? 'water' : 'press')
            return habits.mark(liveSelected, date, completed, el)
          }}
          onSave={async (body) => {
            await habits.save({ ...body, id: liveSelected.id })
            say(t('Привычка обновлена', 'Habit updated'))
          }}
          onDelete={async () => {
            const yes = await ask({ title: t('Убрать растение?', 'Delete habit?'), text: t('Вся история поливов исчезнет.', 'All watering history will be removed.'), yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
            if (!yes) return
            await habits.remove(liveSelected)
            setSelected(null)
            say(t('Привычка удалена', 'Habit deleted'))
            if (askedId) router.swap('/app/habits')
          }}
          onClose={() => {
            setSelected(null)
            if (askedId) router.swap('/app/habits')
          }}
        />
      )}

      {pruning && (
        <OrderSheet
          list={habits.list}
          onSelect={(h) => {
            setPruning(false)
            setSelected(h)
          }}
          onMove={async (idx, dir) => {
            const ids = habits.list.map((h) => h.id)
            const next = idx + dir
            if (next < 0 || next >= ids.length) return
            ;[ids[idx], ids[next]] = [ids[next], ids[idx]]
            await habits.order(ids)
            sound.play('stone')
          }}
          onClose={() => setPruning(false)}
        />
      )}
    </>
  )
}

function HabitFormSheet({ habit = null, onSave, onClose }) {
  const { t } = useWorld()
  const [name, setName] = useState(habit?.name ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [frequency, setFrequency] = useState(habit?.frequency ?? 'daily')
  const [days, setDays] = useState(habit?.days ?? [0, 1, 2, 3, 4, 5, 6])
  const [color, setColor] = useState(habit?.color ?? COLORS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggleDay = (d) => setDays((old) => (old.includes(d) ? old.filter((x) => x !== d) : [...old, d].sort()))
  const submit = async () => {
    if (!name.trim()) return setError(t('Назовите привычку.', 'Give the habit a name.'))
    if (frequency === 'custom' && !days.length) return setError(t('Выберите хотя бы один день.', 'Pick at least one day.'))
    setBusy(true)
    setError('')
    try {
      await onSave({ name: name.trim(), description: description.trim(), frequency, days: frequency === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : days, color })
    } catch {
      setBusy(false)
      setError(t('Не удалось сохранить привычку.', 'Could not save habit.'))
    }
  }
  return (
    <Sheet
      title={habit ? t('Изменить привычку', 'Edit habit') : t('Новое семя', 'Plant a new habit')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          {error && <p className="sheet-error" role="alert">{error}</p>}
          <Button tone="wax" type="submit" busy={busy}>
            {habit ? t('Сохранить', 'Save') : t('Посадить', 'Plant')}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        <Field label={t('Название', 'Name')}>
          <Line value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder={t('Например: Читать 20 минут', 'For example: Read 20 minutes')} data-first />
        </Field>
        <Field label={t('Заметка для себя', 'Note')}>
          <Area value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} placeholder={t('Когда или зачем это делать', 'When or why to do it')} />
        </Field>
        <Field label={t('Полив по расписанию', 'Schedule')} group>
          <Choice
            label={t('Частота', 'Frequency')}
            value={frequency}
            onChange={setFrequency}
            options={[
              { value: 'daily', label: t('Каждый день', 'Every day') },
              { value: 'custom', label: t('По дням недели', 'Selected days') },
            ]}
          />
        </Field>
        {frequency === 'custom' && (
          <div className="garden-days">
            {DAYS_SHORT.map((d, i) => (
              <button key={i} type="button" data-on={days.includes(i) || undefined} onClick={() => toggleDay(i)}>
                {t(...d)}
              </button>
            ))}
          </div>
        )}
        <Field label={t('Оттенок метки', 'Tag colour')} group>
          <Choice label={t('Цвет', 'Colour')} value={color} onChange={setColor} bare options={COLORS.map((c) => ({ value: c, label: c, color: c }))} />
        </Field>
      </div>
    </Sheet>
  )
}

function HerbariumSheet({ habit, today, onMark, onSave, onDelete, onClose }) {
  const { t, lang } = useWorld()
  const [editing, setEditing] = useState(false)
  const species = SPECIES[hash(habit.id + habit.name) % SPECIES.length]
  const run = habit.streak ?? habit.current_streak ?? 0
  const stage = stageFor(run)
  const logged = useMemo(() => new Set((habit.logs ?? []).filter((l) => l.completed).map((l) => l.logged_at)), [habit.logs])
  const calendar = useMemo(() => Array.from({ length: 28 }, (_, i) => addDays(today, -(27 - i))), [today])

  if (editing) {
    return (
      <HabitFormSheet
        habit={habit}
        onSave={async (body) => {
          await onSave(body)
          setEditing(false)
        }}
        onClose={() => setEditing(false)}
      />
    )
  }

  return (
    <Sheet
      title={habit.name}
      closeLabel={t('Закрыть', 'Close')}
      kind={1}
      size="l"
      onClose={onClose}
      foot={
        <>
          <Button tone="quiet" icon="trash" onClick={onDelete}>
            {t('Удалить', 'Delete')}
          </Button>
          <Button tone="quiet" icon="edit" onClick={() => setEditing(true)}>
            {t('Изменить', 'Edit')}
          </Button>
          {habit.scheduled_today && (
            <Button tone="wax" icon="drop" onClick={(e) => onMark(today, !habit.done_today, e.currentTarget)}>
              {habit.done_today ? t('Снять полив сегодня', 'Undo today') : t('Полить сегодня', 'Water today')}
            </Button>
          )}
        </>
      }
    >
      <div className="herbarium">
        <div className="herbarium-top">
          <div className="herbarium-art">
            <Prop name={`${species}-${stage}`} />
          </div>
          <div className="herbarium-info">
            {habit.description && <p className="herbarium-desc">{habit.description}</p>}
            <dl className="herbarium-stats">
              <div>
                <dt>{t('Серия', 'Streak')}</dt>
                <dd>{run}</dd>
              </div>
              <div>
                <dt>{t('Рекорд', 'Best')}</dt>
                <dd>{habit.best_streak ?? 0}</dd>
              </div>
              <div>
                <dt>{t('Всего поливов', 'Total')}</dt>
                <dd>{habit.total_logs ?? logged.size}</dd>
              </div>
            </dl>
          </div>
        </div>
        <h3>{t('Последние 28 дней (нажмите, чтобы поправить день)', 'Last 28 days (press any day to toggle)')}</h3>
        <div className="herbarium-grid">
          {calendar.map((day) => {
            const can = day >= habit.start_date && day <= today && isScheduled(habit, day)
            const done = logged.has(day)
            return (
              <button
                key={day}
                type="button"
                className="herbarium-day"
                disabled={!can}
                data-done={done || undefined}
                data-today={day === today || undefined}
                title={`${displayDate(day, lang, { day: 'numeric', month: 'short' })} (${t(...DAYS_SHORT[weekday(day)])})`}
                onClick={(e) => can && onMark(day, !done, e.currentTarget)}
              >
                <span>{day.slice(8)}</span>
              </button>
            )
          })}
        </div>
      </div>
    </Sheet>
  )
}

function OrderSheet({ list, onSelect, onMove, onClose }) {
  const { t } = useWorld()
  return (
    <Sheet title={t('Расположение на полках', 'Shelf order')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={onClose}>
      <div className="sheet-form">
        {!list.length && <p>{t('Пока ни одного растения.', 'No plants yet.')}</p>}
        <ul className="garden-order">
          {list.map((h, i) => (
            <li key={h.id}>
              <button type="button" className="garden-order-name" onClick={() => onSelect(h)}>
                <b>{h.name}</b>
                <small>{count(h.streak ?? h.current_streak ?? 0, t, ['день', 'дня', 'дней'], ['day', 'days'])}</small>
              </button>
              <Button tone="quiet" icon="up" label={t('Выше', 'Move up')} disabled={i === 0} onClick={() => onMove(i, -1)} />
              <Button tone="quiet" icon="down" label={t('Ниже', 'Move down')} disabled={i === list.length - 1} onClick={() => onMove(i, 1)} />
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}
