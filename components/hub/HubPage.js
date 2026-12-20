'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import dynamic from 'next/dynamic'
import { useApp } from '../AppContext'
import { useHub } from '../shell/useHub'
import AppIcon from '../shell/AppIcon'
import Icon from '../Icon'
import { SITES, SITE_BY_KEY } from '../sites'
// motion-driven pieces load only when shown: the plain style renders plain elements instead
const BlurText = dynamic(() => import('../vendor/react-bits/BlurText'))
const CountUp = dynamic(() => import('../vendor/react-bits/CountUp'))
const BorderGlow = dynamic(() => import('../vendor/react-bits/BorderGlow'))
import './hub.css'

const num = (value) => (Number.isFinite(value) ? value : null)

/** Russian plural: plural(5, ['задача', 'задачи', 'задач']) -> 'задач'. */
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100,
    b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}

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

function Widget({ site, href, size = 'small', theme, t, children }) {
  const { style } = useApp()
  const content = (
    <>
      <span className="hub-widget-head">
        <AppIcon site={site} size={22} />
        <span>{t(...site.name)}</span>
      </span>
      <span className="hub-widget-body">{children}</span>
    </>
  )
  if (style === 'plain')
    return (
      <Link href={href} className={`hub-widget hub-widget--${size}`} data-site={site.key}>
        <div className="border-glow-card hub-card hub-card--plain">
          <div className="border-glow-inner">{content}</div>
        </div>
      </Link>
    )
  return (
    <Link href={href} className={`hub-widget hub-widget--${size}`} data-site={site.key}>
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
    </Link>
  )
}

export default function HubPage() {
  const { user, t, language, settings, theme, style } = useApp(),
    { hub, loaded } = useHub(),
    locale = language === 'en' ? 'en-US' : 'ru-RU',
    zone = settings.timezone || 'UTC',
    ru = language !== 'en'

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

  const dueToday = num(tasks?.due_today),
    overdue = num(tasks?.overdue)

  const summary = (() => {
    if (!hub) return t('Сводка на сегодня', 'Today at a glance')
    const parts = []
    if (dueToday)
      parts.push(
        ru
          ? `${dueToday} ${plural(dueToday, ['задача', 'задачи', 'задач'])} на сегодня`
          : `${dueToday} tasks due today`,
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

  const learningShare =
    learning && learning.topics > 0 ? Math.round((100 * learning.mastered) / learning.topics) : 0
  const S = SITE_BY_KEY

  return (
    <div className="hub">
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
        <p className="hub-summary" aria-live="polite">
          {summary}
        </p>
      </section>

      <section
        className="hub-grid"
        aria-label={t('Виджеты разделов', 'Space widgets')}
        aria-busy={!loaded}
      >
        <Widget site={S.tasks} href="/app/tasks" size="wide" theme={theme} t={t}>
          <span className="hub-metric">
            <span className="hub-number">
              <Count value={dueToday} />
            </span>
            <span className="hub-label">{t('на сегодня', 'due today')}</span>
          </span>
          <span className="hub-chips">
            <span className={overdue ? 'is-warning' : ''}>
              {overdue ?? '—'} {t('просрочено', 'overdue')}
            </span>
            <span>
              {tasks?.open ?? '—'} {t('открыто', 'open')}
            </span>
            <span>
              {tasks?.done_today ?? '—'} {t('сделано сегодня', 'done today')}
            </span>
          </span>
        </Widget>

        <Widget site={S.habits} href="/app/habits" theme={theme} t={t}>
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
          {SITES.filter((site) => site.key !== 'home').map((site) => (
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
