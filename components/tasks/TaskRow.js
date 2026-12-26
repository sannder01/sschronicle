'use client'
import { useState } from 'react'
import { useApp } from '@/components/AppContext'
import Icon from '@/components/Icon'
import { Menu } from '@/components/ui'
import { useFocus } from '@/components/focus/FocusTimer'
import Subtasks from './Subtasks'
import { useTasks } from './TasksContext'
import { highlight } from '@/components/matter/store'
import { addDays, todayInZone } from '@/lib/dates'
import { STAT_INFO } from '@/lib/quests'
import { REPEAT_INFO } from '@/lib/repeat'
import { isOverdueTask } from '@/lib/today'
import { celebrate, isTodayTask, taskXp } from '@/components/rewards'
export default function TaskRow({ task, onEdit }) {
  const { t, language, notify, settings } = useApp(),
    { saveTask, folders, tasks } = useTasks(),
    [busy, setBusy] = useState(false),
    [celebrating, setCelebrating] = useState(false),
    [open, setOpen] = useState(false),
    focus = useFocus()
  async function complete(event) {
    const button = event?.currentTarget,
      finishing = !task.completed
    const animate =
      !task.completed && settings.animations && document.documentElement.dataset.motion !== 'off'
    setBusy(true)
    if (animate) setCelebrating(true)
    try {
      const revealAfter = animate ? new Promise((resolve) => setTimeout(resolve, 560)) : null
      await saveTask({ id: task.id, completed: !task.completed }, revealAfter)
      if (finishing) {
        const day = todayInZone(settings.timezone)
        celebrate(button, {
          xp: taskXp(task),
          allDone:
            isTodayTask(task, day) &&
            !tasks.some((other) => other.id !== task.id && isTodayTask(other, day)),
        })
      }
    } catch {
      notify(t('Не удалось изменить задачу', 'Could not update task'), 'error')
    } finally {
      setCelebrating(false)
      setBusy(false)
    }
  }
  const folder = folders.find((f) => f.id === task.folder_id)
  const today = todayInZone(settings.timezone),
    tomorrow = addDays(today, 1),
    plan = task.plan_date?.slice(0, 10) || null,
    forTomorrow = plan === tomorrow,
    forToday = !task.completed && plan && plan <= today
  const steps = task.subtasks || [],
    stepsDone = steps.filter((step) => step.done).length,
    // the due date of an imported LMS assignment comes from the LMS
    movable = !task.completed && task.source !== 'lms' && task.quest_slot == null
  async function change(changes) {
    setBusy(true)
    try {
      await saveTask({ id: task.id, ...changes })
    } catch {
      notify(t('Не удалось изменить задачу', 'Could not update task'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      className="task-item"
      onPointerEnter={() => highlight(task.id)}
      onPointerLeave={() => highlight(0)}
    >
      <div
        className={`task-row ${task.completed ? 'is-completed' : ''} ${celebrating ? 'is-celebrating' : ''}`}
      >
        <button
          className={`task-check ${task.completed || celebrating ? 'checked' : ''} ${celebrating ? 'celebrating' : ''}`}
          onClick={complete}
          disabled={busy}
          aria-label={`${task.completed ? t('Отменить выполнение', 'Mark incomplete') : t('Выполнить', 'Complete')}: ${task.title}`}
          aria-pressed={task.completed || celebrating}
        >
          {(task.completed || celebrating) && (
            <span className="task-checkmark">
              <Icon name="check" size={15} />
            </span>
          )}
          {celebrating && <span className="task-sparkles" aria-hidden="true" />}
        </button>
        <button className="task-content" onClick={() => onEdit(task)}>
          <span className="task-title">{task.title}</span>
          <span className="task-meta">
            {task.due_date && (
              <span className={isOverdueTask(task, today) ? 'is-late' : ''}>
                <Icon name="calendar" size={12} />
                {new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                }).format(new Date(task.due_date.slice(0, 10) + 'T12:00:00Z'))}
                {task.due_time && ` · ${task.due_time.slice(0, 5)}`}
              </span>
            )}
            {forToday && (
              <span className="task-plan-badge">{t('План на сегодня', 'Plan for today')}</span>
            )}
            {task.repeat && REPEAT_INFO[task.repeat] && (
              <span className="task-repeat">
                <Icon name="repeat" size={12} />
                {t(REPEAT_INFO[task.repeat].ru, REPEAT_INFO[task.repeat].en)}
              </span>
            )}
            {task.source === 'lms' && <span className="task-lms-badge">LMS</span>}
            {task.quest_slot != null && (
              <span className="task-quest-badge">{t('Задание дня', 'Daily quest')}</span>
            )}
            {task.stat && STAT_INFO[task.stat] && (
              <span className="task-stat">
                <span aria-hidden="true">{STAT_INFO[task.stat].icon}</span>
                {t(STAT_INFO[task.stat].ru, STAT_INFO[task.stat].en)}
              </span>
            )}
            {folder && (
              <span>
                <i className="folder-dot" style={{ background: folder.color }} />
                {folder.name}
              </span>
            )}
          </span>
        </button>
        {steps.length > 0 && (
          <button
            type="button"
            className={`task-steps ${stepsDone === steps.length ? 'is-done' : ''}`}
            aria-expanded={open}
            aria-label={`${t('Подзадачи', 'Subtasks')}: ${stepsDone}/${steps.length}`}
            onClick={() => setOpen((value) => !value)}
          >
            {stepsDone}/{steps.length}
            <Icon name="chevron" size={12} />
          </button>
        )}
        {task.priority !== 'medium' && (
          <span
            className={`priority priority-${task.priority}`}
            aria-label={t('Приоритет', 'Priority')}
          >
            {task.priority === 'high' ? t('Высокий', 'High') : t('Низкий', 'Low')}
          </span>
        )}
        <Menu
          label={`${t('Действия', 'Actions')}: ${task.title}`}
          disabled={busy}
          items={[
            { label: t('Изменить', 'Edit'), icon: 'edit', onClick: () => onEdit(task) },
            !task.completed && {
              label: t('Фокус 25 минут', 'Focus for 25 minutes'),
              icon: 'clock',
              onClick: () => focus.start({ task: { id: task.id, title: task.title } }),
            },
            !task.completed && {
              label: forTomorrow
                ? t('Убрать из плана на завтра', 'Remove from the plan for tomorrow')
                : t('В план на завтра', 'Plan for tomorrow'),
              icon: 'sun',
              onClick: () => change({ plan_date: forTomorrow ? null : tomorrow }),
            },
            movable &&
              task.due_date?.slice(0, 10) !== today && {
                label: t('Срок: сегодня', 'Due today'),
                icon: 'calendar',
                onClick: () => change({ due_date: today }),
              },
            movable &&
              task.due_date?.slice(0, 10) !== tomorrow && {
                label: t('Срок: завтра', 'Due tomorrow'),
                icon: 'calendar',
                onClick: () => change({ due_date: tomorrow }),
              },
            movable && {
              label: t('Срок: через неделю', 'Due in a week'),
              icon: 'calendar',
              onClick: () => change({ due_date: addDays(today, 7) }),
            },
            task.url && {
              label: t('Открыть в LMS', 'Open in LMS'),
              icon: 'external',
              href: task.url,
            },
          ]}
        />
      </div>
      {open && steps.length > 0 && <Subtasks task={task} />}
    </div>
  )
}
