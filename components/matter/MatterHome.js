'use client'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../AppContext'
import { TodayHabits } from '../hub/HubPage'
import Icon from '../Icon'
import { plural } from '../plural'
import { DAYS, breakLabel, fmt } from '../schedule/timetable-shape'
import { useHub } from '../shell/useHub'
import { SITE_BY_KEY } from '../sites'
import TaskEditor from '../tasks/TaskEditor'
import TaskRow from '../tasks/TaskRow'
import { useTasks } from '../tasks/TasksContext'
import { todayInZone } from '@/lib/dates'
import { isTodayTask } from '@/lib/today'
import { highlight, Stage, useMatterData } from './store'
import { useDay } from './useDay'
import { useSleepingCat } from './useSleepingCat'

const WEIGHT = { high: 0, medium: 1, low: 2 }
const sum = (...values) => values.reduce((total, value) => total + (Number(value) || 0), 0)

/** Three things first: late and due today by date and weight, then the newest ones. */
function firstThree(tasks, today) {
  const open = tasks.filter((task) => !task.completed && task.quest_slot == null),
    now = open
      .filter((task) => isTodayTask(task, today))
      .sort(
        (a, b) =>
          (a.due_date || '9999').localeCompare(b.due_date || '9999') ||
          (a.due_time || '99').localeCompare(b.due_time || '99') ||
          WEIGHT[a.priority] - WEIGHT[b.priority],
      ),
    rest = open
      .filter((task) => !now.includes(task))
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  return [...now, ...rest].slice(0, 3)
}

/** Home: what is on now, three things to do, the next class, and the crystal of everything. */
export default function MatterHome() {
  const { t, language, settings, profile } = useApp(),
    { hub, refresh } = useHub(),
    { tasks, loading } = useTasks(),
    [editing, setEditing] = useState(null),
    en = language === 'en',
    zone = settings.timezone || 'UTC',
    today = todayInZone(zone),
    day = useDay(zone),
    { now, current, next, lesson } = day

  // a finished task becomes a cube of the crystal: its counts come from the hub
  const closed = tasks.filter((task) => task.completed).length,
    counted = useRef(null)
  useEffect(() => {
    if (loading) return
    if (counted.current !== null && counted.current !== closed) refresh()
    counted.current = closed
  }, [closed, loading, refresh])

  const three = useMemo(() => firstThree(tasks, today), [tasks, today]),
    forToday = tasks.filter((task) => isTodayTask(task, today)).length
  const stats = profile?.stats
  const records =
    hub && stats
      ? sum(
          stats.tasks,
          stats.habitLogs,
          stats.successfulDays,
          hub.notes?.count,
          hub.diary?.entries,
          hub.learning?.topics,
          hub.experiments?.published,
          hub.experiments?.drafts,
        )
      : null
  const added = hub
    ? sum(
        hub.tasks?.done_today,
        hub.habits?.done_today,
        hub.schedule?.today_done,
        hub.diary?.today_written,
      )
    : 0
  useSleepingCat()
  useMatterData('home', records === null ? null : { records, today: added })

  const date = new Intl.DateTimeFormat(en ? 'en-US' : 'ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zone,
  }).format(new Date())
  const place = (entry) => (entry.room ? `, ${entry.room}` : '')
  const statement = !day.entries
    ? { big: ' ', small: ' ' }
    : current
      ? {
          big: current.title,
          small: t(
            `До ${fmt(current.end_min)}, ещё ${breakLabel(current.end_min - now.minutes, t)}${place(current)}`,
            `Until ${fmt(current.end_min)}, ${breakLabel(current.end_min - now.minutes, t)} left${place(current)}`,
          ),
        }
      : next
        ? {
            big: t(`Свободно до ${fmt(next.start_min)}`, `Free until ${fmt(next.start_min)}`),
            small: t(`Дальше ${next.title}${place(next)}`, `Next is ${next.title}${place(next)}`),
          }
        : {
            big: day.today.length
              ? t('На сегодня всё', 'Done for today')
              : t('Свободный день', 'A free day'),
            small: day.today.length
              ? t('В расписании больше ничего нет', 'Nothing else in the schedule')
              : t('В расписании на сегодня пусто', 'The schedule is empty today'),
          }
  const when = lesson
    ? lesson.days === 0
      ? t('сегодня', 'today')
      : lesson.days === 1
        ? t('завтра', 'tomorrow')
        : t(...[DAYS[lesson.entry.weekday - 1]].flatMap((d) => [d.ruFull.toLowerCase(), d.enFull]))
    : ''

  const count = (n, forms, one, many) => `${n} ${en ? (n === 1 ? one : many) : plural(n, forms)}`
  const cards = (hub?.reviews || []).reduce((total, exam) => total + exam.due, 0)
  const facts = hub && [
    [
      'learning',
      cards > 0
        ? t(
            `Повторить ${count(cards, ['карточку', 'карточки', 'карточек'])}`,
            `${count(cards, [], 'card', 'cards')} to review`,
          )
        : t(
            `Освоено ${hub.learning?.mastered ?? 0} из ${hub.learning?.topics ?? 0}`,
            `${hub.learning?.mastered ?? 0} of ${hub.learning?.topics ?? 0} mastered`,
          ),
    ],
    [
      'diary',
      hub.diary?.today_written
        ? t('Сегодня уже записано', 'Today is written')
        : t('Сегодняшняя страница пуста', 'Today’s page is empty'),
    ],
    [
      'notes',
      hub.notes?.last
        ? hub.notes.last.title || t('Без названия', 'Untitled')
        : t('Пока ни одной', 'None yet'),
      hub.notes?.last && `/app/notes?folder=all&note=${hub.notes.last.id}`,
    ],
    [
      'challenges',
      hub.challenges?.active
        ? t(`Идёт ${hub.challenges.active}`, `${hub.challenges.active} running`)
        : t('Сейчас ни один не идёт', 'None running'),
    ],
    [
      'lab',
      hub.experiments?.last
        ? hub.experiments.last.title || t('Без названия', 'Untitled')
        : t('Опишите первый', 'Write up the first one'),
      hub.experiments?.last && `/app/lab/${hub.experiments.last.id}`,
    ],
    [
      'schedule',
      t(
        `Сделано ${hub.schedule?.today_done ?? 0} из ${hub.schedule?.today_total ?? 0}`,
        `${hub.schedule?.today_done ?? 0} of ${hub.schedule?.today_total ?? 0} done`,
      ),
    ],
    ['calendar', t(`Просрочено ${hub.tasks?.overdue ?? 0}`, `${hub.tasks?.overdue ?? 0} overdue`)],
    ['progress', stats ? `${stats.xp.toLocaleString(en ? 'en-US' : 'ru-RU')} XP` : ''],
  ]

  return (
    <div className="mh">
      <section className="mh-hero">
        <div className="mh-now">
          <p className="m-note mh-date">{date}</p>
          <h1 className="m-display">{statement.big}</h1>
          <p className="mh-small">{statement.small}</p>

          <div className="mh-head">
            <h2>{forToday ? t('Сегодня', 'Today') : t('Что можно сделать', 'What to do')}</h2>
            <Link href="/app/tasks">
              {forToday > 3
                ? t(
                    `Все ${count(forToday, ['задача', 'задачи', 'задач'])}`,
                    `All ${forToday} tasks`,
                  )
                : t('Все задачи', 'All tasks')}
            </Link>
          </div>
          <div className="mh-tasks" onPointerLeave={() => highlight(0)}>
            {three.map((task) => (
              <TaskRow key={task.id} task={task} onEdit={setEditing} />
            ))}
            {!three.length && !loading && (
              <p className="mh-empty">
                {t(
                  'Открытых задач нет. Новую можно добавить кнопкой «+»',
                  'No open tasks. Add one with “+”',
                )}
              </p>
            )}
          </div>
          {lesson && (
            <Link href="/app/schedule" className="mh-lesson">
              <span>{t('Ближайшая пара', 'Next class')}</span>
              <strong>{lesson.entry.title}</strong>
              <span>
                {when} {fmt(lesson.entry.start_min)}
                {place(lesson.entry)}
              </span>
            </Link>
          )}
        </div>
        <Stage className="mh-stage" />
        {records !== null && (
          <p className="mh-records">
            <b className="m-number">{records.toLocaleString(en ? 'en-US' : 'ru-RU')}</b>
            <span>
              {en
                ? `records in the crystal, ${added} added today`
                : `${plural(records, ['запись', 'записи', 'записей'])} в кристалле, сегодня добавилось ${added}`}
            </span>
          </p>
        )}
      </section>

      {hub?.habits?.list?.length > 0 && (
        <section className="mh-habits" aria-labelledby="mh-habits-title">
          <div className="mh-head">
            <h2 id="mh-habits-title">{t('Привычки', 'Habits')}</h2>
            <Link href="/app/habits">
              {t(
                `${hub.habits.done_today} из ${hub.habits.scheduled_today}`,
                `${hub.habits.done_today} of ${hub.habits.scheduled_today}`,
              )}
            </Link>
          </div>
          <TodayHabits list={hub.habits.list} today={hub.today} t={t} onDone={refresh} limit={12} />
        </section>
      )}

      {facts && (
        <section className="mh-rest" aria-label={t('Остальные разделы', 'Other spaces')}>
          {facts.map(([key, text, href]) => {
            const site = SITE_BY_KEY[key]
            return (
              <Link key={key} href={href || site.href} className="mh-fact">
                <span>{t(...site.name)}</span>
                <strong>{text}</strong>
                <Icon name="chevron" size={16} />
              </Link>
            )
          })}
        </section>
      )}
      {editing && (
        <TaskEditor key={editing.id || 'new'} task={editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}
