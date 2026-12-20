'use client'
import { useState } from 'react'
import { useApp } from '@/components/AppContext'
import { Button, Dialog, Input, Select } from '@/components/ui'
import { folderTree, folderOptions } from '@/lib/folder-shape.mjs'
import { useTasks } from './TasksContext'
import { addDays, todayInZone } from '@/lib/dates'
import { STATS, STAT_INFO } from '@/lib/quests'
export default function TaskEditor({ task, onClose }) {
  const { t, notify, settings } = useApp(),
    { folders, saveTask, deleteTask } = useTasks()
  const [draft, setDraft] = useState({
      ...task,
      title: task.title || '',
      due_date: task.due_date?.slice(0, 10) || '',
      due_time: task.due_time || '',
      priority: task.priority || 'medium',
      folder_id: task.folder_id || '',
      plan_date: task.plan_date?.slice(0, 10) || null,
      stat: task.stat || '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false)
  const tomorrow = addDays(todayInZone(settings.timezone), 1)
  const change = (field, value) => setDraft((prev) => ({ ...prev, [field]: value }))
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await saveTask({
        ...(draft.id ? { id: draft.id } : {}),
        title: draft.title,
        due_date: draft.due_date || null,
        due_time: draft.due_date ? draft.due_time || null : null,
        priority: draft.priority,
        folder_id: draft.folder_id ? Number(draft.folder_id) : null,
        plan_date: draft.plan_date || null,
        stat: draft.stat || null,
      })
      notify(t('Задача сохранена', 'Task saved'))
      onClose()
    } catch {
      setError(
        t(
          'Не удалось сохранить задачу. Попробуйте ещё раз.',
          'Could not save task. Please try again.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    setBusy(true)
    try {
      await deleteTask(task.id)
      onClose()
      notify(t('Задача удалена', 'Task deleted'))
    } catch {
      setError(t('Не удалось удалить задачу', 'Could not delete task'))
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      title={task.id ? t('Изменить задачу', 'Edit task') : t('Новая задача', 'New task')}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={submit} className="stack">
        <label className="field">
          {t('Название', 'Title')}
          <Input
            autoFocus
            required
            maxLength={300}
            value={draft.title}
            onChange={(e) => change('title', e.target.value)}
            placeholder={t('Что нужно сделать?', 'What needs to get done?')}
          />
        </label>
        <div className="form-grid">
          <label className="field">
            {t('Дата', 'Date')}
            <Input
              type="date"
              value={draft.due_date}
              onChange={(e) => change('due_date', e.target.value)}
            />
          </label>
          <label className="field">
            {t('Время', 'Time')}
            <Input
              type="time"
              value={draft.due_time}
              disabled={!draft.due_date}
              onChange={(e) => change('due_time', e.target.value)}
            />
          </label>
        </div>
        <label className="field">
          {t('Приоритет', 'Priority')}
          <Select
            value={draft.priority}
            onChange={(priority) => change('priority', priority)}
            options={[
              { value: 'low', label: t('Низкий', 'Low') },
              { value: 'medium', label: t('Обычный', 'Medium') },
              { value: 'high', label: t('Высокий', 'High') },
            ]}
          />
        </label>
        <label className="field">
          {t('Что качает', 'What it trains')}
          <Select
            value={draft.stat}
            onChange={(stat) => change('stat', stat)}
            options={[
              { value: '', label: t('Дисциплина · по умолчанию', 'Discipline · default') },
              ...STATS.map((stat) => ({
                value: stat,
                label: `${STAT_INFO[stat].icon} ${t(STAT_INFO[stat].ru, STAT_INFO[stat].en)}`,
              })),
            ]}
          />
        </label>
        <label className="field">
          {t('Папка', 'Folder')}
          <Select
            value={draft.folder_id ?? ''}
            onChange={(folderId) => change('folder_id', String(folderId))}
            options={[
              { value: '', label: t('Без папки', 'No folder') },
              ...folderOptions(folderTree(folders)),
            ]}
          />
        </label>
        <label className="setting-row task-plan-field">
          <span>
            {t('В план на завтра', 'Plan for tomorrow')}
            <small>
              {t('Утром придёт в сводке как план на день', 'Shows up in the morning summary')}
            </small>
          </span>
          <input
            type="checkbox"
            checked={draft.plan_date === tomorrow}
            onChange={(e) => change('plan_date', e.target.checked ? tomorrow : null)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          {task.id && (
            <Button variant="danger" disabled={busy} onClick={() => setConfirm(true)}>
              {t('Удалить', 'Delete')}
            </Button>
          )}
          <Button disabled={busy} onClick={onClose}>
            {t('Отмена', 'Cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !draft.title.trim()}>
            {busy ? t('Сохранение…', 'Saving…') : t('Сохранить', 'Save')}
          </Button>
        </div>
        {confirm && (
          <div className="delete-confirm" role="alert">
            <p>
              {t('Удалить задачу без возможности восстановления?', 'Permanently delete this task?')}
            </p>
            <div className="row">
              <Button disabled={busy} onClick={() => setConfirm(false)}>
                {t('Оставить', 'Keep')}
              </Button>
              <Button variant="danger" disabled={busy} onClick={remove}>
                {t('Да, удалить', 'Yes, delete')}
              </Button>
            </div>
          </div>
        )}
      </form>
    </Dialog>
  )
}
