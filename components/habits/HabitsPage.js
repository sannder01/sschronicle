'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '@/components/AppContext'
import { useOpenNew } from '@/components/search'
import { Button, Dialog, EmptyState, Input, LoadingState, Menu } from '@/components/ui'
import { api } from '@/lib/client'
import { addDays, displayDate, weekday } from '@/lib/dates'
import { isScheduled, scheduledDays } from '@/lib/habits'
import { trackingErrorMessage } from '@/lib/tracking-client'
import { CHALLENGE_COLORS } from '@/components/challenges/ChallengeForm'
import Icon from '@/components/Icon'
import DailyRing from './DailyRing'
import { celebrate } from '@/components/rewards'
import { Stage, useMatterData, useNarrow } from '@/components/matter/store'
import { habitWave } from '@/components/matter/numbers'

function HabitForm({ initial, onClose, onSave, busy }) {
  const { t, language } = useApp()
  const [form, setForm] = useState({
    name: '',
    description: '',
    color: '#007aff',
    frequency: 'daily',
    days: [0, 1, 2, 3, 4, 5, 6],
    ...initial,
  })
  const labels =
    language === 'en'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  function setDays(days) {
    setForm((old) => ({ ...old, days, frequency: days.length === 7 ? 'daily' : 'custom' }))
  }
  const selected = scheduledDays(form)
  return (
    <Dialog
      open
      title={initial?.id ? t('Изменить привычку', 'Edit habit') : t('Новая привычка', 'New habit')}
      onClose={busy ? undefined : onClose}
    >
      <form
        className="stack tracking-form"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(form)
        }}
      >
        <label className="field">
          {t('Название', 'Name')}
          <Input
            autoFocus
            required
            maxLength={160}
            value={form.name}
            onChange={(event) => setForm((old) => ({ ...old, name: event.target.value }))}
            placeholder={t('Например, читать 20 минут', 'For example, read for 20 minutes')}
          />
        </label>
        <label className="field">
          {t('Описание', 'Description')}
          <textarea
            className="input"
            rows={2}
            maxLength={2000}
            value={form.description || ''}
            onChange={(event) => setForm((old) => ({ ...old, description: event.target.value }))}
          />
        </label>
        <fieldset className="tracking-fieldset">
          <legend>{t('Повторять', 'Repeat')}</legend>
          <div className="tracking-schedule-presets">
            {[
              [[0, 1, 2, 3, 4, 5, 6], t('Каждый день', 'Every day')],
              [[0, 1, 2, 3, 4], t('Будни', 'Weekdays')],
              [[5, 6], t('Выходные', 'Weekends')],
            ].map(([days, label]) => (
              <Button key={label} variant="secondary" type="button" onClick={() => setDays(days)}>
                {label}
              </Button>
            ))}
          </div>
          <div className="habit-week-picker">
            {labels.map((label, index) => (
              <button
                type="button"
                key={index}
                className={selected.includes(index) ? 'selected' : ''}
                aria-pressed={selected.includes(index)}
                onClick={() =>
                  setDays(
                    selected.includes(index)
                      ? selected.length > 1
                        ? selected.filter((day) => day !== index)
                        : selected
                      : [...selected, index].sort(),
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        {initial?.id && (
          <p className="muted tracking-caption">
            {t(
              'Изменение расписания пересчитывает серии. Существующие отметки сохраняются.',
              'Changing the schedule recalculates streaks. Existing check-ins are kept.',
            )}
          </p>
        )}
        <fieldset className="tracking-fieldset">
          <legend>{t('Цвет', 'Color')}</legend>
          <div className="tracking-swatches">
            {CHALLENGE_COLORS.map((color, index) => (
              <button
                type="button"
                key={color}
                className={`tracking-swatch ${form.color === color ? 'selected' : ''}`}
                style={{ '--item-color': color }}
                aria-pressed={form.color === color}
                aria-label={`${t('Цвет', 'Color')} ${index + 1}`}
                onClick={() => setForm((old) => ({ ...old, color }))}
              />
            ))}
          </div>
        </fieldset>
        <div className="tracking-dialog-actions">
          <Button variant="secondary" type="button" disabled={busy} onClick={onClose}>
            {t('Отмена', 'Cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={busy || !form.name.trim()}>
            {busy ? t('Сохранение…', 'Saving…') : t('Сохранить', 'Save')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function HabitHistory({ habit, day, onClose, mark, busy }) {
  const { t, language } = useApp()
  const [month, setMonth] = useState((day || habit.today).slice(0, 7)),
    [selected, setSelected] = useState(day || habit.today)
  const first = `${month}-01`,
    last = addDays(
      `${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7)}-01`,
      -1,
    )
  const logs = new Map(habit.logs.map((log) => [log.logged_at, log.completed]))
  const dates = Array.from({ length: Number(last.slice(8, 10)) }, (_, i) => addDays(first, i))
  const labels =
    language === 'en'
      ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
      : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const selectedDone = logs.get(selected) === true
  const canEdit = selected >= habit.start_date && selected <= habit.today
  return (
    <Dialog open title={habit.name} onClose={onClose}>
      <div className="habit-history" style={{ '--item-color': habit.color }}>
        <p className="muted tracking-caption">
          {t('Серия', 'Streak')}: {habit.streak} · {t('Лучшая', 'Best')}: {habit.best_streak} ·{' '}
          {t('Всего', 'Total')}: {habit.total_logs}
        </p>
        <div className="tracking-month-nav">
          <Button
            variant="ghost"
            aria-label={t('Предыдущий месяц', 'Previous month')}
            disabled={first <= habit.start_date}
            onClick={() => setMonth(addDays(first, -1).slice(0, 7))}
          >
            ‹
          </Button>
          <strong>
            {displayDate(first, language, { month: 'long', year: 'numeric', day: undefined })}
          </strong>
          <Button
            variant="ghost"
            aria-label={t('Следующий месяц', 'Next month')}
            disabled={month >= habit.today.slice(0, 7)}
            onClick={() => setMonth(addDays(last, 1).slice(0, 7))}
          >
            ›
          </Button>
        </div>
        <div className="challenge-day-grid habit-history-grid">
          {labels.map((label, index) => (
            <span key={`label-${index}`} className="tracking-weekday">
              {label}
            </span>
          ))}
          {Array.from({ length: weekday(first) }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {dates.map((date) => (
            <button
              key={date}
              disabled={date > habit.today || date < habit.start_date}
              className={`challenge-day ${logs.get(date) ? 'success' : ''} ${!isScheduled(habit, date) ? 'unscheduled' : ''} ${date === selected ? 'today' : ''}`}
              onClick={() => setSelected(date)}
              aria-label={`${displayDate(date, language)}, ${logs.get(date) ? t('выполнено', 'completed') : t('без отметки', 'not marked')}`}
              aria-pressed={date === selected}
            >
              {Number(date.slice(8))}
              <small>{logs.get(date) ? '✓' : ''}</small>
            </button>
          ))}
        </div>
        <div className="habit-history-action panel">
          <strong>{displayDate(selected, language, { weekday: 'long' })}</strong>
          <span className="muted">
            {selectedDone
              ? t('Выполнено', 'Completed')
              : isScheduled(habit, selected)
                ? t('Без отметки', 'Not marked')
                : t('Выходной от привычки', 'Not scheduled')}
          </span>
          <div className="row">
            <Button
              disabled={busy || !canEdit || !isScheduled(habit, selected) || selectedDone}
              onClick={() => mark(habit, selected, true)}
            >
              {t('Выполнено', 'Completed')}
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !canEdit || !selectedDone}
              onClick={() => mark(habit, selected, false)}
            >
              {t('Отменить отметку', 'Clear check-in')}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

export default function HabitsPage() {
  const { t, language, notify, refreshProfile } = useApp()
  const [habits, setHabits] = useState(null),
    [error, setError] = useState(''),
    [form, setForm] = useState(null),
    [historyOf, setHistoryOf] = useState(null),
    [remove, setRemove] = useState(null),
    [busy, setBusy] = useState(false)
  useOpenNew(() => setForm({}))
  const request = useRef(0),
    mutation = useRef(false)
  const load = useCallback(async () => {
    const version = ++request.current
    try {
      const result = await api('/api/habits')
      if (version === request.current) {
        setHabits(result)
        setError('')
      }
    } catch (err) {
      if (version === request.current) setError(trackingErrorMessage(err, t))
    }
  }, [t])
  useEffect(() => {
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [load])
  async function mutate(url, method, body, after) {
    if (mutation.current) return
    mutation.current = true
    setBusy(true)
    try {
      await api(url, { method, body })
      await load()
      refreshProfile?.()
      after?.()
    } catch (err) {
      notify(trackingErrorMessage(err, t), 'error')
    } finally {
      mutation.current = false
      setBusy(false)
    }
  }
  const mark = (habit, date, completed, after) =>
    mutate(`/api/habits/${habit.id}/log`, 'PUT', { date, completed }, after)
  function reorder(index, direction) {
    const ids = habits.map((habit) => habit.id)
    ;[ids[index], ids[index + direction]] = [ids[index + direction], ids[index]]
    mutate('/api/habits/order', 'PATCH', { ids })
  }
  const scheduled = (habits || []).filter((habit) => habit.scheduled_today),
    done = scheduled.filter((habit) => habit.done_today).length
  const labels =
    language === 'en'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const history = habits?.find((habit) => habit.id === historyOf?.id),
    narrow = useNarrow()
  useMatterData(
    'habits',
    useMemo(() => habits && { ...habitWave(habits), narrow }, [habits, narrow]),
  )
  return (
    <div className="tracking-page habit-page">
      <header className="page-header">
        <div>
          <h1>{t('Привычки', 'Habits')}</h1>
        </div>
        <Button variant="primary" onClick={() => setForm({})}>
          <Icon name="plus" />
          {t('Новая привычка', 'New habit')}
        </Button>
      </header>
      {habits?.length > 0 && (
        <section className="habit-summary">
          {scheduled.length > 0 && (
            <DailyRing
              habits={scheduled}
              label={t(
                `Выполнено ${done} из ${scheduled.length}`,
                `${done} of ${scheduled.length} done`,
              )}
            />
          )}
          <h2>
            {!scheduled.length
              ? t('На сегодня привычек нет', 'No habits for today')
              : done === scheduled.length
                ? t('Всё на сегодня выполнено', 'All done for today')
                : t(
                    `${done} из ${scheduled.length} на сегодня`,
                    `${done} of ${scheduled.length} today`,
                  )}
          </h2>
        </section>
      )}
      <Stage className="habits-stage" />
      {error ? (
        <div className="panel tracking-error" role="alert">
          <p>{error}</p>
          <Button onClick={load}>{t('Повторить', 'Retry')}</Button>
        </div>
      ) : habits === null ? (
        <LoadingState />
      ) : habits.length === 0 ? (
        <EmptyState
          icon="habits"
          title={t('Привычек пока нет', 'No habits yet')}
          description={t(
            'Добавьте привычку и выберите дни недели',
            'Add a habit and pick its weekdays',
          )}
        >
          <Button variant="primary" onClick={() => setForm({})}>
            {t('Добавить привычку', 'Add a habit')}
          </Button>
        </EmptyState>
      ) : (
        <div className="habit-list">
          {habits.map((habit, index) => {
            const logSet = new Set(
              habit.logs.filter((log) => log.completed).map((log) => log.logged_at),
            )
            const week = Array.from({ length: 7 }, (_, i) => addDays(habit.today, i - 6))
            return (
              <article
                key={habit.id}
                className="habit-card panel"
                style={{ '--item-color': habit.color }}
              >
                <div className="habit-card-main">
                  <button
                    className={`habit-check ${habit.done_today ? 'checked' : ''}`}
                    disabled={busy || !habit.scheduled_today}
                    aria-label={`${habit.done_today ? t('Отменить', 'Clear') : t('Выполнить', 'Complete')}: ${habit.name}`}
                    aria-pressed={habit.done_today}
                    onClick={(event) => {
                      const button = event.currentTarget,
                        finishing = !habit.done_today
                      mark(
                        habit,
                        habit.today,
                        finishing,
                        finishing
                          ? () =>
                              celebrate(button, {
                                kind: 'habit',
                                site: 'habits',
                                allDone: scheduled.every(
                                  (other) => other.id === habit.id || other.done_today,
                                ),
                              })
                          : undefined,
                      )
                    }}
                  >
                    {habit.done_today && <Icon name="check" size={16} />}
                  </button>
                  <div className="habit-card-title">
                    <h2>{habit.name}</h2>
                    <p className="muted">
                      {scheduledDays(habit).length === 7
                        ? t('Каждый день', 'Every day')
                        : scheduledDays(habit)
                            .map((day) => labels[day])
                            .join(' · ')}
                      {!habit.scheduled_today ? ` · ${t('сегодня нет', 'not today')}` : ''}
                    </p>
                    {habit.description && <p className="habit-description">{habit.description}</p>}
                  </div>
                  <div className="habit-mini-week">
                    {week.map((date) => (
                      <button
                        key={date}
                        className={`habit-mini-day ${logSet.has(date) ? 'done' : ''} ${!isScheduled(habit, date) ? 'unscheduled' : ''}`}
                        aria-label={`${displayDate(date, language)}: ${logSet.has(date) ? t('выполнено', 'completed') : t('без отметки', 'not marked')}`}
                        onClick={() =>
                          setHistoryOf({
                            id: habit.id,
                            day: date < habit.start_date ? habit.today : date,
                          })
                        }
                      >
                        <span>{labels[weekday(date)]}</span>
                        <i>{logSet.has(date) ? <Icon name="check" size={13} /> : null}</i>
                      </button>
                    ))}
                  </div>
                  <div className="habit-streak" title={t('Дней подряд', 'Days in a row')}>
                    <strong>{habit.streak}</strong>
                    <span>{t('подряд', 'in a row')}</span>
                  </div>
                  <Menu
                    label={`${t('Действия', 'Actions')}: ${habit.name}`}
                    disabled={busy}
                    items={[
                      {
                        label: t('История', 'History'),
                        icon: 'calendar',
                        onClick: () => setHistoryOf({ id: habit.id }),
                      },
                      {
                        label: t('Изменить', 'Edit'),
                        icon: 'edit',
                        onClick: () => setForm(habit),
                      },
                      index > 0 && {
                        label: t('Переместить выше', 'Move up'),
                        icon: 'up',
                        onClick: () => reorder(index, -1),
                      },
                      index < habits.length - 1 && {
                        label: t('Переместить ниже', 'Move down'),
                        icon: 'down',
                        onClick: () => reorder(index, 1),
                      },
                      {
                        label: t('Удалить', 'Delete'),
                        icon: 'trash',
                        danger: true,
                        onClick: () => setRemove(habit),
                      },
                    ]}
                  />
                </div>
              </article>
            )
          })}
        </div>
      )}
      {habits?.length > 0 && (
        <p className="muted tracking-caption tracking-bottom-note">
          {t(
            'В серию идут только запланированные дни, пустой сегодняшний день её не прерывает',
            'Streaks count scheduled days only, and an unmarked today does not break them',
          )}
        </p>
      )}
      {form && (
        <HabitForm
          initial={form}
          busy={busy}
          onClose={() => setForm(null)}
          onSave={(value) =>
            mutate(
              value.id ? `/api/habits/${value.id}` : '/api/habits',
              value.id ? 'PATCH' : 'POST',
              value,
              () => setForm(null),
            )
          }
        />
      )}
      {history && (
        <HabitHistory
          key={history.id}
          habit={history}
          day={historyOf.day}
          busy={busy}
          onClose={() => setHistoryOf(null)}
          mark={mark}
        />
      )}
      <Dialog
        open={Boolean(remove)}
        title={t('Удалить привычку?', 'Delete habit?')}
        onClose={busy ? undefined : () => setRemove(null)}
      >
        <p>
          {t(
            'Привычка и вся её история будут удалены. Это действие нельзя отменить.',
            'This habit and its check-in history will be deleted. This cannot be undone.',
          )}
        </p>
        <div className="tracking-dialog-actions">
          <Button variant="secondary" disabled={busy} onClick={() => setRemove(null)}>
            {t('Отмена', 'Cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              mutate(`/api/habits/${remove.id}`, 'DELETE', undefined, () => setRemove(null))
            }
          >
            {t('Удалить', 'Delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
