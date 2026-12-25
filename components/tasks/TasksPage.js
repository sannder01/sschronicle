'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useApp } from '@/components/AppContext'
import { Button, EmptyState, LoadingState, ErrorState, Select } from '@/components/ui'
import Icon from '@/components/Icon'
import { useTasks } from './TasksContext'
import TaskEditor from './TaskEditor'
import TaskRow from './TaskRow'
import FolderEditor from './FolderEditor'
import { addDays, todayInZone } from '@/lib/dates'
import { useIndicator } from '@/components/motion'
import { OPEN_TASK } from '@/components/search'
import { folderTree, descendantIds, folderOptions } from '@/lib/folder-shape.mjs'
import { isOverdueTask, isTodayTask } from '@/lib/today'
import QuickAdd from './QuickAdd'
import { Stage, useMatterData } from '@/components/matter/store'

const dueOn = (task, day) => task.due_date?.slice(0, 10) === day
const isLms = (task) => task.source === 'lms'
/**
 * What each filter shows. "Today" is the same count as on Home: due, planned or late.
 * University work has its own tab, so it stays out of the main list; the day filters show
 * everything that is due, wherever it came from.
 */
const FILTERS = {
  active: (task) => !task.completed && !isLms(task),
  lms: (task) => !task.completed && isLms(task),
  today: isTodayTask,
  tomorrow: (task, today) => {
    const next = addDays(today, 1)
    return !task.completed && (dueOn(task, next) || task.plan_date?.slice(0, 10) === next)
  },
  upcoming: (task, today) => !task.completed && task.due_date?.slice(0, 10) > today,
  completed: (task) => task.completed,
}
/** Daily quests are written by Chronicle; everything else is the user's own (or from the LMS). */
const isQuest = (task) => task.quest_slot != null
const WEIGHT = { high: 0, medium: 1, low: 2 }

export default function TasksPage() {
  const { t, user, settings, language, notify } = useApp(),
    { tasks, folders, loading, error, reload, setDailyQuests } = useTasks()
  const [filter, setFilter] = useState('active'),
    [folder, setFolder] = useState('all'),
    [search, setSearch] = useState(''),
    [editing, setEditing] = useState(null),
    [folderEdit, setFolderEdit] = useState(null),
    [switching, setSwitching] = useState(false),
    segmentedRef = useRef(null)
  // a task picked in quick search: its editor opens once the list is in (?task=id or an event)
  const wanted = useRef(null),
    [asked, setAsked] = useState(0)
  useEffect(() => {
    wanted.current = Number(new URLSearchParams(window.location.search).get('task')) || null
    const onOpen = (event) => {
      wanted.current = Number(event.detail) || null
      setAsked((value) => value + 1)
    }
    window.addEventListener(OPEN_TASK, onOpen)
    return () => window.removeEventListener(OPEN_TASK, onOpen)
  }, [])
  useEffect(() => {
    if (!wanted.current || loading) return
    const task = tasks.find((x) => x.id === wanted.current)
    wanted.current = null
    if (task) setEditing(task)
    if (window.location.search.includes('task='))
      window.history.replaceState(null, '', window.location.pathname)
  }, [tasks, loading, asked])
  const tree = useMemo(() => folderTree(folders), [folders])
  // Picking a folder also shows the tasks in its subfolders.
  const shownFolders = useMemo(
    () => (['all', 'none'].includes(folder) ? null : descendantIds(folders, Number(folder))),
    [folders, folder],
  )
  useIndicator(segmentedRef, '.selected', [filter, loading, tasks])
  const today = todayInZone(settings.timezone)
  // no LMS calendar, no tab
  const hasLms = useMemo(() => tasks.some(isLms), [tasks])
  const counts = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(FILTERS).map(([key, test]) => [
          key,
          tasks.filter((task) => test(task, today)).length,
        ]),
      ),
    [tasks, today],
  )
  const visible = useMemo(
    () =>
      tasks.filter(
        (task) =>
          FILTERS[filter](task, today) &&
          (folder === 'all' ||
            (folder === 'none' ? !task.folder_id : shownFolders?.has(Number(task.folder_id)))) &&
          task.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
      ),
    [tasks, filter, folder, shownFolders, search, today],
  )
  const { quests, overdue, regular } = useMemo(() => {
    const own = visible.filter((task) => !isQuest(task))
    const late = own
      .filter((task) => isOverdueTask(task, today))
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
    // a day reads by the clock and importance; the full list keeps the newest on top
    const byDay = (a, b) =>
      (a.due_date || '9999').localeCompare(b.due_date || '9999') ||
      (a.due_time || '99').localeCompare(b.due_time || '99') ||
      WEIGHT[a.priority] - WEIGHT[b.priority]
    const newest = (a, b) =>
      (b.created_at || '').localeCompare(a.created_at || '') || Number(b.id) - Number(a.id)
    const finished = (a, b) => (b.completed_at || '').localeCompare(a.completed_at || '')
    return {
      quests: visible
        .filter(isQuest)
        .sort((a, b) => b.quest_day.localeCompare(a.quest_day) || a.quest_slot - b.quest_slot),
      overdue: late,
      regular: own
        .filter((task) => !isOverdueTask(task, today))
        .sort(filter === 'active' ? newest : filter === 'completed' ? finished : byDay),
    }
  }, [visible, filter, today])
  // the matter style's plates: days and weights only, never titles
  useMatterData(
    'tasks',
    loading
      ? null
      : {
          tasks: visible
            .filter((task) => !task.completed)
            .map((task) => {
              const due = task.due_date?.slice(0, 10) || task.plan_date?.slice(0, 10)
              return {
                id: task.id,
                column: !due
                  ? 4
                  : due < today
                    ? 0
                    : due === today
                      ? 1
                      : due === addDays(today, 1)
                        ? 2
                        : 3,
                weight: 3 - (WEIGHT[task.priority] ?? 1),
                hot: isTodayTask(task, today),
              }
            })
            .sort((a, b) => a.column - b.column || b.weight - a.weight),
          done: tasks.filter(
            (task) =>
              task.completed_at &&
              todayInZone(settings.timezone, new Date(task.completed_at)) === today,
          ).length,
        },
  )
  // the full lists put what can still be done first
  const lateLast = filter === 'active' || filter === 'lms'
  const folderId = !['all', 'none'].includes(folder) ? Number(folder) : null
  async function switchQuests(on) {
    setSwitching(true)
    try {
      await setDailyQuests(on)
      if (on) toast.success(t('Задания дня включены', 'Daily quests are on'))
      else
        toast.success(t('Задания дня отключены', 'Daily quests are off'), {
          description: t('Включить можно и в профиле', 'You can also turn them on in Profile'),
          action: { label: t('Вернуть', 'Undo'), onClick: () => switchQuests(true) },
        })
    } catch {
      notify(t('Не удалось сохранить', 'Could not save'), 'error')
    } finally {
      setSwitching(false)
    }
  }
  const questRows = quests.length > 0 && (
    <section aria-label={t('Задания дня', 'Daily quests')}>
      <div className="list-group-label">
        {t('Задания дня от Chronicle', 'Daily quests from Chronicle')}
        <span>{quests.length}</span>
        {settings.daily_quests && filter !== 'completed' && (
          <button
            type="button"
            className="list-group-action"
            disabled={switching}
            onClick={() => switchQuests(false)}
          >
            {t('Отключить', 'Turn off')}
          </button>
        )}
      </div>
      {quests.map((task) => (
        <TaskRow key={task.id} task={task} onEdit={setEditing} />
      ))}
    </section>
  )
  const lateRows = overdue.length > 0 && (
    <>
      <div className="list-group-label danger-text">
        {t('Просрочено', 'Overdue')}
        <span>{overdue.length}</span>
      </div>
      {overdue.map((task) => (
        <TaskRow key={task.id} task={task} onEdit={setEditing} />
      ))}
    </>
  )
  return (
    <div className="page tasks-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            {new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: settings.timezone,
            }).format(new Date())}
          </p>
          <h1>{t('Задачи', 'Tasks')}</h1>
        </div>
        <Button variant="primary" onClick={() => setEditing({ folder_id: folderId })}>
          <Icon name="plus" />
          {t('Новая задача', 'New task')}
        </Button>
      </header>
      <Stage className="tasks-stage" />
      <div className="workspace-grid">
        <section className="task-panel panel">
          <QuickAdd
            folderId={folderId}
            onAdded={(task) => {
              // never let a new task vanish behind the filter that happens to be on
              if (!FILTERS[filter](task, today)) setFilter('active')
            }}
          />
          <div className="task-toolbar">
            <div className="task-filters">
              <div
                ref={segmentedRef}
                className="segmented has-indicator"
                role="group"
                aria-label={t('Фильтр задач', 'Task filter')}
              >
                {[
                  hasLms || filter === 'lms' ? ['active', 'Мои', 'Mine'] : ['active', 'Все', 'All'],
                  (hasLms || filter === 'lms') && ['lms', 'LMS', 'LMS'],
                  ['today', 'Сегодня', 'Today'],
                  ['tomorrow', 'Завтра', 'Tomorrow'],
                  ['upcoming', 'Впереди', 'Upcoming'],
                  ['completed', 'Готово', 'Done'],
                ]
                  .filter(Boolean)
                  .map(([key, ru, en]) => (
                    <button
                      key={key}
                      aria-pressed={filter === key}
                      className={filter === key ? 'selected' : ''}
                      onClick={() => setFilter(key)}
                    >
                      {t(ru, en)} <span className="filter-count">{counts[key]}</span>
                    </button>
                  ))}
              </div>
            </div>
            <div className="task-find">
              <label className="search-input">
                <Icon name="search" size={16} />
                <input
                  aria-label={t('Поиск задач', 'Search tasks')}
                  placeholder={t('Найти', 'Search')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <Select
                className="folder-select"
                value={folder}
                onChange={(next) => setFolder(String(next))}
                aria-label={t('Папка задач', 'Task folder')}
                options={[
                  { value: 'all', label: t('Все папки', 'All folders') },
                  { value: 'none', label: t('Без папки', 'No folder') },
                  ...folderOptions(tree),
                ]}
              />
            </div>
          </div>
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState error={error} onRetry={reload} t={t} />
          ) : !visible.length ? (
            <EmptyState
              title={
                search
                  ? t('Ничего не найдено', 'No results')
                  : {
                      active: t('Открытых задач нет', 'No open tasks'),
                      lms: t('Открытых заданий из LMS нет', 'No open LMS assignments'),
                      today: t('На сегодня задач нет', 'Nothing for today'),
                      tomorrow: t('На завтра задач нет', 'Nothing for tomorrow'),
                      upcoming: t('Задач со сроком впереди нет', 'Nothing with a later due date'),
                      completed: t('Выполненных задач пока нет', 'No finished tasks yet'),
                    }[filter]
              }
              description={
                search
                  ? t('Попробуйте другой запрос или фильтр', 'Try another search or filter')
                  : filter === 'completed' || filter === 'lms'
                    ? null
                    : t('Впишите задачу в строку сверху', 'Type one in the line above')
              }
            />
          ) : (
            <>
              {filter !== 'completed' && questRows}
              {!lateLast && lateRows}
              {regular.length > 0 && (
                <>
                  {(quests.length > 0 || (overdue.length > 0 && filter === 'today')) && (
                    <div className="list-group-label">
                      {t('Мои задачи', 'My tasks')}
                      <span>{regular.length}</span>
                    </div>
                  )}
                  {regular.map((task) => (
                    <TaskRow key={task.id} task={task} onEdit={setEditing} />
                  ))}
                </>
              )}
              {lateLast && lateRows}
              {filter === 'completed' && questRows}
            </>
          )}
        </section>
        <aside className="task-aside">
          <section className="panel folder-panel">
            <div className="panel-heading">
              <h2>{t('Папки', 'Folders')}</h2>
              <Button
                variant="ghost"
                aria-label={t('Создать папку', 'Create folder')}
                onClick={() => {
                  setFolderEdit({ name: '', color: '#007aff', parent_id: null })
                }}
              >
                <Icon name="plus" size={18} />
              </Button>
            </div>
            {tree.map((f) => (
              <div
                className={`folder-row ${folder === String(f.id) ? 'selected' : ''}`}
                key={f.id}
                style={{ '--depth': f.depth }}
              >
                <button onClick={() => setFolder(folder === String(f.id) ? 'all' : String(f.id))}>
                  <span className="folder-color" style={{ color: f.color }}>
                    <Icon name="folder" size={18} />
                  </span>
                  <span>{f.name}</span>
                  <small>{tasks.filter((x) => x.folder_id === f.id && !x.completed).length}</small>
                </button>
                <button
                  className="icon-button"
                  aria-label={`${t('Изменить папку', 'Edit folder')}: ${f.name}`}
                  onClick={() => {
                    setFolderEdit(f)
                  }}
                >
                  <Icon name="more" size={16} />
                </button>
              </div>
            ))}
            {!folders.length && (
              <p className="aside-hint">
                {t(
                  'Папки делят задачи по предметам и проектам',
                  'Folders split tasks by subject or project',
                )}
              </p>
            )}
          </section>
        </aside>
      </div>
      {editing && (
        <TaskEditor key={editing.id || 'new'} task={editing} onClose={() => setEditing(null)} />
      )}
      <FolderEditor
        value={folderEdit}
        onChange={setFolderEdit}
        onClose={() => setFolderEdit(null)}
        onDeleted={() => setFolder('all')}
      />
    </div>
  )
}
