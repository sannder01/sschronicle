'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useApp } from '@/components/AppContext'
import { useOpenNew } from '@/components/search'
import { Button, EmptyState, LoadingState } from '@/components/ui'
import { api } from '@/lib/client'
import { displayDate } from '@/lib/dates'
import { trackingErrorMessage } from '@/lib/tracking-client'
import ChallengeForm from './ChallengeForm'
import Icon from '@/components/Icon'
import { plural } from '@/components/plural'
import { towerDays } from '@/components/matter/numbers'
import { highlight, Stage, useMatterData } from '@/components/matter/store'

/** The floors of every tower. A challenge with missed days needs its marks: they are asked once. */
function useTowers(items, on) {
  const [marks, setMarks] = useState({}),
    asked = useRef(new Set())
  const key = (item) => `${item.attempt.id}:${item.stats.today}:${item.stats.successful_days}`
  useEffect(() => {
    if (!on) return
    for (const item of items) {
      if (towerDays(item.attempt, item.stats) || asked.current.has(key(item))) continue
      asked.current.add(key(item))
      api(`/api/challenges/${item.id}`)
        .then(({ entries }) => setMarks((all) => ({ ...all, [item.attempt.id]: entries })))
        // the tower stays plain, the page itself has everything
        .catch(() => {})
    }
  }, [items, on])
  return items.map((item) => ({
    id: item.id,
    days:
      towerDays(item.attempt, item.stats, marks[item.attempt.id]) ||
      '.'.repeat(item.attempt.duration),
  }))
}

export default function ChallengesPage() {
  const { t, language, notify, refreshProfile, style } = useApp()
  const router = useRouter()
  const [items, setItems] = useState(null),
    [error, setError] = useState(''),
    [filter, setFilter] = useState('active')
  const [form, setForm] = useState(null),
    [busy, setBusy] = useState(false)
  useOpenNew(() => setForm({}))
  const request = useRef(0),
    mutation = useRef(false)
  const load = useCallback(async () => {
    const version = ++request.current
    try {
      const result = await api('/api/challenges')
      if (version === request.current) {
        setItems(result)
        setError('')
      }
    } catch (err) {
      if (version === request.current) setError(trackingErrorMessage(err, t))
    }
  }, [t])
  useEffect(() => {
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [load])
  const templates = [
    {
      icon: '🍎',
      color: '#e34d59',
      duration: 30,
      title: t('30 дней без сладкого', '30 days without sugar'),
      description: t(
        'Сегодня я обхожусь без добавленного сахара и сладостей.',
        'Today I skip added sugar and sweets.',
      ),
    },
    {
      icon: '📚',
      color: '#af52de',
      duration: 14,
      title: t('14 дней чтения', '14 days of reading'),
      description: t(
        'Читать книгу хотя бы 20 минут каждый день.',
        'Read a book for at least 20 minutes every day.',
      ),
    },
    {
      icon: '🚶',
      color: '#34a853',
      duration: 30,
      title: t('30 дней прогулок', '30 days of daily walks'),
      description: t(
        'Каждый день гулять на свежем воздухе не менее 30 минут.',
        'Take an outdoor walk for at least 30 minutes every day.',
      ),
    },
  ]
  async function create(value) {
    if (mutation.current) return
    mutation.current = true
    setBusy(true)
    try {
      const created = await api('/api/challenges', { method: 'POST', body: value })
      setForm(null)
      refreshProfile?.()
      router.push(`/app/challenges/${created.id}`)
    } catch (err) {
      notify(trackingErrorMessage(err, t), 'error')
    } finally {
      mutation.current = false
      setBusy(false)
    }
  }
  const visible = (items || []).filter((item) =>
    filter === 'archived'
      ? item.archived_at
      : !item.archived_at &&
        (filter === 'completed'
          ? item.stats.period_ended || item.stats.goal_completed
          : !item.stats.period_ended && !item.stats.goal_completed),
  )
  const matter = style === 'matter',
    towers = useTowers(visible.slice(0, 7), matter)
  useMatterData('challenges', items && { towers })
  const leftText = ({ stats, attempt }) => {
    const left = attempt.duration - stats.current_day + (stats.upcoming ? 0 : 1)
    return language === 'en'
      ? `${left} ${left === 1 ? 'day' : 'days'} left`
      : `${plural(left, ['Остался', 'Осталось', 'Осталось'])} ${left} ${plural(left, ['день', 'дня', 'дней'])}`
  }
  return (
    <div className="tracking-page challenges-page">
      <Stage className="towers-stage" />
      <header className="page-header">
        <div>
          <h1>{t('Челленджи', 'Challenges')}</h1>
        </div>
        <Button variant="primary" onClick={() => setForm({})}>
          <Icon name="plus" />
          {t('Новый челлендж', 'New challenge')}
        </Button>
      </header>
      <div
        className="tracking-tabs"
        role="group"
        aria-label={t('Фильтр челленджей', 'Filter challenges')}
      >
        {[
          ['active', t('Активные', 'Active')],
          ['completed', t('Завершённые', 'Completed')],
          ['archived', t('Архив', 'Archived')],
        ].map(([key, label]) => (
          <button
            key={key}
            className={filter === key ? 'selected' : ''}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <div className="panel tracking-error" role="alert">
          <p>{error}</p>
          <Button variant="secondary" onClick={load}>
            {t('Повторить', 'Retry')}
          </Button>
        </div>
      ) : items === null ? (
        <LoadingState />
      ) : visible.length ? (
        <div className="challenge-grid">
          {visible.map((item) => (
            <Link
              href={`/app/challenges/${item.id}`}
              className="challenge-card panel"
              key={item.id}
              style={{ '--item-color': item.color }}
              onPointerEnter={() => highlight(item.id)}
              onPointerLeave={() => highlight(0)}
              onFocus={() => highlight(item.id)}
              onBlur={() => highlight(0)}
            >
              <div className="challenge-card-top">
                <span className="challenge-icon">{item.icon}</span>
                <span className="tracking-badge">
                  {item.stats.goal_completed
                    ? t('Цель выполнена', 'Goal achieved')
                    : item.stats.period_ended
                      ? t('Период завершён', 'Period ended')
                      : item.stats.upcoming
                        ? t('Скоро начнётся', 'Starts soon')
                        : `${t('День', 'Day')} ${item.stats.current_day} / ${item.attempt.duration}`}
                </span>
              </div>
              <h2>{item.title}</h2>
              {item.description && <p className="challenge-rule muted">{item.description}</p>}
              {matter && !item.stats.period_ended && !item.stats.goal_completed && (
                <p className="challenge-left">{leftText(item)}</p>
              )}
              <div className="challenge-card-progress">
                <strong>
                  {item.stats.successful_days}
                  <span> / {item.attempt.duration}</span>
                </strong>
                <span>{item.stats.percentage}%</span>
              </div>
              <div
                className="tracking-progress"
                role="progressbar"
                aria-label={t('Успешные дни', 'Successful days')}
                aria-valuenow={item.stats.percentage}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${item.stats.percentage}%` }} />
              </div>
              <div className="challenge-card-footer">
                <span>
                  {displayDate(item.attempt.start_date, language)} –{' '}
                  {displayDate(item.stats.end_date, language)}
                </span>
                <span>
                  {item.stats.current_streak} {t('в серии', 'in a row')}
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="challenges"
          title={
            filter === 'active'
              ? t('Активных челленджей нет', 'No active challenges')
              : t('Здесь пока пусто', 'Nothing here yet')
          }
          description={
            filter === 'active'
              ? t(
                  'Создайте свой или возьмите готовый ниже',
                  'Create your own or take a ready one below',
                )
              : t(
                  'Челленджи с этим статусом появятся здесь',
                  'Challenges with this status appear here',
                )
          }
        >
          <Button variant="secondary" onClick={() => setForm({})}>
            {t('Создать челлендж', 'Create challenge')}
          </Button>
        </EmptyState>
      )}
      <section className="challenge-templates">
        <div>
          <h2>{t('Готовые челленджи', 'Ready challenges')}</h2>
          <p className="muted">
            {t(
              'Срок и правила можно поменять перед стартом',
              'You can change the length and rules before you start',
            )}
          </p>
        </div>
        <div className="challenge-template-grid">
          {templates.map((template) => (
            <button
              key={template.title}
              className="challenge-template panel"
              onClick={() => setForm(template)}
            >
              <span className="challenge-template-icon">{template.icon}</span>
              <span>
                <strong>{template.title}</strong>
                <small>{t('Настроить челлендж', 'Customize challenge')} →</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      {form && (
        <ChallengeForm initial={form} onClose={() => setForm(null)} onSave={create} busy={busy} />
      )}
    </div>
  )
}
