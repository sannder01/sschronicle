'use client'
import { useMemo, useState } from 'react'
import { useApp } from '@/components/AppContext'
import Icon from '@/components/Icon'
import { parseQuickAdd } from '@/lib/quick-add'
import { todayInZone } from '@/lib/dates'
import { useTasks } from './TasksContext'
import { describeQuickAdd } from './quick'

/**
 * One line makes a task: "лаба завтра 18:00 #Универ". What was understood shows as chips
 * under the field; pressing a chip leaves those words in the title instead.
 */
export default function QuickAdd({ folderId = null, onAdded, autoFocus = false }) {
  const { t, language, settings, notify } = useApp(),
    { folders, saveTask } = useTasks(),
    [text, setText] = useState(''),
    [skip, setSkip] = useState([]),
    [busy, setBusy] = useState(false)
  const today = todayInZone(settings.timezone)
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, folders, skip }),
    [text, today, folders, skip],
  )
  const chips = text.trim() ? describeQuickAdd(parsed, { t, language, today, folders }) : []

  async function submit(event) {
    event.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    const { found: _found, ...task } = parsed // eslint-disable-line no-unused-vars
    try {
      const saved = await saveTask({ ...(folderId ? { folder_id: folderId } : {}), ...task })
      setText('')
      setSkip([])
      onAdded?.(saved)
    } catch {
      notify(t('Не удалось добавить задачу', 'Could not add the task'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="quick-add" onSubmit={submit}>
      <div className="quick-add-field">
        <Icon name="plus" size={18} />
        <input
          value={text}
          data-autofocus={autoFocus || undefined}
          maxLength={400}
          onChange={(event) => {
            setText(event.target.value)
            if (!event.target.value) setSkip([])
          }}
          placeholder={t('Лаба завтра 18:00 #Универ', 'Lab report tomorrow 18:00 #Uni')}
          aria-label={t('Быстрая задача', 'Quick task')}
          autoComplete="off"
          enterKeyHint="done"
        />
        {text.trim() && (
          <button type="submit" className="quick-add-submit" disabled={busy}>
            {t('Добавить', 'Add')}
          </button>
        )}
      </div>
      {chips.length > 0 && (
        <div className="quick-add-chips" aria-live="polite">
          {chips.map((chip) => (
            <button
              key={chip.kind}
              type="button"
              className="quick-chip"
              title={t('Оставить эти слова в названии', 'Keep these words in the title')}
              onClick={() => setSkip((list) => [...list, chip.kind])}
            >
              <Icon name={chip.icon} size={13} />
              {chip.text}
              <Icon name="close" size={11} />
            </button>
          ))}
        </div>
      )}
    </form>
  )
}
