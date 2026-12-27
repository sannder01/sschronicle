'use client'
// The spell: one glowing line that makes anything and finds anything.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useData, useStore } from '../data/store'
import { PLACES } from '../data/places'
import { useTasks } from '../data/tasks'
import { byDue, dayLabel, fold, isTodayTask, match } from '../data/words'
import { PLACE_ICONS } from './Hud'
import { Circle } from './Magic'
import { Understood, useQuick } from './QuickLine'
import { useRouter } from './router'
import { sound } from './sound'
import { Icon, useHaze } from './things'
import { useWorld } from './World'

const EMPTY_NOTE = { type: 'doc', content: [{ type: 'paragraph' }] }

export function Spell({ onClose }) {
  const { t, lang, today, api, say } = useWorld()
  const router = useRouter()
  const store = useStore()
  const tasks = useTasks()
  const { data: notes } = useData('/api/notes?fields=title', { stale: 60000 })
  const { data: habits } = useData('/api/habits')
  const { data: challenges } = useData('/api/challenges')
  const { data: maps } = useData('/api/learning/maps', { stale: 60000 })
  const { data: experiments } = useData('/api/experiments', { stale: 60000 })
  const { data: pages } = useData('/api/diary', { stale: 60000 })
  const { data: week } = useData('/api/timetable', { stale: 60000 })
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState(0)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const dialog = useRef(null)
  const list = useRef(null)
  useHaze(!leaving, { blur: 9, dim: 0.34 })

  useEffect(() => {
    const d = dialog.current
    const back = document.activeElement
    if (!d.open) d.showModal()
    sound.play('whoosh')
    return () => back?.isConnected && back.focus({ preventScroll: true })
  }, [])
  const close = () => {
    setLeaving(true)
    setTimeout(onClose, document.documentElement.dataset.motion === 'off' ? 0 : 170)
  }

  const only = text.trimStart().startsWith('+')
  const line = only ? text.trimStart().slice(1) : text
  const quick = useQuick(line, tasks.folders)
  const query = fold(line.trim())

  const go = (address) => () => {
    close()
    router.go(address)
  }
  const make = (send) => async () => {
    setBusy(true)
    try {
      await send()
    } catch {
      setBusy(false)
      say({ text: t('Не удалось создать', 'Could not create'), tone: 'bad' })
    }
  }
  const addTask = async () => {
    setBusy(true)
    try {
      await tasks.save(quick.body)
      sound.play('chime')
      say(t('Задача добавлена', 'Task added'))
      close()
    } catch {
      setBusy(false)
      say({ text: t('Не удалось добавить задачу', 'Could not add the task'), tone: 'bad' })
    }
  }

  const found = useMemo(() => {
    if (only || !query) return []
    const best = (all, read, max, draw) =>
      (Array.isArray(all) ? all : [])
        .map((one) => [one, Math.max(...[read(one)].flat().map((x, i) => match(x, query) - (i ? 0.5 : 0)))])
        .filter(([, score]) => score > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, max)
        .map(([one]) => draw(one))
    const unnamed = t('Без названия', 'Untitled')
    return [
      ...best(PLACES, (p) => [...p.name, ...p.place, ...p.motto], 4, (p) => ({ kind: t('место', 'place'), icon: PLACE_ICONS[p.key], text: t(...p.name), more: t(...p.place), run: go(p.path) })),
      ...best([...tasks.list].filter((x) => !x.completed).sort(byDue), (x) => x.title, 6, (x) => ({
        kind: t('задача', 'task'), icon: 'note', text: x.title, more: x.due_date ? `${dayLabel(x.due_date, today, t, lang)}${x.due_time ? `, ${x.due_time}` : ''}` : isTodayTask(x, today) ? t('в плане на сегодня', 'planned for today') : '', run: go(`/app/tasks?task=${x.id}`),
      })),
      ...best(notes, (x) => x.title || unnamed, 5, (x) => ({ kind: t('заметка', 'note'), icon: 'paper', text: x.title || unnamed, run: go(`/app/notes?note=${x.id}`) })),
      ...best(habits, (x) => [x.name, x.description ?? ''], 3, (x) => ({ kind: t('привычка', 'habit'), icon: 'sprout', text: x.name, run: go(`/app/habits?habit=${x.id}`) })),
      ...best(challenges, (x) => x.title ?? x.name, 3, (x) => ({ kind: t('челлендж', 'challenge'), icon: 'torch', text: x.title ?? x.name, run: go(`/app/challenges/${x.id}`) })),
      ...best(maps?.maps ?? maps, (x) => x.title, 3, (x) => ({ kind: t('карта знаний', 'knowledge map'), icon: 'stars', text: x.title, run: go(`/app/learning?map=${x.id}`) })),
      ...best(experiments?.items ?? experiments, (x) => x.title || unnamed, 3, (x) => ({ kind: t('опыт', 'experiment'), icon: 'flask', text: x.title || unnamed, run: go(`/app/lab/${x.id}`) })),
      ...best(pages, (x) => [x.preview, x.mood_note ?? ''], 3, (x) => ({ kind: t('дневник', 'diary'), icon: 'book', text: x.preview, more: dayLabel(x.entry_date, today, t, lang), run: go(`/app/diary?day=${x.entry_date}`) })),
      ...best([...new Map((week ?? []).map((x) => [x.title, x])).values()], (x) => [x.title, x.room], 2, (x) => ({ kind: t('расписание', 'schedule'), icon: 'clock', text: x.title, more: x.room, run: go('/app/schedule') })),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, only, tasks.list, notes, habits, challenges, maps, experiments, pages, week, today, lang])

  const making = [
    {
      icon: 'paper',
      text: t('Заметка', 'Note'),
      run: make(async () => {
        const created = await api('/api/notes', { method: 'POST', body: { title: line.trim(), document: EMPTY_NOTE, folder_id: null } })
        store.refresh('/api/notes', '/api/hub')
        go(`/app/notes?folder=all&note=${created.id}`)()
      }),
    },
    { icon: 'book', text: t('Страница дневника', 'Diary page'), run: go(`/app/diary?day=${today}`) },
    { icon: 'sprout', text: t('Привычка', 'Habit'), run: go('/app/habits?new=1') },
    { icon: 'torch', text: t('Челлендж', 'Challenge'), run: go('/app/challenges?new=1') },
    { icon: 'clock', text: t('Дело в расписание', 'Schedule entry'), run: go('/app/schedule?new=1') },
    {
      icon: 'flask',
      text: t('Эксперимент', 'Experiment'),
      run: make(async () => {
        const created = await api('/api/experiments', { method: 'POST', body: {} })
        store.refresh('/api/experiments', '/api/hub')
        go(`/app/lab/${created.id}`)()
      }),
    },
    { icon: 'stars', text: t('Карта знаний', 'Knowledge map'), run: go('/app/learning?new=1') },
  ]
  const rows = line.trim() ? [...found, { kind: t('новая задача', 'new task'), icon: 'quill', text: quick.body.title, create: true, run: addTask }] : []
  // the closest thing is chosen by itself; with nothing found, Enter makes a task
  const at = Math.min(chosen, rows.length - 1)

  const keys = (e) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!rows.length) return
      e.preventDefault()
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      setChosen(next)
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (!busy && rows[at]) rows[at].run()
    }
  }
  return (
    <dialog
      ref={dialog}
      className="spell"
      data-leaving={leaving || undefined}
      aria-label={t('Заклинание: добавить или найти', 'Spell: add or find')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => e.target === dialog.current && close()}
    >
      <Circle seed="spell" star={6} runes={36} turn={120} className="spell-circle" />
      <div className="spell-body">
        <input
          className="spell-line"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setChosen(0)
          }}
          onKeyDown={keys}
          maxLength={400}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="go"
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls="spell-list"
          aria-activedescendant={rows.length ? `spell-${at}` : undefined}
          aria-label={t('Что сделать или найти', 'What to make or find')}
          placeholder={t('Добавить или найти…', 'Add or find…')}
        />
        {!line.trim() && <p className="spell-hint">{t('Например: «Лаба завтра 18:00 #Учёба» или название заметки', 'For example: “Lab report tomorrow 18:00 #Study” or the name of a note')}</p>}
        <ul className="spell-list" id="spell-list" role="listbox" ref={list} aria-label={t('Найдено', 'Found')}>
          {rows.map((row, i) => (
            <li key={i} id={`spell-${i}`} role="option" aria-selected={i === at} data-create={row.create || undefined} onPointerMove={() => i !== at && setChosen(i)} onClick={() => !busy && row.run()}>
              <Icon name={row.icon} />
              <b>{row.text}</b>
              {row.more && <span>{row.more}</span>}
              <small>{row.kind}</small>
            </li>
          ))}
        </ul>
        {line.trim() && <Understood quick={quick} />}
        <div className="spell-runes" role="group" aria-label={t('Создать другое', 'Make something else')}>
          {making.map((one) => (
            <button key={one.text} type="button" onClick={one.run} disabled={busy}>
              <Icon name={one.icon} />
              <span>{one.text}</span>
            </button>
          ))}
        </div>
      </div>
    </dialog>
  )
}
