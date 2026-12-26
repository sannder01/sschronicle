'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { useHub } from '../shell/useHub'
import QuickAdd from '../tasks/QuickAdd'
import { Dialog } from '../ui'
import { OPEN_NEW } from '../search'
import { EMPTY_DOCUMENT } from '@/lib/notes/format.mjs'
import { api } from '@/lib/client'
import { headFor } from './store'

/** "+" anywhere: a task in one line, or a jump to a fresh page of something else. */
export default function QuickCreate({ onClose }) {
  const { t, notify } = useApp(),
    { refresh } = useHub(),
    router = useRouter(),
    [busy, setBusy] = useState(false)

  const go = (key, href) => {
    onClose()
    if (href === `${location.pathname}?new=1`) {
      window.dispatchEvent(new Event(OPEN_NEW))
      return
    }
    headFor(key)
    router.push(href)
  }
  const make = async (key, path, body, href) => {
    setBusy(true)
    try {
      const item = await api(path, { method: 'POST', body })
      go(key, href(item))
    } catch {
      setBusy(false)
      notify(t('Не удалось создать', 'Could not create it'), 'error')
    }
  }
  const others = [
    {
      key: 'notes',
      label: t('Заметка', 'Note'),
      run: () =>
        make(
          'notes',
          '/api/notes',
          { title: '', document: EMPTY_DOCUMENT, folder_id: null },
          (note) => `/app/notes?folder=all&note=${note.id}`,
        ),
    },
    {
      key: 'diary',
      label: t('Страница дневника', 'Diary page'),
      run: () => go('diary', '/app/diary'),
    },
    {
      key: 'habits',
      label: t('Привычка', 'Habit'),
      run: () => go('habits', '/app/habits?new=1'),
    },
    {
      key: 'challenges',
      label: t('Челлендж', 'Challenge'),
      run: () => go('challenges', '/app/challenges?new=1'),
    },
    {
      key: 'schedule',
      label: t('Дело в расписание', 'Schedule entry'),
      run: () => go('schedule', '/app/schedule?new=1'),
    },
    {
      key: 'lab',
      label: t('Эксперимент', 'Experiment'),
      run: () => make('lab', '/api/experiments', {}, (item) => `/app/lab/${item.id}/edit`),
    },
  ]
  return (
    <Dialog open title={t('Новое', 'New')} onClose={onClose} className="matter-create">
      <QuickAdd
        autoFocus
        onAdded={() => {
          notify(t('Задача добавлена', 'Task added'))
          refresh()
          onClose()
        }}
      />
      <p className="m-note">{t('Или что-то другое', 'Or something else')}</p>
      <div className="matter-create-others">
        {others.map((item) => (
          <button
            key={item.key}
            type="button"
            className="m-button"
            disabled={busy}
            onClick={item.run}
          >
            <Icon name={item.key} size={18} />
            {item.label}
          </button>
        ))}
      </div>
    </Dialog>
  )
}
