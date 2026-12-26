'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Icon from '@/components/Icon'
import { StageBox, highlight } from '@/components/matter/store'
import { lookVars } from '@/components/matter/looks'
import { SAMPLES } from '@/components/matter/forms/samples'

const MatterCanvas = dynamic(() => import('@/components/matter/MatterCanvas'), { ssr: false })

// invented for this page
const TASKS = [
  { id: 1, title: 'Собрать макет стенда', when: 'сегодня, 18:00', column: 1, weight: 3, hot: true },
  {
    id: 2,
    title: 'Прочитать главу про кристаллы',
    when: 'сегодня',
    column: 1,
    weight: 1,
    hot: true,
  },
  {
    id: 3,
    title: 'Ответить куратору выставки',
    when: 'просрочено на день',
    column: 0,
    weight: 2,
    hot: true,
  },
  { id: 4, title: 'Купить бумагу и клей', when: 'завтра', column: 2, weight: 1 },
  { id: 5, title: 'Сделать фото образцов', when: 'завтра, 12:30', column: 2, weight: 2 },
  { id: 6, title: 'Черновик статьи о материалах', when: '4 января', column: 3, weight: 3 },
  { id: 7, title: 'Записаться в мастерскую', when: '9 января', column: 3, weight: 1 },
  { id: 8, title: 'Разобрать коробку с деталями', when: 'без срока', column: 4, weight: 1 },
  { id: 9, title: 'Выбрать подставку', when: 'без срока', column: 4, weight: 2 },
]
const TABS = [
  ['home', 'Главная'],
  ['tasks', 'Задачи'],
  ['focus', 'Таймер'],
]

export default function Demo() {
  const [tab, setTab] = useState('home'),
    [theme, setTheme] = useState('light'),
    [done, setDone] = useState([]),
    [records, setRecords] = useState(1284),
    [left, setLeft] = useState(540),
    [level, setLevel] = useState(undefined),
    [stats, setStats] = useState({ fps: 0, count: 0 }),
    [nonstop, setNonstop] = useState(false),
    engine = useRef(null),
    section = tab

  useEffect(() => {
    const root = document.documentElement,
      query = new URLSearchParams(location.search),
      before = { ...root.dataset }
    root.dataset.style = 'matter'
    root.dataset.motion = query.get('motion') === 'off' ? 'off' : 'on'
    const chosen =
      query.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    setTheme(chosen)
    if (query.get('tab')) setTab(query.get('tab'))
    setLevel(query.has('level') ? Number(query.get('level')) : null)
    return () => {
      root.dataset.style = before.style || ''
      root.dataset.motion = before.motion || ''
      root.dataset.theme = before.theme || ''
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => {
    if (tab !== 'focus') return
    const timer = setInterval(() => setLeft((value) => (value > 0 ? value - 1 : 900)), 1000)
    return () => clearInterval(timer)
  }, [tab])
  useEffect(() => {
    const timer = setInterval(() => {
      const matter = engine.current
      if (!matter?.count) return
      if (nonstop) matter.stir()
      setStats({ moving: Boolean(matter.raf), fps: matter.fps, count: matter.count })
    }, 300)
    return () => clearInterval(timer)
  }, [nonstop])

  const open = TASKS.filter((task) => !done.includes(task.id))
  const data = useMemo(() => {
    if (tab === 'home') return { records: records + done.length, today: 7 + done.length }
    if (tab === 'focus') return { total: 900, left }
    if (tab !== 'tasks') return SAMPLES[tab] || {}
    return {
      done: done.length + 3,
      tasks: TASKS.filter((task) => !done.includes(task.id)).map(({ id, column, weight, hot }) => ({
        id,
        column,
        weight,
        hot,
      })),
    }
  }, [tab, records, done, left])
  const onEngine = useCallback((matter) => {
    engine.current = matter
    window.__matter = matter
  }, [])
  const tick = (id) =>
    setDone((list) => (list.includes(id) ? list.filter((other) => other !== id) : [...list, id]))
  const minutes = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`

  const row = (task) => (
    <li key={task.id} onPointerEnter={() => highlight(task.id)} onPointerLeave={() => highlight(0)}>
      <button
        type="button"
        className={`m-check ${done.includes(task.id) ? 'is-on' : ''}`}
        aria-pressed={done.includes(task.id)}
        aria-label={`Выполнить: ${task.title}`}
        onClick={() => tick(task.id)}
      >
        <Icon name="check" size={15} />
      </button>
      <span className="demo-task">{task.title}</span>
      <span className="demo-when">{task.when}</span>
    </li>
  )

  return (
    <div className="matter-look demo" data-tab={tab} style={lookVars(section)}>
      {level !== undefined && (
        <MatterCanvas
          section={section}
          form={tab}
          data={data}
          theme={theme}
          level={level ?? undefined}
          onEngine={onEngine}
        />
      )}
      <header className="demo-head">
        <strong>Chronicle</strong>
        <nav aria-label="Пробные разделы">
          {TABS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => setTab(key)}
            >
              {name}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="demo-theme"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        </button>
      </header>
      <main className="demo-main">
        <StageBox key={tab} className="demo-stage" />
        {tab === 'home' && (
          <>
            <section className="demo-now">
              <p className="m-note">Суббота, 26 декабря</p>
              <h1 className="m-display">Свободно до&nbsp;14:00</h1>
              <p className="demo-next">Дальше материаловедение, аудитория 305</p>
              <ul className="demo-list">{TASKS.slice(0, 3).map(row)}</ul>
            </section>
            <p className="demo-caption">
              <b className="m-number">{(records + done.length).toLocaleString('ru-RU')}</b>
              <span>записей в кристалле, сегодня добавилось {7 + done.length}</span>
              <label>
                Вырастить
                <input
                  type="range"
                  min="60"
                  max="4000"
                  step="20"
                  value={records}
                  onChange={(event) => setRecords(Number(event.target.value))}
                />
              </label>
            </p>
          </>
        )}
        {tab === 'tasks' && (
          <section className="demo-tasks">
            <h1 className="m-title">Задачи</h1>
            <input
              className="demo-quick"
              aria-label="Быстрая задача"
              placeholder="Что сделать?"
              autoComplete="off"
            />
            <ul className="demo-list">{TASKS.map(row)}</ul>
            <p className="m-note">Осталось {open.length}</p>
          </section>
        )}
        {tab === 'focus' && (
          <section className="demo-focus">
            <p className="m-note">Собрать макет стенда</p>
            <p className="m-number demo-clock" role="timer">
              {minutes}
            </p>
            <p className="m-note">Один кубик это одна секунда</p>
            <button type="button" className="m-button" onClick={() => setTab('home')}>
              Закончить
            </button>
          </section>
        )}
      </main>
      <footer className="demo-foot">
        <span>
          <b>{stats.fps || '…'}</b> кадров в секунду{stats.moving ? '' : ', сейчас покой'}
        </span>
        <label>
          Кубиков
          <select
            value={stats.count}
            // without a video card there is only a picture, nothing to choose
            disabled={!stats.count}
            onChange={(event) => {
              const at = [900, 1500, 2600, 4000].indexOf(Number(event.target.value))
              engine.current.fixed = true
              engine.current.setLevel([0, 2, 3, 5][at])
            }}
          >
            {[...new Set([900, 1500, 2600, 4000, stats.count])].filter(Boolean).map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={nonstop}
            onChange={(event) => setNonstop(event.target.checked)}
          />
          не останавливаться
        </label>
      </footer>
    </div>
  )
}
