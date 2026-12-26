'use client'
// The nearest things to do hang on the wall as scrolls, one under another. A seal closes a scroll, a press opens it.
import { useEffect, useRef, useState } from 'react'
import { count, dayLabel, isOverdueTask, isTodayTask, nearest, repeatName } from '../../data/words'
import { hash } from '../../engine/math'
import { useTimer } from '../../ui/focus'
import { callSpell } from '../../ui/Hud'
import { useRouter } from '../../ui/router'
import { Spot } from '../../ui/scene'
import { sound } from '../../ui/sound'
import { TaskSheet, taskDeeds } from '../../ui/TaskSheet'
import { Icon, Prop, Slip } from '../../ui/things'
import { useWorld } from '../../ui/World'

const SEALS = ['seal-star', 'seal-moon', 'seal-sun', 'seal-leaf']
const SEALED = 620 // the seal is seen
const ROLLED = 560 // the scroll rolls up

export function Scrolls({ tasks, tall }) {
  const { t, today } = useWorld()
  const router = useRouter()
  const [open, setOpen] = useState(null)
  const [leaving, setLeaving] = useState([])
  const timers = useRef([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const max = tall ? 3 : 4

  const all = nearest(tasks.list, today)
  const now = all.filter((x) => isTodayTask(x, today))
  const late = now.filter((x) => isOverdueTask(x, today)).length
  const shown = all.filter((x) => !leaving.some((l) => l.task.id === x.id)).slice(0, max)
  for (const l of leaving) shown.splice(Math.min(l.at, shown.length), 0, l.task)

  const finish = (task, i) => (e) => {
    if (leaving.some((l) => l.task.id === task.id)) return
    sound.play('seal')
    const one = { task, at: i, step: 'sealed' }
    setLeaving((old) => [...old, one])
    tasks.done(task, true, e.currentTarget)
    timers.current.push(
      setTimeout(() => {
        sound.play('paper')
        setLeaving((old) => old.map((l) => (l.task.id === task.id ? { ...l, step: 'rolled' } : l)))
      }, SEALED),
      setTimeout(() => setLeaving((old) => old.filter((l) => l.task.id !== task.id)), SEALED + ROLLED),
    )
  }

  return (
    <Spot rect={[226, 64, 806, 806]} near={1.85} className="scrolls" as="section" aria-label={t('Ближайшие дела', 'Nearest tasks')}>
      <header>
        <Prop name="rail" />
        <h2>{now.length || !tasks.ready ? t('Сегодня', 'Today') : t('Что можно сделать', 'What can be done')}</h2>
        <button type="button" onClick={callSpell} aria-label={t('Новое дело', 'New task')} title={t('Новое дело', 'New task')}>
          <Icon name="plus" />
        </button>
      </header>
      <ul>
        {shown.map((task, i) => (
          <Scroll key={task.id} task={task} step={leaving.find((l) => l.task.id === task.id)?.step} onOpen={() => setOpen(task)} onDone={finish(task, i)} tasks={tasks} />
        ))}
        {tasks.ready && !shown.length && (
          <li className="strip" data-empty>
            <button type="button" className="strip-body" onClick={callSpell}>
              <b>{t('Открытых дел нет', 'No open tasks')}</b>
              <span>{t('Нажмите, чтобы вписать новое', 'Press to write a new one')}</span>
            </button>
          </li>
        )}
        {tasks.error && !tasks.list.length && (
          <li className="strip" data-empty>
            <button type="button" className="strip-body" onClick={tasks.retry} role="alert">
              <b>{t('Свитки не долетели', 'The scrolls did not arrive')}</b>
              <span>{t('Проверьте связь и нажмите, чтобы повторить', 'Check your connection and press to retry')}</span>
            </button>
          </li>
        )}
      </ul>
      {tasks.ready && (
        <a className="scrolls-all" href={router.href('/app/tasks')}>
          {all.length > max || now.length > max ? t(`Все ${count(all.length, t, ['дело', 'дела', 'дел'], ['task', 'tasks'])}`, `All ${count(all.length, t, ['', '', ''], ['task', 'tasks'])}`) : t('В зал гильдии', 'To the guild hall')}
          {late > 0 && <em>{t(`просрочено ${late}`, `${late} overdue`)}</em>}
        </a>
      )}
      {open && <TaskSheet task={open} onClose={() => setOpen(null)} />}
    </Spot>
  )
}

function Scroll({ task, step, onOpen, onDone, tasks }) {
  const { t, today, lang, say } = useWorld()
  const timer = useTimer()
  const late = isOverdueTask(task, today)
  const steps = task.subtasks?.length ?? 0
  const folder = tasks.folders.find((f) => Number(f.id) === Number(task.folder_id))
  const seed = hash(task.id)
  return (
    <li className="strip" data-step={step} data-urgent={task.priority === 'high' || undefined} style={{ '--tilt': `${((seed % 100) / 100 - 0.5) * 1.5}deg`, '--phase': `${-(seed % 60) / 10}s` }}>
      <button type="button" className="strip-body" onClick={onOpen} disabled={!!step}>
        <b>{task.title}</b>
        <span>
          {task.due_date && (
            <em data-late={late || undefined}>
              {dayLabel(task.due_date, today, t, lang)}
              {task.due_time && `, ${task.due_time}`}
            </em>
          )}
          {task.plan_date && task.plan_date <= today && !task.due_date && <em>{t('В плане на сегодня', 'Planned for today')}</em>}
          {task.priority === 'high' && <Icon name="flame" className="strip-hot" aria-label={t('Срочно', 'Urgent')} />}
          {task.repeat && <Icon name="recycle" aria-label={repeatName(task.repeat, t)} />}
          {steps > 0 && (
            <em>
              {task.subtasks.filter((s) => s.done).length}/{steps}
            </em>
          )}
          {folder && <em className="strip-folder">{folder.name}</em>}
        </span>
      </button>
      <Slip label={`${t('Действия', 'Actions')}: ${task.title}`} items={taskDeeds(task, { t, today, tasks, say, open: onOpen, focus: timer.start })} />
      <button type="button" className="strip-seal" onClick={onDone} disabled={!!step} aria-label={`${t('Готово', 'Done')}: ${task.title}`} title={t('Готово: поставить печать', 'Done: press the seal')}>
        <Prop name={SEALS[seed % 4]} />
      </button>
    </li>
  )
}
