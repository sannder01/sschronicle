'use client'
import Link from 'next/link'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useApp } from '../AppContext'
import { useHub } from '../shell/useHub'
import AppIcon from '../shell/AppIcon'
import Icon from '../Icon'
import { plural } from '../plural'
import { ROOM_SITE, SITES, SITE_BY_KEY } from '../sites'
import { api } from '@/lib/client'
import { celebrate, taskXp } from '../rewards'
// motion-driven pieces load only when shown: the plain style renders plain elements instead
const BlurText = dynamic(() => import('../vendor/react-bits/BlurText'))
const CountUp = dynamic(() => import('../vendor/react-bits/CountUp'))
const BorderGlow = dynamic(() => import('../vendor/react-bits/BorderGlow'))
import './hub.css'

const num = (value) => (Number.isFinite(value) ? value : null)

function Count({ value }) {
  const { style } = useApp()
  if (value === null) return <span className="hub-placeholder">—</span>
  if (style === 'plain') return <span>{String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}</span>
  return <CountUp to={value} duration={0.9} separator=" " />
}

function Ring({ value, total }) {
  const share = total > 0 ? Math.min(1, value / total) : 0,
    r = 22,
    c = 2 * Math.PI * r
  return (
    <svg className="hub-ring" viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
      <circle cx="28" cy="28" r={r} className="hub-ring-track" />
      <circle
        cx="28"
        cy="28"
        r={r}
        className="hub-ring-value"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - share)}
      />
    </svg>
  )
}

/**
 * A space's card. The whole card opens the space through one stretched link (its ::after
 * covers the card), so the card can also hold its own buttons, like ticking off a task.
 */
function Widget({ site, href, size = 'small', theme, t, children, actions }) {
  const { style } = useApp()
  const content = (
    <>
      <Link href={href} className="hub-widget-link">
        <span className="hub-widget-head">
          <AppIcon site={site} size={22} />
          <span>{t(...site.name)}</span>
        </span>
      </Link>
      <span className="hub-widget-body">{children}</span>
      {actions}
    </>
  )
  if (style === 'plain')
    return (
      <div className={`hub-widget hub-widget--${size}`} data-site={site.key}>
        <div className="border-glow-card hub-card hub-card--plain">
          <div className="border-glow-inner">{content}</div>
        </div>
      </div>
    )
  return (
    <div className={`hub-widget hub-widget--${size}`} data-site={site.key}>
      <BorderGlow
        className="hub-card"
        light={theme !== 'dark'}
        backgroundColor="var(--surface)"
        glowColor="var(--accent)"
        colors={['var(--accent)', 'var(--site-1)', 'var(--accent)']}
        borderRadius={26}
        glowRadius={28}
        glowIntensity={theme === 'dark' ? 1 : 0.8}
        edgeSensitivity={26}
        coneSpread={22}
        fillOpacity={0.35}
      >
        {content}
      </BorderGlow>
    </div>
  )
}

/** The newest open tasks with a box to tick each one off right from Home. */
function TodayTasks({ list, todayOpen, t, onDone }) {
  const { notify } = useApp(),
    [ticked, setTicked] = useState(() => new Set()),
    // tasks left for today: the server's count, less the ones ticked here since it came
    left = useRef(todayOpen)
  useEffect(() => {
    left.current = todayOpen
  }, [todayOpen])
  if (!list?.length) return null
  async function tick(task, button) {
    setTicked((set) => new Set(set).add(task.id))
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { completed: true } })
      if (task.today && typeof left.current === 'number')
        left.current = Math.max(0, left.current - 1)
      celebrate(button, { xp: taskXp(task), allDone: task.today && left.current === 0 })
      onDone()
    } catch {
      setTicked((set) => {
        const next = new Set(set)
        next.delete(task.id)
        return next
      })
      notify(t('Не удалось изменить задачу', 'Could not update task'), 'error')
    }
  }
  return (
    <ul className="hub-todo" aria-label={t('Недавние задачи', 'Recent tasks')}>
      {list.slice(0, 3).map((task) => {
        const done = ticked.has(task.id)
        return (
          <li key={task.id}>
            <button
              type="button"
              className={`hub-check ${done ? 'checked' : ''}`}
              disabled={done}
              aria-label={`${t('Выполнить', 'Complete')}: ${task.title}`}
              onClick={(event) => tick(task, event.currentTarget)}
            >
              {done && <Icon name="check" size={12} />}
            </button>
            <span className="hub-todo-title">{task.title}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Today's habits as marks to tick on and off from Home. */
export function TodayHabits({ list, today, t, onDone, limit = 4 }) {
  const { notify } = useApp(),
    [marks, setMarks] = useState({})
  if (!list?.length) return null
  const isDone = (habit) => marks[habit.id] ?? habit.done
  async function toggle(habit, button) {
    const completed = !isDone(habit)
    setMarks((value) => ({ ...value, [habit.id]: completed }))
    try {
      await api(`/api/habits/${habit.id}/log`, { method: 'PUT', body: { date: today, completed } })
      if (completed)
        celebrate(button, {
          kind: 'habit',
          site: 'habits',
          allDone: list.every((other) => other.id === habit.id || isDone(other)),
        })
      onDone()
    } catch {
      setMarks((value) => ({ ...value, [habit.id]: !completed }))
      notify(t('Не удалось отметить привычку', 'Could not mark the habit'), 'error')
    }
  }
  return (
    <ul className="hub-habits" aria-label={t('Привычки на сегодня', "Today's habits")}>
      {list.slice(0, limit).map((habit) => {
        const done = isDone(habit)
        return (
          <li key={habit.id}>
            <button
              type="button"
              className={`hub-habit ${done ? 'checked' : ''}`}
              aria-pressed={done}
              onClick={(event) => toggle(habit, event.currentTarget)}
            >
              <span className="hub-habit-box" aria-hidden="true">
                {done && <Icon name="check" size={11} />}
              </span>
              <span className="hub-habit-name">{habit.name}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default function HubPage() {
  const { user, profile, t, language, settings, theme, style } = useApp(),
    { hub, loaded, refresh } = useHub(),
    locale = language === 'en' ? 'en-US' : 'ru-RU',
    zone = settings.timezone || 'UTC',
    ru = language !== 'en'

  // the plain style keeps cards blank until the counts come; if they never do, show the dashes
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 4000)
    return () => clearTimeout(timer)
  }, [])
  const now = useMemo(() => new Date(), [])
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(
      now,
    ),
  )
  const greeting =
    hour < 5
      ? t('Доброй ночи', 'Good night')
      : hour < 12
        ? t('Доброе утро', 'Good morning')
        : hour < 18
          ? t('Добрый день', 'Good afternoon')
          : t('Добрый вечер', 'Good evening')
  const firstName = (user?.name || '').trim().split(/\s+/)[0]
  const dateLine = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zone,
  }).format(now)
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: zone }).format(now)
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: zone }).format(now)
  const month = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: zone }).format(now)

  const tasks = hub?.tasks,
    habits = hub?.habits,
    schedule = hub?.schedule,
    lab = hub?.experiments,
    diary = hub?.diary,
    notes = hub?.notes,
    learning = hub?.learning,
    challenges = hub?.challenges

  // the same count everywhere: due, planned or late; the late ones are part of it
  const dueToday = num(tasks?.today_open),
    overdue = num(tasks?.overdue)

  const summary = (() => {
    if (!hub) return t('Сводка на сегодня', 'Today at a glance')
    const parts = []
    if (dueToday)
      parts.push(
        ru
          ? `${dueToday} ${plural(dueToday, ['задача', 'задачи', 'задач'])} на сегодня`
          : `${dueToday} ${dueToday === 1 ? 'task' : 'tasks'} for today`,
      )
    const habitsLeft = (habits?.scheduled_today ?? 0) - (habits?.done_today ?? 0)
    if (habitsLeft > 0)
      parts.push(
        ru
          ? `${habitsLeft} ${plural(habitsLeft, ['привычка', 'привычки', 'привычек'])}`
          : `${habitsLeft} habits left`,
      )
    if (schedule?.next)
      parts.push(
        ru
          ? `дальше «${schedule.next.title}» в ${schedule.next.start_time}`
          : `next: “${schedule.next.title}” at ${schedule.next.start_time}`,
      )
    if (!parts.length) return t('На сегодня дел нет', 'Nothing due today')
    const text = parts.join(', ')
    return text.charAt(0).toUpperCase() + text.slice(1)
  })()

  const phrase = (() => {
    if (!hub) return null
    const parts = [],
      tasksToday = dueToday ?? 0,
      habitsLeft = Math.max(0, (habits?.scheduled_today ?? 0) - (habits?.done_today ?? 0)),
      classesLeft = schedule?.classes_left ?? 0
    if (tasksToday)
      parts.push({
        key: 'tasks',
        href: '/app/tasks',
        text: ru
          ? `${tasksToday} ${plural(tasksToday, ['задача', 'задачи', 'задач'])}`
          : `${tasksToday} ${tasksToday === 1 ? 'task' : 'tasks'}`,
      })
    if (classesLeft)
      parts.push({
        key: 'schedule',
        href: '/app/schedule',
        text: ru
          ? `${classesLeft} ${plural(classesLeft, ['пара', 'пары', 'пар'])}`
          : `${classesLeft} ${classesLeft === 1 ? 'class' : 'classes'}`,
      })
    if (habitsLeft)
      parts.push({
        key: 'habits',
        href: '/app/habits',
        text: ru
          ? `${habitsLeft} ${plural(habitsLeft, ['привычка', 'привычки', 'привычек'])}`
          : `${habitsLeft} ${habitsLeft === 1 ? 'habit' : 'habits'}`,
      })
    return parts
  })()

  // cards of coming exams left for today
  const cardsDue = (hub?.reviews || []).reduce((sum, exam) => sum + exam.due, 0)
  const learningShare =
    learning && learning.topics > 0 ? Math.round((100 * learning.mastered) / learning.topics) : 0
  const S = SITE_BY_KEY

  return (
    <div className="hub" data-loading={hub || late ? undefined : 'true'}>
      <section className="hub-hero">
        <p className="eyebrow">{dateLine}</p>
        {style === 'plain' ? (
          <h1 className="hub-title">{firstName ? `${greeting}, ${firstName}` : greeting}</h1>
        ) : (
          <BlurText
            as="h1"
            key={`${greeting}-${firstName}`}
            text={firstName ? `${greeting}, ${firstName}` : greeting}
            className="hub-title"
            animateBy="words"
            direction="top"
            delay={90}
            stepDuration={0.34}
            distance={18}
            blur={8}
          />
        )}
        {style === 'vivid' && phrase ? (
          <>
            <p className="hub-phrase" aria-live="polite">
              {phrase.length ? (
                <>
                  {t('Сегодня', 'Today:')}{' '}
                  {phrase.map((part, index) => (
                    <Fragment key={part.key}>
                      {index > 0 && (index === phrase.length - 1 ? ` ${t('и', 'and')} ` : ', ')}
                      <Link href={part.href} data-site={part.key} className="hub-phrase-part">
                        {part.text}
                      </Link>
                    </Fragment>
                  ))}
                </>
              ) : (
                t('На сегодня дел нет', 'Nothing for today')
              )}
            </p>
            {schedule?.next && (
              <p className="hub-summary">
                {t('Дальше', 'Next:')}{' '}
                <Link href="/app/schedule" data-site="schedule" className="hub-phrase-part">
                  «{schedule.next.title}»
                </Link>{' '}
                {t('в', 'at')} {schedule.next.start_time}
              </p>
            )}
          </>
        ) : (
          <p className="hub-summary" aria-live="polite">
            {summary}
          </p>
        )}
      </section>

      <section
        className="hub-grid"
        aria-label={t('Виджеты разделов', 'Space widgets')}
        aria-busy={!loaded}
      >
        <Widget
          site={S.tasks}
          href="/app/tasks"
          size="wide"
          theme={theme}
          t={t}
          actions={
            <TodayTasks list={tasks?.recent} todayOpen={tasks?.today_open} t={t} onDone={refresh} />
          }
        >
          <span className="hub-metric">
            <span className="hub-number">
              <Count value={dueToday} />
            </span>
            <span className="hub-label">{t('на сегодня', 'for today')}</span>
          </span>
          <span className="hub-chips">
            <span className={overdue ? 'is-warning' : ''}>
              {t('из них просрочено', 'overdue')}: {overdue ?? '—'}
            </span>
            <span>
              {tasks?.open ?? '—'} {t('открыто', 'open')}
            </span>
            <span>
              {tasks?.done_today ?? '—'} {t('сделано сегодня', 'done today')}
            </span>
          </span>
        </Widget>

        <Widget
          site={S.habits}
          href="/app/habits"
          theme={theme}
          t={t}
          actions={<TodayHabits list={habits?.list} today={hub?.today} t={t} onDone={refresh} />}
        >
          <span className="hub-ring-row">
            <Ring value={habits?.done_today ?? 0} total={habits?.scheduled_today ?? 0} />
            <span className="hub-stack">
              <strong>
                {habits ? `${habits.done_today} ${t('из', 'of')} ${habits.scheduled_today}` : '—'}
              </strong>
              <small>{t('на сегодня', 'today')}</small>
            </span>
          </span>
        </Widget>

        <Widget site={S.calendar} href="/app/calendar" theme={theme} t={t}>
          <span className="hub-date">
            <span className="hub-date-weekday">{weekday}</span>
            <span className="hub-date-day">{day}</span>
            <span className="hub-date-month">{month}</span>
          </span>
        </Widget>

        <Widget
          site={S.lab}
          href={lab?.last ? `/app/lab/${lab.last.id}` : '/app/lab'}
          size="wide"
          theme={theme}
          t={t}
        >
          {lab?.last ? (
            <span className="hub-stack">
              <span className={`hub-status hub-status--${lab.last.status}`}>
                {lab.last.status === 'published'
                  ? t('Опубликован', 'Published')
                  : t('Черновик', 'Draft')}
              </span>
              <strong className="hub-headline">
                {lab.last.title || t('Без названия', 'Untitled')}
              </strong>
            </span>
          ) : (
            <span className="hub-stack">
              <strong className="hub-headline">
                {t('Опишите первый эксперимент', 'Write up your first experiment')}
              </strong>
              <small>{t('Что проверяли и что вышло', 'What you tested and what happened')}</small>
            </span>
          )}
          <span className="hub-chips">
            <span>
              {lab?.published ?? '—'} {t('опубликовано', 'published')}
            </span>
            <span>
              {lab?.drafts ?? '—'} {t('в черновиках', 'drafts')}
            </span>
          </span>
        </Widget>

        <Widget site={S.schedule} href="/app/schedule" theme={theme} t={t}>
          {schedule?.next ? (
            <span className="hub-stack">
              <small className="hub-kicker">
                {t('Дальше', 'Next')} · {schedule.next.start_time}
              </small>
              <strong className="hub-clamp">{schedule.next.title}</strong>
            </span>
          ) : (
            <span className="hub-stack">
              <strong>{schedule ? t('На сегодня всё', 'Done for today') : '—'}</strong>
            </span>
          )}
          {(!schedule || schedule.today_total > 0) && (
            <small className="hub-foot">
              {schedule ? `${schedule.today_done}/${schedule.today_total}` : '—'}{' '}
              {t('сделано', 'done')}
            </small>
          )}
        </Widget>

        <Widget site={S.diary} href="/app/diary" theme={theme} t={t}>
          <span className="hub-stack">
            <strong>
              {diary
                ? diary.today_written
                  ? t('Сегодня уже есть запись', 'Today is written')
                  : t('Сегодняшняя страница ждёт', 'Today’s page is waiting')
                : '—'}
            </strong>
          </span>
          <small className="hub-foot">
            {diary?.entries ?? '—'}{' '}
            {ru ? plural(diary?.entries ?? 0, ['страница', 'страницы', 'страниц']) : 'pages'}
          </small>
        </Widget>

        <Widget site={S.learning} href="/app/learning" size="wide" theme={theme} t={t}>
          <span className="hub-metric">
            <span className="hub-number">
              <Count value={learning ? learningShare : null} />
              {learning && <span className="hub-unit">%</span>}
            </span>
            <span className="hub-label">{t('тем освоено', 'topics mastered')}</span>
          </span>
          {cardsDue > 0 && (
            <span className="hub-chips">
              <span>
                {ru
                  ? `Повторить ${cardsDue} ${plural(cardsDue, ['карточку', 'карточки', 'карточек'])}`
                  : `${cardsDue} ${cardsDue === 1 ? 'card' : 'cards'} to review`}
              </span>
            </span>
          )}
          <span className="hub-bar" aria-hidden="true">
            <span style={{ width: `${learningShare}%` }} />
          </span>
          <small className="hub-foot">
            {learning
              ? `${learning.mastered}/${learning.topics} · ${learning.maps} ${ru ? plural(learning.maps, ['карта', 'карты', 'карт']) : 'maps'}`
              : '—'}
          </small>
        </Widget>

        <Widget site={S.notes} href="/app/notes" theme={theme} t={t}>
          <span className="hub-stack">
            <strong className="hub-clamp">
              {notes?.last?.title || (notes ? t('Без названия', 'Untitled') : '—')}
            </strong>
          </span>
          <small className="hub-foot">
            {notes?.count ?? '—'}{' '}
            {ru ? plural(notes?.count ?? 0, ['заметка', 'заметки', 'заметок']) : 'notes'}
          </small>
        </Widget>

        <Widget site={S.challenges} href="/app/challenges" theme={theme} t={t}>
          <span className="hub-metric">
            <span className="hub-number">
              <Count value={num(challenges?.active)} />
            </span>
            <span className="hub-label">{t('идут сейчас', 'running now')}</span>
          </span>
        </Widget>
      </section>

      <section className="hub-index" aria-labelledby="hub-index-title">
        <div className="hub-section-head">
          <h2 id="hub-index-title">{t('Все сайты Chronicle', 'Every Chronicle site')}</h2>
          <p>{t('У каждого раздела своя цель', 'Each space has its own purpose')}</p>
        </div>
        <div className="hub-index-grid">
          {[
            ...SITES.filter((site) => site.key !== 'home'),
            ...(profile?.room ? [ROOM_SITE] : []),
          ].map((site) => (
            <Link key={site.key} href={site.href} className="hub-index-item" data-site={site.key}>
              <AppIcon site={site} size={44} />
              <span className="hub-index-text">
                <strong>{t(...site.name)}</strong>
                <small>{t(...site.about)}</small>
              </span>
              <Icon name="chevron" size={16} />
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
