'use client'
import { useState } from 'react'
import { useApp } from '@/components/AppContext'
import Icon from '@/components/Icon'
import { useTasks } from './TasksContext'
import { addDays, todayInZone } from '@/lib/dates'
import { STAT_INFO } from '@/lib/quests'
import { celebrate, isTodayTask, taskXp } from '@/components/rewards'
export default function TaskRow({ task, onEdit }) {
  const { t, language, notify, settings } = useApp(),
    { saveTask, folders, tasks } = useTasks(),
    [busy, setBusy] = useState(false),
    [celebrating, setCelebrating] = useState(false)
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
  async function togglePlan() {
    setBusy(true)
    try {
      await saveTask({ id: task.id, plan_date: forTomorrow ? null : tomorrow })
    } catch {
      notify(t('Не удалось изменить задачу', 'Could not update task'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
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
            <span>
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
      {task.url && (
        <a
          className="task-plan task-open-link"
          href={task.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t('Открыть в LMS', 'Open in LMS')}: ${task.title}`}
          title={t('Открыть задание в LMS', 'Open the assignment in the LMS')}
        >
          <Icon name="external" size={12} />
          <span>{t('Открыть в LMS', 'Open in LMS')}</span>
        </a>
      )}
      {!task.completed && (
        <button
          type="button"
          className={`task-plan ${forTomorrow ? 'on' : ''}`}
          onClick={togglePlan}
          disabled={busy}
          aria-pressed={forTomorrow}
          aria-label={`${t('В план на завтра', 'Plan for tomorrow')}: ${task.title}`}
          title={t(
            'В план на завтра — утром придёт в сводке',
            'Plan for tomorrow — shows up in the morning summary',
          )}
        >
          <Icon name="sun" size={14} />
          <span>{t('Завтра', 'Tomorrow')}</span>
        </button>
      )}
      <span
        className={`priority priority-${task.priority}`}
        aria-label={t('Приоритет', 'Priority')}
      >
        {task.priority === 'high'
          ? t('Высокий', 'High')
          : task.priority === 'low'
            ? t('Низкий', 'Low')
            : t('Обычный', 'Medium')}
      </span>
      <button
        className="icon-button"
        aria-label={`${t('Изменить', 'Edit')}: ${task.title}`}
        onClick={() => onEdit(task)}
      >
        <Icon name="more" size={18} />
      </button>
    </div>
  )
}
