'use client'
import { useState } from 'react'
import { useApp } from '@/components/AppContext'
import Icon from '@/components/Icon'
import { useTasks } from './TasksContext'

/** The steps of a task under its row, to tick off one by one. */
export default function Subtasks({ task }) {
  const { t, notify } = useApp(),
    { saveTask } = useTasks(),
    [busy, setBusy] = useState(null)
  async function toggle(step) {
    setBusy(step.id)
    try {
      await saveTask({ id: task.id, subtask: { id: step.id, done: !step.done } })
    } catch {
      notify(t('Не удалось изменить задачу', 'Could not update task'), 'error')
    } finally {
      setBusy(null)
    }
  }
  return (
    <ul className="subtasks" aria-label={`${t('Подзадачи', 'Subtasks')}: ${task.title}`}>
      {task.subtasks.map((step) => (
        <li key={step.id}>
          <button
            type="button"
            className={`subtask ${step.done ? 'checked' : ''}`}
            aria-pressed={step.done}
            disabled={busy !== null}
            onClick={() => toggle(step)}
          >
            <span className="subtask-box" aria-hidden="true">
              {step.done && <Icon name="check" size={11} />}
            </span>
            <span>{step.title}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
