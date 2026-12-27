'use client'
// A task held before the eyes: everything about it can be changed here. Used by every place that shows tasks.
import { useRef, useState } from 'react'
import { addDays } from '@/lib/dates'
import { folderOptions, folderTree } from '@/lib/folder-shape.mjs'
import { STAT_INFO, STATS } from '@/lib/quests'
import { REPEATS } from '@/lib/repeat'
import { useTasks } from '../data/tasks'
import { PRIORITY, repeatName } from '../data/words'
import { Area, Button, Choice, Field, Line, Pick, Sheet, Tick } from './things'
import { useWorld } from './World'

const STAT_ICONS = { intellect: 'mind', outlook: 'world', spirit: 'spirit', body: 'body', discipline: 'discipline', creativity: 'creativity' }
export const statIcon = (stat) => STAT_ICONS[stat] ?? 'discipline'

/** task: a task to change, or the beginning of a new one ({ due_date, folder_id, title }). */
export function TaskSheet({ task = {}, onClose, onSaved }) {
  const { t, today, say, ask } = useWorld()
  const { folders, save, remove } = useTasks()
  const tomorrow = addDays(today, 1)
  const isNew = !task.id
  const [form, setForm] = useState(() => ({
    title: task.title ?? '',
    due_date: task.due_date ?? '',
    due_time: task.due_time ?? '',
    repeat: task.repeat ?? null,
    priority: task.priority ?? 'medium',
    stat: task.stat ?? null,
    folder_id: task.folder_id ?? null,
    plan: task.plan_date ?? null,
    subtasks: (task.subtasks ?? []).map((s) => ({ ...s, key: `s${s.id}` })),
  }))
  const [step, setStep] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const steps = useRef(null)
  const count = useRef(0)
  const set = (change) => setForm((old) => ({ ...old, ...change }))
  const put = (key) => (e) => set({ [key]: e.target.value })

  const addStep = () => {
    if (!step.trim() || form.subtasks.length >= 50) return
    set({ subtasks: [...form.subtasks, { key: `n${++count.current}`, title: step.trim(), done: false }] })
    setStep('')
  }
  async function submit(close) {
    if (!form.title.trim()) return setError(t('Напишите, что нужно сделать.', 'Write what needs to get done.'))
    setBusy(true)
    setError('')
    const all = step.trim() ? [...form.subtasks, { title: step.trim(), done: false }] : form.subtasks
    try {
      const saved = await save({
        id: task.id,
        title: form.title.trim(),
        due_date: form.due_date || null,
        due_time: form.due_date ? form.due_time || null : null,
        repeat: form.due_date ? form.repeat : null,
        plan_date: form.plan,
        priority: form.priority,
        stat: form.stat,
        folder_id: form.folder_id,
        subtasks: all.filter((s) => s.title.trim()).map(({ id, title, done }) => ({ ...(id && { id }), title: title.trim(), done })),
      })
      say(isNew ? t('Задача добавлена', 'Task added') : t('Задача сохранена', 'Task saved'))
      onSaved?.(saved)
      setBusy(false)
      close.current?.(true)
    } catch {
      setBusy(false)
      setError(t('Не удалось сохранить задачу. Попробуйте ещё раз.', 'Could not save task. Please try again.'))
    }
  }
  async function drop(close) {
    const yes = await ask({ title: t('Удалить задачу?', 'Delete the task?'), text: t('Её нельзя будет вернуть.', 'It cannot be brought back.'), yes: t('Да, удалить', 'Yes, delete'), no: t('Оставить', 'Keep'), danger: true })
    if (!yes) return
    setBusy(true)
    try {
      await remove(task)
      say(t('Задача удалена', 'Task deleted'))
      setBusy(false)
      close.current?.(true)
    } catch {
      setBusy(false)
      setError(t('Не удалось удалить задачу', 'Could not delete task'))
    }
  }
  const leave = useRef(null)

  return (
    <Sheet
      title={isNew ? t('Новая задача', 'New task') : t('Задача', 'Task')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      busy={busy}
      onClose={onClose}
      onSubmit={() => submit(leave)}
      foot={(close) => {
        leave.current = close
        return (
          <>
            {!isNew && (
              <Button icon="trash" tone="quiet" onClick={() => drop(leave)} disabled={busy}>
                {t('Удалить', 'Delete')}
              </Button>
            )}
            {error && (
              <p className="sheet-error" role="alert">
                {error}
              </p>
            )}
            <Button tone="wax" type="submit" busy={busy}>
              {busy ? t('Сохранение…', 'Saving…') : isNew ? t('Добавить', 'Add') : t('Сохранить', 'Save')}
            </Button>
          </>
        )
      }}
    >
      <div className="sheet-form">
        <Area
          className="task-title"
          value={form.title}
          onChange={(e) => set({ title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            e.currentTarget.form.requestSubmit()
          }}
          rows={1}
          maxLength={300}
          placeholder={t('Что нужно сделать?', 'What needs to get done?')}
          aria-label={t('Название', 'Title')}
          enterKeyHint="done"
          data-first
        />
        <div className="row">
          <Field label={t('Срок', 'Due')}>
            <Line type="date" value={form.due_date} min="1900-01-01" max="2200-12-31" onChange={put('due_date')} />
          </Field>
          <Field label={t('Время', 'Time')}>
            <Line type="time" value={form.due_time} disabled={!form.due_date} onChange={put('due_time')} />
          </Field>
          <Field label={t('Повтор', 'Repeat')}>
            <Pick
              label={t('Повтор', 'Repeat')}
              value={form.repeat}
              onChange={(repeat) => set({ repeat, ...(repeat && !form.due_date ? { due_date: today } : null) })}
              options={[{ value: null, label: t('Не повторять', 'Does not repeat') }, ...REPEATS.map((r) => ({ value: r, label: repeatName(r, t) }))]}
            />
          </Field>
        </div>
        <Field label={t('Насколько важно', 'How important')} group>
          <Choice
            label={t('Приоритет', 'Priority')}
            value={form.priority}
            onChange={(priority) => set({ priority })}
            options={['low', 'medium', 'high'].map((p) => ({ value: p, label: t(...PRIORITY[p]), color: { low: '#7d9464', medium: '#b98a3b', high: '#a3281f' }[p] }))}
          />
        </Field>
        <Field label={t('Шаги', 'Steps')} group>
          <ul className="task-steps" ref={steps}>
            {form.subtasks.map((s, i) => (
              <li key={s.key}>
                <Tick checked={s.done} label={s.title} onChange={(done) => set({ subtasks: form.subtasks.map((x) => (x === s ? { ...x, done } : x)) })} />
                <Line
                  value={s.title}
                  maxLength={200}
                  aria-label={`${t('Шаг', 'Step')} ${i + 1}`}
                  onChange={(e) => set({ subtasks: form.subtasks.map((x) => (x === s ? { ...x, title: e.target.value } : x)) })}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), steps.current.querySelector('.task-step-new').focus())}
                />
                <Button tone="quiet" icon="close" label={`${t('Убрать шаг', 'Remove step')}: ${s.title}`} onClick={() => set({ subtasks: form.subtasks.filter((x) => x !== s) })} />
              </li>
            ))}
            {form.subtasks.length < 50 && (
              <li>
                <Line
                  className="task-step-new"
                  value={step}
                  maxLength={200}
                  placeholder={t('Добавить шаг', 'Add a step')}
                  aria-label={t('Новый шаг', 'New step')}
                  onChange={(e) => setStep(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), addStep())}
                />
                <Button tone="quiet" icon="plus" label={t('Добавить шаг', 'Add a step')} onClick={addStep} disabled={!step.trim()} />
              </li>
            )}
          </ul>
        </Field>
        <div className="row">
          <Field label={t('Папка', 'Folder')}>
            <Pick label={t('Папка', 'Folder')} value={form.folder_id} onChange={(id) => set({ folder_id: id })} options={[{ value: null, label: t('Без папки', 'No folder') }, ...folderOptions(folderTree(folders)).map((o) => ({ ...o, value: Number(o.value) }))]} />
          </Field>
          <Field label={t('Что качает', 'What it trains')}>
            <Pick
              label={t('Что качает', 'What it trains')}
              value={form.stat}
              onChange={(stat) => set({ stat })}
              options={[{ value: null, label: t('Дисциплина · по умолчанию', 'Discipline · default') }, ...STATS.map((s) => ({ value: s, label: t(STAT_INFO[s].ru, STAT_INFO[s].en) }))]}
            />
          </Field>
        </div>
        <Tick checked={form.plan === tomorrow || (!!form.plan && form.plan <= today)} onChange={(on) => set({ plan: on ? tomorrow : null })}>
          {form.plan && form.plan <= today ? t('В плане на сегодня', 'In the plan for today') : t('В план на завтра', 'Plan for tomorrow')}
          <small>{t('Утром придёт в сводке как план на день', 'Shows up in the morning summary')}</small>
        </Tick>
      </div>
    </Sheet>
  )
}

/** What can be done with a task, for a <Slip>. open: shows the sheet, focus: useTimer().start */
export function taskDeeds(task, { t, today, tasks, say, open, focus, leave }) {
  const tomorrow = addDays(today, 1)
  const week = addDays(today, 7)
  const movable = !task.completed && task.source !== 'lms' && task.quest_slot == null
  const change = (body) => () => tasks.save({ id: task.id, ...body }).catch(() => say({ text: t('Не удалось изменить задачу', 'Could not change the task'), tone: 'bad' }))
  return [
    { label: t('Изменить', 'Edit'), icon: 'quill', onPress: open },
    !task.completed && { label: t('Фокус 25 минут', 'Focus for 25 minutes'), icon: 'candle', onPress: () => (focus(25, task), leave?.()) },
    !task.completed && (task.plan_date === tomorrow ? { label: t('Убрать из плана на завтра', 'Remove from the plan for tomorrow'), icon: 'scroll', onPress: change({ plan_date: null }) } : { label: t('В план на завтра', 'Plan for tomorrow'), icon: 'scroll', onPress: change({ plan_date: tomorrow }) }),
    movable && task.due_date !== today && { label: t('Срок сегодня', 'Due today'), icon: 'sun', onPress: change({ due_date: today }) },
    movable && task.due_date !== tomorrow && { label: t('Срок завтра', 'Due tomorrow'), icon: 'moon', onPress: change({ due_date: tomorrow }) },
    movable && task.due_date !== week && { label: t('Срок через неделю', 'Due in a week'), icon: 'calendar', onPress: change({ due_date: week }) },
    task.url && { label: t('Открыть в LMS', 'Open in LMS'), icon: 'external', href: task.url, target: '_blank' },
  ]
}
