'use client'
// The guild hall: tasks are parchment sheets pinned to the oak board, folders are hanging wooden signs,
// urgent deeds smoulder at the edges, finished ones carry a red wax seal.
import { useEffect, useMemo, useRef, useState } from 'react'
import { folderOptions, folderTree } from '@/lib/folder-shape.mjs'
import { useData, useStore } from '../../data/store'
import { useTasks } from '../../data/tasks'
import { byDue, byNew, count, dayLabel, fold, isLms, isOverdueTask, isQuest, isTodayTask, match, PRIORITY, repeatName, xpOf } from '../../data/words'
import { hash } from '../../engine/math'
import { useTimer } from '../../ui/focus'
import { Understood, useQuick } from '../../ui/QuickLine'
import { useRouter } from '../../ui/router'
import { Flames, Hot, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { TaskSheet, taskDeeds } from '../../ui/TaskSheet'
import { Button, Choice, Field, Icon, Line, Paper, Pick, Prop, Sheet, Slip, useTall } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './tasks.css'

const SHOTS = {
  board: {
    focus: 1.0,
    phone: { rect: [360, 0, 1014, 1512], fit: 'cover', look: true, frames: [687, 1344, 2000] },
  },
}
const BAYS = [
  { key: 'today', ru: 'Сегодня', en: 'Today', sign: 'sign-1' },
  { key: 'soon', ru: 'Скоро', en: 'Soon', sign: 'sign-2' },
  { key: 'any', ru: 'Без срока', en: 'No date', sign: 'sign-3' },
  { key: 'done', ru: 'Сделано', en: 'Done', sign: 'sign-4' },
]
const PINS = ['pin-brass', 'pin-green', 'pin-red', 'pin-blue']
const SEALS = ['seal-star', 'seal-moon', 'seal-sun', 'seal-leaf']
const WEIGHT = { high: 0, medium: 1, low: 2 }

export default function Tasks() {
  useBed('hall')
  return (
    <Room shots={SHOTS} light={[0.5, 0.42]} className="guild">
      <Plate name="tasks_board">
        <Motes kind="dust" box={[250, 140, 2450, 1360]} near={[0.95, 1.3]} power={0.42} />
        <Light at={[320, 240]} kind="fire" color={[1, 0.62, 0.24]} reach={980} power={0.42} />
        <Light at={[2380, 240]} kind="fire" color={[1, 0.62, 0.24]} reach={980} power={0.42} />
        <Hall />
      </Plate>
    </Room>
  )
}

function Hall() {
  const { t, today, lang, api, say, ask } = useWorld()
  const router = useRouter()
  const store = useStore()
  const tall = useTall()
  const tasks = useTasks()
  const timer = useTimer()
  const { data: quests, load: reloadQuests } = useData('/api/quests', { stale: 30000 })

  const [bay, setBay] = useState('today')
  const [folderId, setFolderId] = useState(null) // null = all, 'none' = unfiled, number = folder id
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState('all')
  const [sort, setSort] = useState('due')
  const [openTask, setOpenTask] = useState(null)
  const [creating, setCreating] = useState(false)
  const [ledger, setLedger] = useState(false)
  const [questModal, setQuestModal] = useState(false)
  const [folderModal, setFolderModal] = useState(false)
  const [sealing, setSealing] = useState({})
  const openedRef = useRef(null)

  // deep link: /app/tasks?task=ID
  const askedId = router.params.get('task')
  useEffect(() => {
    if (!askedId || !tasks.ready || openedRef.current === askedId) return
    const found = tasks.list.find((x) => String(x.id) === String(askedId))
    if (found) {
      openedRef.current = askedId
      setOpenTask(found)
    }
  }, [askedId, tasks.ready, tasks.list])

  const dailyQuests = useMemo(() => tasks.list.filter((x) => isQuest(x) && x.quest_day === today).sort((a, b) => a.quest_slot - b.quest_slot), [tasks.list, today])
  const regular = useMemo(() => tasks.list.filter((x) => !isQuest(x)), [tasks.list])

  const counts = useMemo(() => {
    const out = { today: 0, soon: 0, any: 0, done: 0, overdue: 0 }
    for (const item of regular) {
      if (folderId === 'none' && item.folder_id != null) continue
      if (typeof folderId === 'number' && Number(item.folder_id) !== folderId) continue
      if (item.completed) {
        out.done++
        continue
      }
      if (isOverdueTask(item, today)) out.overdue++
      if (isTodayTask(item, today)) out.today++
      else if (item.due_date) out.soon++
      else out.any++
    }
    return out
  }, [regular, folderId, today])

  const filtered = useMemo(() => {
    const q = fold(search.trim())
    const list = regular.filter((item) => {
      if (folderId === 'none' && item.folder_id != null) return false
      if (typeof folderId === 'number' && Number(item.folder_id) !== folderId) return false
      if (priority !== 'all' && item.priority !== priority) return false
      if (bay === 'done' && !item.completed) return false
      if (bay === 'today' && (item.completed || !isTodayTask(item, today))) return false
      if (bay === 'soon' && (item.completed || isTodayTask(item, today) || !item.due_date)) return false
      if (bay === 'any' && (item.completed || isTodayTask(item, today) || item.due_date)) return false
      if (q && match(item.title, q) < 0) return false
      return true
    })
    const cmp = sort === 'new' ? byNew : sort === 'priority' ? (a, b) => WEIGHT[a.priority] - WEIGHT[b.priority] || byDue(a, b) : byDue
    return bay === 'done' ? list.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || b.id - a.id) : list.sort(cmp)
  }, [regular, folderId, priority, bay, today, search, sort])

  const perPage = tall ? 4 : 8
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage))
  const safePage = Math.min(page, totalPages - 1)
  const visible = filtered.slice(safePage * perPage, safePage * perPage + perPage)
  const urgentVisible = visible.filter((x) => !x.completed && x.priority === 'high')

  const stamp = (task) => (e) => {
    e.stopPropagation()
    const nextDone = !task.completed
    sound.play(nextDone ? 'seal' : 'paper')
    if (nextDone) setSealing((old) => ({ ...old, [task.id]: true }))
    tasks.done(task, nextDone, e.currentTarget).finally(() => {
      setTimeout(() => setSealing((old) => { const copy = { ...old }; delete copy[task.id]; return copy }), 420)
    })
  }

  const reroll = async (quest) => {
    try {
      await api(`/api/quests/${quest.id}/reroll`, { method: 'POST' })
      sound.play('whoosh')
      store.refresh('/api/tasks', '/api/quests')
      reloadQuests()
      say(t('Задание дня заменено', 'Daily quest swapped'))
    } catch {
      say({ text: t('Сегодня замен больше нет', 'No swaps left today'), tone: 'bad' })
    }
  }

  const activeFolder = typeof folderId === 'number' ? tasks.folders.find((f) => Number(f.id) === folderId) : null

  return (
    <>
      {/* glowing embers along urgent task cards */}
      {urgentVisible.length > 0 && (
        <Flames
          list={urgentVisible.slice(0, 4).map((item) => {
            const idx = visible.indexOf(item)
            const col = idx % (tall ? 2 : 4)
            const row = Math.floor(idx / (tall ? 2 : 4))
            return { at: [tall ? 540 + col * 310 : 620 + col * 480, 560 + row * 365], size: [20, 40], near: 1.05 }
          })}
          heat={0.65}
          tint="fire"
          halo={1.6}
        />
      )}

      {/* Top hanging oak bay signs */}
      <Spot rect={tall ? [372, 130, 1004, 326] : [380, 140, 2310, 315]} near={1.08} className="guild-signs" data-tall={tall || undefined} as="nav" aria-label={t('Разделы доски', 'Board sections')}>
        {BAYS.map((b) => (
          <button
            key={b.key}
            type="button"
            className="guild-sign"
            data-on={bay === b.key || undefined}
            onClick={() => {
              sound.play('stone')
              setBay(b.key)
              setPage(0)
            }}
          >
            <Prop name={b.sign} />
            <span>
              <b>{t(b.ru, b.en)}</b>
              <small>{counts[b.key]}</small>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="guild-folder-btn"
          onClick={() => {
            sound.play('drawer')
            setFolderModal(true)
          }}
        >
          <Icon name="folder" />
          <span>{activeFolder ? activeFolder.name : folderId === 'none' ? t('Без папки', 'Unfiled') : t('Все доски', 'All boards')}</span>
        </button>
      </Spot>

      {/* The oak plank board: pinned parchment notices */}
      <Spot rect={tall ? [374, 332, 1004, 1218] : [384, 336, 2306, 1188]} near={1.04} className="guild-board" as="section" aria-label={t('Доска заданий', 'Quest board')}>
        {!tasks.ready && <p className="guild-empty">{t('Раскладываем листы на доске…', 'Pinning sheets to the board…')}</p>}
        {tasks.ready && !visible.length && (
          <div className="guild-empty">
            <Paper kind={2} className="guild-empty-sheet">
              <h3>{search ? t('Ничего не нашлось', 'Nothing found') : bay === 'today' ? t('На сегодня доска чиста', 'The board for today is clear') : t('Здесь пока пусто', 'Nothing pinned here yet')}</h3>
              <p>{search ? t('Попробуйте другое слово или снимите фильтр', 'Try another word or clear the filter') : t('Позвоните в колокольчик внизу, чтобы повесить новое задание.', 'Ring the bell below to pin a new notice.')}</p>
              <Button tone="wax" icon="plus" onClick={() => setCreating(true)}>
                {t('Повесить задание', 'Pin a task')}
              </Button>
            </Paper>
          </div>
        )}
        <ul className="guild-grid" data-tall={tall || undefined}>
          {visible.map((task) => {
            const seed = hash(task.id)
            const late = !task.completed && isOverdueTask(task, today)
            const urgent = !task.completed && task.priority === 'high'
            const folder = tasks.folders.find((f) => Number(f.id) === Number(task.folder_id))
            const steps = task.subtasks?.length ?? 0
            const doneSteps = steps ? task.subtasks.filter((s) => s.done).length : 0
            const stamped = task.completed || sealing[task.id]
            return (
              <li
                key={task.id}
                className="notice"
                data-urgent={urgent || undefined}
                data-done={stamped || undefined}
                style={{ '--tilt': `${((seed % 90) / 90 - 0.5) * 3.2}deg` }}
              >
                <Prop name={urgent ? 'dagger' : PINS[seed % PINS.length]} className="notice-pin" />
                <Paper kind={(seed % 4) + 1} className="notice-paper">
                  <button type="button" className="notice-open" onClick={() => setOpenTask(task)}>
                    <strong className="notice-title">{task.title}</strong>
                    <span className="notice-meta">
                      {task.due_date && (
                        <em data-late={late || undefined}>
                          {dayLabel(task.due_date, today, t, lang)}
                          {task.due_time ? `, ${task.due_time}` : ''}
                        </em>
                      )}
                      {!task.due_date && task.plan_date && task.plan_date <= today && <em>{t('В плане на сегодня', 'Planned today')}</em>}
                      {folder && <span className="notice-tag">{folder.name}</span>}
                      {steps > 0 && (
                        <span className="notice-tag">
                          <Icon name="checks" size="0.9em" /> {doneSteps}/{steps}
                        </span>
                      )}
                      {task.repeat && <Icon name="recycle" aria-label={repeatName(task.repeat, t)} />}
                      {isLms(task) && <span className="notice-tag">LMS</span>}
                    </span>
                  </button>
                  <div className="notice-foot">
                    <span className="notice-xp">+{xpOf(task)} XP</span>
                    <Slip
                      label={`${t('Действия', 'Actions')}: ${task.title}`}
                      items={taskDeeds(task, { t, today, tasks, say, open: () => setOpenTask(task), focus: timer.start })}
                    />
                    <button
                      type="button"
                      className="notice-seal"
                      onClick={stamp(task)}
                      aria-label={task.completed ? t('Вернуть в работу', 'Reopen task') : `${t('Готово', 'Done')}: ${task.title}`}
                      title={task.completed ? t('Снять печать', 'Remove seal') : t('Поставить сургучную печать', 'Press wax seal')}
                    >
                      <Prop name={SEALS[seed % SEALS.length]} />
                    </button>
                  </div>
                </Paper>
              </li>
            )
          })}
        </ul>
        {totalPages > 1 && (
          <div className="guild-pager">
            <Button tone="wood" icon="left" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              {t('Назад', 'Back')}
            </Button>
            <span>
              {safePage + 1} / {totalPages}
            </span>
            <Button tone="wood" icon="right" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
              {t('Дальше', 'Next')}
            </Button>
          </div>
        )}
      </Spot>

      {/* Counter props below the board */}
      <Hot
        label={t('Новое задание', 'New task')}
        hint={t('Быстро вписать дело на доску', 'Quickly pin a new task')}
        at={[640, 1418]}
        size={[220, 166]}
        near={1.24}
        ribbon="top"
        className="guild-prop"
        onPress={() => {
          sound.play('bell')
          setCreating(true)
        }}
      >
        <Prop name="bell" />
      </Hot>

      <Hot
        label={t('Журнал гильдии', 'Guild ledger')}
        hint={t('Поиск, фильтры и сортировка по всем задачам', 'Search, filters and sorting across all tasks')}
        at={[1110, 1425]}
        size={[260, 224]}
        near={1.24}
        ribbon="top"
        className="guild-prop"
        onPress={() => {
          sound.play('book')
          setLedger(true)
        }}
      >
        <Prop name="ledger" />
        {(search || priority !== 'all' || folderId !== null) && <i className="guild-badge" aria-hidden="true" />}
      </Hot>

      <Hot
        label={t('Задания дня', 'Daily quests')}
        hint={dailyQuests.length ? `${dailyQuests.filter((q) => q.completed).length}/${dailyQuests.length}` : t('Три ежедневных поручения', 'Three daily guild orders')}
        at={[1595, 1422]}
        size={[156, 230]}
        near={1.24}
        ribbon="top"
        className="guild-prop"
        onPress={() => {
          sound.play('paper')
          setQuestModal(true)
        }}
      >
        <Prop name="rosette" />
      </Hot>

      <Hot
        label={t('Взять в келью', 'Take to focus cell')}
        hint={t('Таймер со свечой', 'Candle focus timer')}
        at={[1960, 1418]}
        size={[156, 216]}
        near={1.24}
        ribbon="top"
        className="guild-prop"
        href="/app/focus"
      >
        <Prop name="hourglass" />
      </Hot>

      {openTask && (
        <TaskSheet
          task={openTask}
          onClose={() => {
            setOpenTask(null)
            if (askedId) router.swap('/app/tasks')
          }}
        />
      )}
      {creating && <QuickPinSheet folderId={typeof folderId === 'number' ? folderId : null} tasks={tasks} onClose={() => setCreating(false)} onFull={(seed) => { setCreating(false); setOpenTask(seed) }} />}
      {ledger && (
        <LedgerSheet
          search={search}
          setSearch={setSearch}
          priority={priority}
          setPriority={setPriority}
          sort={sort}
          setSort={setSort}
          folderId={folderId}
          setFolderId={(v) => { setFolderId(v); setPage(0) }}
          folders={tasks.folders}
          total={filtered.length}
          onClose={() => setLedger(false)}
        />
      )}
      {questModal && <QuestsSheet daily={dailyQuests} rerollsLeft={quests?.rerolls_left ?? 0} onDone={stamp} onReroll={reroll} onClose={() => setQuestModal(false)} />}
      {folderModal && (
        <FoldersSheet
          folders={tasks.folders}
          selected={folderId}
          onSelect={(v) => { setFolderId(v); setPage(0); setFolderModal(false) }}
          onSave={tasks.saveFolder}
          onRemove={async (f) => {
            const yes = await ask({ title: t('Удалить доску?', 'Delete folder?'), text: t('Задачи останутся в общем списке без папки.', 'Tasks will remain unfiled.'), yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
            if (!yes) return
            await tasks.removeFolder(f)
            if (folderId === Number(f.id)) setFolderId(null)
            say(t('Папка удалена', 'Folder deleted'))
          }}
          onClose={() => setFolderModal(false)}
        />
      )}
    </>
  )
}

function QuickPinSheet({ folderId, tasks, onClose, onFull }) {
  const { t, say } = useWorld()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const quick = useQuick(text, tasks.folders)

  const submit = async () => {
    if (!quick.body.title) return
    setBusy(true)
    try {
      await tasks.save({ ...quick.body, folder_id: quick.body.folder_id ?? folderId })
      sound.play('chime')
      say(t('Задание повешено на доску', 'Task pinned to the board'))
      onClose()
    } catch {
      setBusy(false)
      say({ text: t('Не удалось создать задачу', 'Could not add task'), tone: 'bad' })
    }
  }
  return (
    <Sheet
      title={t('Новое задание на доску', 'Pin a new task')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          <Button tone="quiet" icon="edit" onClick={() => onFull({ ...quick.body, folder_id: quick.body.folder_id ?? folderId })}>
            {t('Подробный лист', 'Full sheet')}
          </Button>
          <Button tone="wax" type="submit" busy={busy} disabled={!text.trim()}>
            {t('Приколоть', 'Pin it')}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        <Field label={t('Быстрая строка', 'Quick line')} hint={t('Пример: «Отчёт завтра 18:00 ! #Учёба»', 'Example: "Report tomorrow 18:00 ! #Study"')}>
          <Line value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Что нужно сделать?', 'What needs to be done?')} maxLength={300} data-first />
        </Field>
        {text.trim() && <Understood quick={quick} />}
      </div>
    </Sheet>
  )
}

function LedgerSheet({ search, setSearch, priority, setPriority, sort, setSort, folderId, setFolderId, folders, total, onClose }) {
  const { t } = useWorld()
  const folderOpts = [{ value: null, label: t('Все папки', 'All folders') }, { value: 'none', label: t('Без папки', 'Unfiled') }, ...folderOptions(folderTree(folders)).map((o) => ({ ...o, value: Number(o.value) }))]
  return (
    <Sheet
      title={t('Журнал гильдии', 'Guild ledger')}
      closeLabel={t('Закрыть', 'Close')}
      kind={3}
      onClose={onClose}
      foot={
        <>
          <Button
            tone="quiet"
            onClick={() => {
              setSearch('')
              setPriority('all')
              setSort('due')
              setFolderId(null)
            }}
          >
            {t('Сбросить', 'Reset')}
          </Button>
          <Button tone="wax" onClick={onClose}>
            {t(`Показать (${total})`, `Show (${total})`)}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        <Field label={t('Поиск по названию', 'Search by title')}>
          <Line value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Введите слово…', 'Type to filter…')} data-first />
        </Field>
        <div className="row">
          <Field label={t('Папка', 'Folder')}>
            <Pick label={t('Папка', 'Folder')} value={folderId} onChange={setFolderId} options={folderOpts} />
          </Field>
          <Field label={t('Сортировка', 'Sort')}>
            <Pick
              label={t('Сортировка', 'Sort')}
              value={sort}
              onChange={setSort}
              options={[
                { value: 'due', label: t('По сроку', 'By due date') },
                { value: 'priority', label: t('По важности', 'By priority') },
                { value: 'new', label: t('Сначала новые', 'Newest first') },
              ]}
            />
          </Field>
        </div>
        <Field label={t('Важность', 'Priority')} group>
          <Choice
            label={t('Важность', 'Priority')}
            value={priority}
            onChange={setPriority}
            options={[
              { value: 'all', label: t('Любая', 'Any') },
              ...['high', 'medium', 'low'].map((p) => ({ value: p, label: t(...PRIORITY[p]) })),
            ]}
          />
        </Field>
      </div>
    </Sheet>
  )
}

function QuestsSheet({ daily, rerollsLeft, onDone, onReroll, onClose }) {
  const { t } = useWorld()
  return (
    <Sheet title={t('Задания дня гильдии', 'Daily guild quests')} closeLabel={t('Закрыть', 'Close')} kind={1} onClose={onClose}>
      <div className="sheet-form">
        <p className="guild-note">{t('Выполните все три поручения за день, чтобы получить комбо-награду XP.', 'Complete all three orders in a day for a bonus XP combo.')}</p>
        {!daily.length && <p>{t('Ежедневные задания выключены в настройках или ещё не выданы.', 'Daily quests are turned off in settings or not dealt yet.')}</p>}
        <ul className="guild-quests">
          {daily.map((q) => (
            <li key={q.id} data-done={q.completed || undefined}>
              <div>
                <strong>{q.title}</strong>
                <small>+{xpOf(q)} XP</small>
              </div>
              <div className="guild-quest-actions">
                {!q.completed && rerollsLeft > 0 && (
                  <Button tone="quiet" icon="refresh" label={t('Заменить задание', 'Swap quest')} onClick={() => onReroll(q)} />
                )}
                <Button tone={q.completed ? 'quiet' : 'wax'} icon={q.completed ? 'check' : 'seal'} onClick={onDone(q)}>
                  {q.completed ? t('Готово', 'Done') : t('Выполнить', 'Complete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}

function FoldersSheet({ folders, selected, onSelect, onSave, onRemove, onClose }) {
  const { t, say } = useWorld()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const add = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await onSave({ name: name.trim(), entity_type: 'task', color: '#c99a4a' })
      setName('')
      sound.play('chime')
      say(t('Доска создана', 'Folder created'))
    } catch {
      say({ text: t('Не удалось создать папку', 'Could not create folder'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title={t('Доски и папки', 'Boards and folders')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={onClose}>
      <div className="sheet-form">
        <div className="guild-folder-list">
          <button type="button" data-on={selected === null || undefined} onClick={() => onSelect(null)}>
            <Icon name="folder" /> {t('Все задачи', 'All tasks')}
          </button>
          <button type="button" data-on={selected === 'none' || undefined} onClick={() => onSelect('none')}>
            <Icon name="paper" /> {t('Без папки', 'Unfiled')}
          </button>
          {folders.map((f) => (
            <div key={f.id} className="guild-folder-row">
              <button type="button" data-on={selected === Number(f.id) || undefined} onClick={() => onSelect(Number(f.id))}>
                <Icon name="folder" /> {f.name}
              </button>
              <Button tone="quiet" icon="trash" label={t('Удалить папку', 'Delete folder')} onClick={() => onRemove(f)} />
            </div>
          ))}
        </div>
        <form onSubmit={add} className="row">
          <Line value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Название новой папки', 'New folder name')} maxLength={80} />
          <Button tone="wax" type="submit" busy={busy} disabled={!name.trim()}>
            {t('Создать', 'Create')}
          </Button>
        </form>
      </div>
    </Sheet>
  )
}
