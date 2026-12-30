'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useApp } from '../AppContext'
import { api } from '@/lib/client'
import { ROOM_SITE, SITES } from '../sites'
import { useTasks } from '../tasks/TasksContext'
import { describeQuickAdd } from '../tasks/quick'
import { parseQuickAdd } from '@/lib/quick-add'
import { todayInZone } from '@/lib/dates'
import { OPEN_TASK } from '../search'
import Icon from '../Icon'
import AppIcon from './AppIcon'
import { useHub } from './useHub'
import './command-palette.css'

// tasks and note titles are fetched when search opens and kept for a minute
let cache = null
async function loadIndex() {
  if (cache && Date.now() - cache.at < 60000) return cache
  const [tasks, notes] = await Promise.all([
    api('/api/tasks').catch(() => []),
    api('/api/notes?fields=title').catch(() => []),
  ])
  cache = {
    tasks: Array.isArray(tasks) ? tasks : [],
    notes: Array.isArray(notes) ? notes : [],
    at: Date.now(),
  }
  return cache
}

const fold = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim()
// earlier matches first: the start of the text, then the start of a word, then anywhere
function score(text, needle) {
  const hay = fold(text),
    at = hay.indexOf(needle)
  if (at < 0) return -1
  if (at === 0) return 3
  return /[\s\-«"(]/.test(hay[at - 1]) ? 2 : 1
}

/**
 * Quick search: type a space, a task or a note and jump there; "+ text" makes a task.
 * Arrows move, Enter opens, Esc closes. The same in every style, dressed up in vivid.
 */
export default function CommandPalette({ onClose }) {
  const { profile, t, language, settings, notify } = useApp(),
    { folders, saveTask } = useTasks(),
    router = useRouter(),
    pathname = usePathname(),
    { refresh } = useHub(),
    [text, setText] = useState(''),
    [index, setIndex] = useState(null),
    [active, setActive] = useState(0),
    [busy, setBusy] = useState(false),
    input = useRef(null),
    list = useRef(null)

  useEffect(() => {
    const before = document.activeElement
    input.current?.focus()
    let alive = true
    loadIndex().then((data) => alive && setIndex(data))
    return () => {
      alive = false
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  const go = (href) => {
    onClose()
    router.push(href)
  }

  // "+ лаба завтра 18:00 #Универ": the date, time and folder are read from the text
  const makeTask = (raw) => {
    const today = todayInZone(settings.timezone),
      parsed = parseQuickAdd(raw, { today, folders })
    return {
      id: 'create',
      group: t('Действие', 'Action'),
      kind: 'create',
      site: 'tasks',
      title: t(`Создать задачу «${parsed.title}»`, `Create task “${parsed.title}”`),
      hint: describeQuickAdd(parsed, { t, language, today, folders })
        .map((part) => part.text)
        .join(' · '),
      run: () => createTask(parsed),
    }
  }

  async function createTask({ found: _found, ...task }) {
    if (!task.title || busy) return
    setBusy(true)
    try {
      await saveTask(task)
      cache = null
      refresh()
      notify(t('Задача добавлена', 'Task added'))
      onClose()
    } catch {
      notify(t('Не удалось добавить задачу', 'Could not add the task'), 'error')
      setBusy(false)
    }
  }

  const items = useMemo(() => {
    const raw = text.trim(),
      making = raw.startsWith('+'),
      needle = fold(making ? raw.slice(1) : raw),
      out = []
    if (making) {
      const title = raw.slice(1).trim()
      if (title) out.push(makeTask(title))
      return out
    }
    const sites = profile?.room ? [...SITES, ROOM_SITE] : SITES
    const spaces = sites
      .map((site) => {
        const best = Math.max(
          score(t(...site.name), needle),
          score(site.name[0], needle),
          score(site.name[1], needle),
          needle ? score(t(...site.tagline), needle) - 1 : 0,
        )
        return { site, best }
      })
      .filter(({ best }) => !needle || best > 0)
      .sort((a, b) => b.best - a.best)
      .slice(0, needle ? 5 : sites.length)
    for (const { site } of spaces)
      out.push({
        id: `space-${site.key}`,
        group: t('Разделы', 'Spaces'),
        kind: 'space',
        site: site.key,
        icon: site,
        title: t(...site.name),
        hint: t(...site.tagline),
        run: () => go(site.href),
      })
    if (needle && index) {
      const tasks = index.tasks
        .filter((task) => !task.completed)
        .map((task) => ({ task, best: score(task.title, needle) }))
        .filter(({ best }) => best > 0)
        .sort((a, b) => b.best - a.best)
        .slice(0, 5)
      for (const { task } of tasks)
        out.push({
          id: `task-${task.id}`,
          group: t('Задачи', 'Tasks'),
          kind: 'task',
          site: 'tasks',
          title: task.title,
          hint: task.due_date ? String(task.due_date).slice(0, 10) : '',
          run: () => {
            if (pathname === '/app/tasks') {
              onClose()
              window.dispatchEvent(new CustomEvent(OPEN_TASK, { detail: task.id }))
            } else go(`/app/tasks?task=${task.id}`)
          },
        })
      const notes = index.notes
        .map((note) => ({ note, best: score(note.title || '', needle) }))
        .filter(({ best }) => best > 0)
        .sort((a, b) => b.best - a.best)
        .slice(0, 5)
      for (const { note } of notes)
        out.push({
          id: `note-${note.id}`,
          group: t('Заметки', 'Notes'),
          kind: 'note',
          site: 'notes',
          title: note.title || t('Без названия', 'Untitled'),
          run: () => go(`/app/notes?note=${note.id}`),
        })
    }
    if (raw) out.push(makeTask(raw))
    return out
    // makeTask and go only read the latest props when run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, index, t, pathname, folders, profile?.room])

  const current = Math.min(active, Math.max(0, items.length - 1))
  useEffect(() => setActive(0), [text])
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + items.length) % Math.max(1, items.length))
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      items[current]?.run()
    }
  }

  const label = t('Поиск', 'Search')
  let lastGroup = null
  return (
    <div
      className="cmdk-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="cmdk" role="dialog" aria-modal="true" aria-label={label}>
        <div className="cmdk-field">
          <Icon name="search" size={20} />
          <input
            ref={input}
            role="combobox"
            aria-label={label}
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-autocomplete="list"
            aria-activedescendant={items[current] ? `cmdk-${items[current].id}` : undefined}
            placeholder={t('Раздел, задача или заметка', 'A space, task or note')}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKey}
            disabled={busy}
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="cmdk-list" id="cmdk-list" role="listbox" aria-label={label} ref={list}>
          {items.map((item, i) => {
            const heading = item.group !== lastGroup ? item.group : null
            lastGroup = item.group
            return [
              heading && (
                <li key={`group-${heading}`} className="cmdk-group" role="presentation">
                  {heading}
                </li>
              ),
              <li
                key={item.id}
                id={`cmdk-${item.id}`}
                role="option"
                aria-selected={i === current}
                className={`cmdk-item cmdk-item--${item.kind}`}
                data-site={item.site}
                onMouseMove={() => i !== current && setActive(i)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => item.run()}
              >
                {item.icon ? (
                  <AppIcon site={item.icon} size={26} />
                ) : (
                  <span className="cmdk-glyph" aria-hidden="true">
                    <Icon
                      name={
                        item.kind === 'create' ? 'plus' : item.kind === 'note' ? 'notes' : 'tasks'
                      }
                      size={15}
                    />
                  </span>
                )}
                <span className="cmdk-title">{item.title}</span>
                {item.hint && <span className="cmdk-hint">{item.hint}</span>}
              </li>,
            ]
          })}
          {!items.length && (
            <li className="cmdk-empty" role="presentation">
              {t('Ничего не нашлось', 'Nothing found')}
            </li>
          )}
        </ul>
        <p className="cmdk-help" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t('выбрать', 'move')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('открыть', 'open')}
          </span>
          <span>
            <kbd>+</kbd> {t('новая задача', 'new task')}
          </span>
        </p>
      </div>
    </div>
  )
}
