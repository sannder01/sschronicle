'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { api } from '@/lib/client'
import { addDays, displayDate } from '@/lib/dates'
import { DAILY_COMBO_XP, STATS, STAT_INFO, XP_BY_PRIORITY, renderQuest } from '@/lib/quests'
import { useApp } from '../AppContext'
import { useTasks } from '../tasks/TasksContext'
import { Stage, useMatterData } from '../matter/store'
import { useMotionOff } from '../motion'
import Icon from '../Icon'
import { plural } from '../plural'
import { LoadingState, ErrorState, Select } from '../ui'
import RankRelic from './RankRelic'
import StatRadar from './StatRadar'
import ActivityHeatmap from './ActivityHeatmap'
import { RANKS, bestRank, rankFor } from './ranks'
import './progress.css'

const PRIORITY = {
  low: ['Легко', 'Easy'],
  medium: ['Средне', 'Medium'],
  high: ['Сложно', 'Hard'],
}
const KINDS = {
  quests: ['Задания дня', 'Daily quests'],
  tasks: ['Задачи', 'Tasks'],
  habits: ['Привычки', 'Habits'],
  challenges: ['Челленджи', 'Challenges'],
  learning: ['Обучение', 'Learning'],
  combo: ['Комбо дня', 'Daily combo'],
}

function RerollIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7" />
    </svg>
  )
}

function StatChip({ stat, t }) {
  const info = STAT_INFO[stat]
  return (
    <span className={`stat-chip stat-${stat}`}>
      <span aria-hidden="true">{info.icon}</span>
      {t(info.ru, info.en)}
    </span>
  )
}

/** One task on the progress page: a daily quest or any task from Tasks. */
function QuestCard({ quest, language, t, busy, weak, canReroll, onToggle, onReroll, onStat }) {
  const why = renderQuest(quest, language).why
  const done = quest.completed
  return (
    <article className={`quest-card${done ? ' done' : ''}`}>
      <button
        type="button"
        className="quest-check"
        aria-pressed={done}
        aria-label={`${done ? t('Отменить выполнение', 'Mark as not done') : t('Выполнено', 'Mark as done')}: ${quest.title}`}
        disabled={busy}
        onClick={() => onToggle(quest)}
      >
        <Icon name="check" />
      </button>
      <div className="quest-body">
        <div className="quest-meta">
          {onStat ? (
            <Select
              className="stat-select"
              value={quest.stat || ''}
              disabled={busy}
              onChange={(stat) => onStat(quest, stat)}
              aria-label={`${t('Что качает', 'What it trains')}: ${quest.title}`}
              options={[
                { value: '', label: t('Дисциплина · по умолчанию', 'Discipline · default') },
                ...STATS.map((stat) => ({
                  value: stat,
                  label: `${STAT_INFO[stat].icon} ${t(STAT_INFO[stat].ru, STAT_INFO[stat].en)}`,
                })),
              ]}
            />
          ) : (
            <StatChip stat={quest.stat || 'discipline'} t={t} />
          )}
          {weak && <span className="quest-tag">{t('Слабое место', 'Weak spot')}</span>}
          <span className="quest-xp">
            +{XP_BY_PRIORITY[quest.priority] ?? XP_BY_PRIORITY.medium} XP
          </span>
        </div>
        <h3>{quest.title}</h3>
        {why && <p className="muted">{why}</p>}
      </div>
      <div className="quest-actions">
        {onReroll && !done && (
          <button
            type="button"
            className="icon-button"
            disabled={busy || !canReroll}
            onClick={() => onReroll(quest)}
            title={
              canReroll
                ? t('Заменить задание (раз в день)', 'Swap this quest (once a day)')
                : t('Замена на сегодня уже использована', 'You already swapped one today')
            }
            aria-label={t('Заменить задание', 'Swap quest')}
          >
            <RerollIcon />
          </button>
        )}
      </div>
    </article>
  )
}

function CustomQuestForm({ onAdd, t }) {
  const [title, setTitle] = useState(''),
    [stat, setStat] = useState('intellect'),
    [priority, setPriority] = useState('medium'),
    [saving, setSaving] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    const ok = await onAdd({ title: title.trim(), stat, priority })
    setSaving(false)
    if (ok) setTitle('')
  }
  return (
    <form className="custom-quest-form" onSubmit={submit}>
      <input
        className="input"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t(
          'Новая задача, например «Прочитать 30 страниц»',
          'New task, e.g. “Read 30 pages”',
        )}
        aria-label={t('Название задачи', 'Task title')}
      />
      <div className="stat-picker" role="radiogroup" aria-label={t('Что качает', 'What it trains')}>
        {STATS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={stat === s}
            className={`stat-option stat-${s}${stat === s ? ' selected' : ''}`}
            onClick={() => setStat(s)}
          >
            <span aria-hidden="true">{STAT_INFO[s].icon}</span>
            {t(STAT_INFO[s].ru, STAT_INFO[s].en)}
          </button>
        ))}
      </div>
      <div className="custom-quest-row">
        <div className="segmented" role="radiogroup" aria-label={t('Сложность', 'Difficulty')}>
          {Object.entries(PRIORITY).map(([key, [ru, en]]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={priority === key}
              className={priority === key ? 'selected' : ''}
              onClick={() => setPriority(key)}
            >
              {t(ru, en)} · {XP_BY_PRIORITY[key]}
            </button>
          ))}
        </div>
        <button type="submit" className="button button-primary" disabled={saving || !title.trim()}>
          <Icon name="plus" />
          {t('Добавить', 'Add')}
        </button>
      </div>
    </form>
  )
}

export default function ProgressPage() {
  const { profile, profileError, refreshProfile, t, language, style } = useApp()
  const { setDailyQuests } = useTasks()
  const motionOff = useMotionOff()
  const [board, setBoard] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(null),
    [selected, setSelected] = useState(null),
    [preview, setPreview] = useState(null),
    [learning, setLearning] = useState(null),
    [levelUp, setLevelUp] = useState(false)
  const lastRank = useRef(null)
  const num = useCallback(
    (n) => new Intl.NumberFormat(language === 'en' ? 'en-US' : 'ru-RU').format(n),
    [language],
  )

  const load = useCallback(async () => {
    try {
      setBoard(await api('/api/quests'))
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])
  useEffect(() => {
    refreshProfile()
    load()
    api('/api/learning/summary')
      .then(setLearning)
      .catch(() => setLearning(null))
  }, [refreshProfile, load])

  // the rank is the season's; all-time XP and opened relics stay
  const season = board?.season.current,
    past = board?.season.past || [],
    total = profile?.stats.xp ?? 0,
    xp = season?.xp ?? 0
  const { index, rank, progress } = rankFor(xp)
  const best = bestRank([xp, ...past.map((item) => item.xp)], total)
  // in matter the relic is a medal: the season's own puts itself together, others are whole or not
  const matter = style === 'matter',
    shownIndex = preview === null ? index : preview
  useMatterData(
    'progress',
    season && {
      letter: RANKS[shownIndex].letter,
      share: shownIndex === index ? Math.round(progress * 100) / 100 : shownIndex > best ? 0.02 : 1,
    },
  )
  useEffect(() => {
    if (!season) return
    if (lastRank.current !== null && index > lastRank.current) {
      setLevelUp(true)
      setPreview(null)
      toast.success(t('Новый ранг!', 'New rank!'), {
        description: `${rank.letter} · ${t(rank.ru, rank.en)}`,
      })
      const timer = setTimeout(() => setLevelUp(false), 2600)
      lastRank.current = index
      return () => clearTimeout(timer)
    }
    lastRank.current = index
  }, [season, index, rank, t])

  const run = useCallback(
    async (id, work) => {
      setBusy(id)
      try {
        const result = await work()
        await Promise.all([load(), refreshProfile()])
        return result ?? true
      } catch (e) {
        toast.error(e.message || t('Не получилось', 'Something went wrong'))
        return false
      } finally {
        setBusy(null)
      }
    },
    [load, refreshProfile, t],
  )

  const toggle = (task) =>
    run(task.id, async () => {
      const completed = !task.completed
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { completed } })
      if (!completed) return
      const stat = STAT_INFO[task.stat || 'discipline']
      toast(`+${XP_BY_PRIORITY[task.priority] ?? XP_BY_PRIORITY.medium} XP`, {
        description: t(stat.ru, stat.en),
      })
      if (
        task.quest_slot != null &&
        board.daily.length >= 3 &&
        board.daily.every((q) => q.id === task.id || q.completed)
      ) {
        toast.success(t('Комбо дня!', 'Daily combo!'), {
          description: t(
            `Все задания дня выполнены: +${DAILY_COMBO_XP} к Дисциплине`,
            `All daily quests done: +${DAILY_COMBO_XP} Discipline`,
          ),
        })
      }
    })
  const reroll = (quest) =>
    run(quest.id, () => api(`/api/quests/${quest.id}/reroll`, { method: 'POST' }))
  const setStat = (task, stat) =>
    run(task.id, () =>
      api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { stat: stat || null } }),
    )
  const add = (input) => run('new', () => api('/api/tasks', { method: 'POST', body: input }))

  const today = board?.today
  const day = selected || today
  const dayEntry = useMemo(
    () => board?.activity.find((d) => d.day === day) || { day, xp: 0, actions: 0, kinds: {} },
    [board, day],
  )
  const dayQuests = useMemo(
    () => board?.history.filter((q) => q.completed_day === day) || [],
    [board, day],
  )
  const fortnight = useMemo(() => {
    if (!board) return []
    const map = new Map(board.activity.map((d) => [d.day, d.xp]))
    return Array.from({ length: 14 }, (_, i) => {
      const d = addDays(board.today, i - 13)
      return { day: d, xp: map.get(d) || 0 }
    })
  }, [board])

  if (!profile)
    return profileError ? (
      <ErrorState error={profileError} onRetry={refreshProfile} t={t} />
    ) : (
      <LoadingState />
    )

  const shown = preview === null ? rank : RANKS[preview]
  const todayXp = board?.activity.find((d) => d.day === today)?.xp || 0
  const dailyDone = board ? board.daily.filter((q) => q.completed).length : 0
  const maxBar = Math.max(30, ...fortnight.map((d) => d.xp))

  return (
    <div className="page progress-page">
      <header className="page-header">
        <div>
          <h1>{t('Прокачка', 'Level up')}</h1>
        </div>
      </header>

      {season && (
        <section
          className={`panel progress-hero${levelUp ? ' level-up' : ''}`}
          style={{ '--glow': shown.glow }}
        >
          {matter ? (
            <Stage className="medal-stage" />
          ) : (
            <RankRelic
              rank={shown}
              motionOff={motionOff}
              still={style === 'plain'}
              label={`${t('Реликвия ранга', 'Rank relic')} ${shown.letter}: ${t(shown.relicRu, shown.relicEn)}`}
            />
          )}
          <div className="hero-info">
            {preview !== null && preview !== index ? (
              <>
                <p className="eyebrow">
                  {t('Предпросмотр', 'Preview')} · {t('РАНГ', 'RANK')} {shown.letter}
                </p>
                <h2>{t(shown.ru, shown.en)}</h2>
                <p className="muted">
                  {t(shown.relicRu, shown.relicEn)} ·{' '}
                  {preview > best
                    ? `${t('откроется на', 'unlocks at')} ${num(shown.min)} XP ${t('за сезон', 'in a season')}`
                    : t('открыта', 'unlocked')}
                </p>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setPreview(null)}
                >
                  {t('Вернуться к своему рангу', 'Back to my rank')}
                </button>
              </>
            ) : (
              <>
                <p className="eyebrow">
                  {t(season.ru, season.en)} · {t('РАНГ', 'RANK')} {rank.letter}
                </p>
                <h2>{t(rank.ru, rank.en)}</h2>
                <p className="hero-xp">
                  <strong>{num(xp)}</strong> XP {t('за сезон', 'this season')}
                </p>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuenow={Math.round(progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t('Прогресс ранга', 'Rank progress')}
                >
                  <div style={{ width: progress * 100 + '%' }} />
                </div>
                <small className="muted">
                  {rank.max === Infinity
                    ? t('Высший ранг достигнут', 'Highest rank reached')
                    : `${num(rank.max - xp)} XP ${t('до ранга', 'to rank')} ${RANKS[index + 1].letter}`}{' '}
                  ·{' '}
                  {season.days_left > 0
                    ? `${t('до конца сезона', 'season ends in')} ${season.days_left} ${t('дн.', 'd')}`
                    : t('последний день сезона', 'last day of the season')}
                </small>
                {board && (
                  <dl className="hero-stats">
                    <div>
                      <dt>{t('Серия', 'Streak')}</dt>
                      <dd>
                        {board.streak} {t('дн.', 'd')}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('Сегодня', 'Today')}</dt>
                      <dd>+{todayXp} XP</dd>
                    </div>
                    <div>
                      <dt>{t('За всё время', 'All time')}</dt>
                      <dd>{num(total)} XP</dd>
                    </div>
                    <div>
                      <dt>{t('Лучшая серия', 'Best streak')}</dt>
                      <dd>
                        {board.best_streak} {t('дн.', 'd')}
                      </dd>
                    </div>
                  </dl>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {error && !board && <ErrorState error={error} onRetry={load} t={t} />}
      {!board && !error && <LoadingState rows={3} />}

      {board && (
        <>
          {!board.daily_enabled && (
            <section className="progress-section">
              <div className="section-head">
                <div>
                  <h2>{t('Задания дня', 'Daily quests')}</h2>
                  <p className="muted">
                    {t(
                      'Отключены: Chronicle не добавляет свои задания',
                      'Off: Chronicle does not add its own quests',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="button button-ghost"
                  disabled={busy === 'daily'}
                  onClick={() => run('daily', () => setDailyQuests(true))}
                >
                  {t('Включить', 'Turn on')}
                </button>
              </div>
            </section>
          )}
          {board.daily_enabled && (
            <section className="progress-section">
              <div className="section-head">
                <div>
                  <h2>{t('Задания дня', 'Daily quests')}</h2>
                  <p className="muted">
                    {t(
                      'Новые каждый день, и они же лежат в «Задачах». Первое всегда на самую слабую характеристику.',
                      'New every day, and they are in Tasks too. The first one always trains your weakest stat.',
                    )}
                  </p>
                </div>
                <div
                  className={`combo-meter${dailyDone === board.daily.length ? ' full' : ''}`}
                  aria-label={t(
                    `Выполнено ${dailyDone} из ${board.daily.length}`,
                    `${dailyDone} of ${board.daily.length} done`,
                  )}
                >
                  {board.daily.map((q) => (
                    <i key={q.id} className={q.completed ? 'on' : ''} />
                  ))}
                  <span>
                    {dailyDone === board.daily.length
                      ? t(`Комбо +${DAILY_COMBO_XP}`, `Combo +${DAILY_COMBO_XP}`)
                      : `${dailyDone}/${board.daily.length}`}
                  </span>
                </div>
              </div>
              <div className="quest-list">
                {board.daily.map((quest) => (
                  <QuestCard
                    key={quest.id}
                    quest={quest}
                    language={language}
                    t={t}
                    weak={quest.quest_slot === 0}
                    busy={busy === quest.id}
                    canReroll={board.rerolls_left > 0}
                    onToggle={toggle}
                    onReroll={reroll}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="progress-section">
            <div className="section-head">
              <div>
                <h2>{t('Задачи', 'Tasks')}</h2>
                <p className="muted">
                  {t(
                    'Те же задачи, что в разделе «Задачи». Выбери, что качает каждая, без выбора идёт в Дисциплину.',
                    'The same tasks as in Tasks. Pick what each one trains; without a pick it goes to Discipline.',
                  )}
                </p>
              </div>
              <Link href="/app/tasks" className="button button-ghost">
                {t('Все задачи', 'All tasks')}
                {board.open_tasks > 0 && <span className="muted"> · {num(board.open_tasks)}</span>}
              </Link>
            </div>
            <div className="panel custom-quests">
              <CustomQuestForm onAdd={add} t={t} />
              {board.tasks.length > 0 ? (
                <div className="quest-list compact">
                  {board.tasks.map((task) => (
                    <QuestCard
                      key={task.id}
                      quest={task}
                      language={language}
                      t={t}
                      busy={busy === task.id}
                      onToggle={toggle}
                      onStat={setStat}
                    />
                  ))}
                </div>
              ) : (
                <p className="muted">
                  {t('Открытых задач нет. Добавь первую выше.', 'No open tasks. Add one above.')}
                </p>
              )}
            </div>
          </section>

          <section className="progress-section">
            <div className="section-head">
              <div>
                <h2>{t('Характеристики', 'Stats')}</h2>
                <p className="muted">
                  {t(
                    'Уровень растёт всё медленнее: 50, 100, 150 XP… Важна регулярность.',
                    'Each level takes a little longer: 50, 100, 150 XP… Consistency wins.',
                  )}
                </p>
              </div>
            </div>
            <div className="panel stats-panel">
              <StatRadar stats={board.stats} t={t} />
              <ul className="stat-list">
                {STATS.map((s) => {
                  const st = board.stats[s]
                  return (
                    <li key={s}>
                      <div className="stat-row">
                        <StatChip stat={s} t={t} />
                        <span className="stat-level">
                          {t('Ур.', 'Lv')} {st.level}
                        </span>
                      </div>
                      <div className="stat-bar" aria-hidden="true">
                        <div style={{ width: st.progress * 100 + '%' }} />
                      </div>
                      <small className="muted">
                        {num(st.xp)} / {num(st.next)} XP
                      </small>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          <section className="progress-section">
            <div className="section-head">
              <div>
                <h2>{t('Прогресс по дням', 'Progress by day')}</h2>
                <p className="muted">
                  {t(
                    'Всё, что ты сделал в Chronicle: задания, задачи, привычки, челленджи и обучение.',
                    'Everything you did in Chronicle: quests, tasks, habits, challenges and learning.',
                  )}
                </p>
              </div>
            </div>
            <div className="panel days-panel">
              <ActivityHeatmap
                activity={board.activity}
                today={board.today}
                selected={day}
                onSelect={setSelected}
                language={language}
                t={t}
              />
              <div className="days-split">
                <div className="fortnight">
                  <h3>{t('Последние 14 дней', 'Last 14 days')}</h3>
                  <div className="bars">
                    {fortnight.map((d) => (
                      <button
                        key={d.day}
                        type="button"
                        className={`bar${d.day === day ? ' selected' : ''}`}
                        onClick={() => setSelected(d.day)}
                        aria-label={`${displayDate(d.day, language)}: ${d.xp} XP`}
                      >
                        <span
                          className="bar-fill"
                          style={{ height: Math.max(3, (d.xp / maxBar) * 100) + '%' }}
                        />
                        <span className="bar-day">{Number(d.day.slice(8))}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="day-detail" aria-live="polite">
                  <p className="eyebrow">
                    {day === board.today
                      ? t('Сегодня', 'Today')
                      : displayDate(day, language, { weekday: 'long' })}
                  </p>
                  <h3>
                    {dayEntry.xp} XP{' '}
                    <span className="muted">
                      · {dayEntry.actions}{' '}
                      {t(
                        plural(dayEntry.actions, ['действие', 'действия', 'действий']),
                        dayEntry.actions === 1 ? 'action' : 'actions',
                      )}
                    </span>
                  </h3>
                  {Object.keys(dayEntry.kinds).length > 0 ? (
                    <ul className="kind-list">
                      {Object.entries(dayEntry.kinds).map(([kind, value]) => (
                        <li key={kind}>
                          <span>{t(...KINDS[kind])}</span>
                          <strong>+{value}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">
                      {t('В этот день пусто. Бывает.', 'Nothing that day. It happens.')}
                    </p>
                  )}
                  {dayQuests.length > 0 && (
                    <ul className="day-quests">
                      {dayQuests.map((q) => (
                        <li key={q.id}>
                          <span
                            className={`dot stat-${q.stat || 'discipline'}`}
                            aria-hidden="true"
                          />
                          {q.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      <section className="progress-section">
        <div className="section-head">
          <div>
            <h2>{t('Ранги и реликвии', 'Ranks and relics')}</h2>
            <p className="muted">
              {style === 'plain'
                ? t(
                    'Ранг считается за сезон и с новым начинается сначала, а открытые реликвии остаются.',
                    'The rank is for one season and starts over with the next, while opened relics stay.',
                  )
                : t(
                    'Ранг считается за сезон и с новым начинается сначала, а открытые реликвии остаются. Нажми на любую, чтобы рассмотреть её в 3D.',
                    'The rank is for one season and starts over with the next, while opened relics stay. Tap any to see it in 3D.',
                  )}
            </p>
          </div>
        </div>
        <div className="relic-grid">
          {RANKS.map((r, i) => {
            const locked = i > best
            return (
              <button
                key={r.letter}
                type="button"
                className={`panel relic-card${i === index ? ' current' : ''}${locked ? ' locked' : ''}${preview === i ? ' previewing' : ''}`}
                style={{ '--glow': r.glow }}
                onClick={() => {
                  setPreview(i === index ? null : i)
                  window.scrollTo({ top: 0, behavior: motionOff ? 'auto' : 'smooth' })
                }}
              >
                {style !== 'plain' && !matter && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/ranks/${r.slug}.webp`}
                    alt=""
                    width={160}
                    height={160}
                    loading="lazy"
                  />
                )}
                <strong>{r.letter}</strong>
                <span className="relic-name">{t(r.ru, r.en)}</span>
                <small>
                  {i === index
                    ? t('Твой ранг', 'Your rank')
                    : locked
                      ? `${num(r.min)} XP`
                      : t('Открыта', 'Unlocked')}
                </small>
              </button>
            )
          })}
        </div>
        {past.length > 0 && (
          <div className="panel season-list">
            <h3>{t('Прошлые сезоны', 'Past seasons')}</h3>
            <ul>
              {past.map((item) => {
                const reached = rankFor(item.xp).rank
                return (
                  <li key={item.id}>
                    <span>{t(item.ru, item.en)}</span>
                    <span className="muted">
                      {t('Ранг', 'Rank')} {reached.letter} · {t(reached.ru, reached.en)}
                    </span>
                    <strong>{num(item.xp)} XP</strong>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </section>

      {learning && learning.nodes > 0 && (
        <section className="panel progress-learning">
          <div>
            <p className="eyebrow">{t('Обучение', 'Learning')}</p>
            <h3>
              {learning.percent}% {t('тем освоено', 'of topics mastered')}
            </h3>
            <p className="muted">
              {learning.mastered}/{learning.nodes} {t('тем', 'topics')} · {learning.maps}{' '}
              {t('карт', 'maps')} · {learning.xp} XP
            </p>
            <div className="progress-track" aria-hidden="true">
              <div style={{ width: learning.percent + '%' }} />
            </div>
          </div>
          <Link className="button button-secondary" href="/app/learning">
            {t('К картам', 'Open maps')}
          </Link>
        </section>
      )}

      <section className="panel progress-explanation">
        <h3>{t('Как это считается', 'How it adds up')}</h3>
        <p>
          {t(
            `Любая задача: лёгкая ${XP_BY_PRIORITY.low}, средняя ${XP_BY_PRIORITY.medium}, сложная ${XP_BY_PRIORITY.high} XP, и всё идёт в её характеристику (без выбора в Дисциплину). Задания дня тоже задачи, просто их подбирает Chronicle. Все три за день: ещё +${DAILY_COMBO_XP} к Дисциплине. Одно задание дня можно заменить раз в день, а невыполненные исчезают на следующий день.`,
            `Any task gives ${XP_BY_PRIORITY.low} / ${XP_BY_PRIORITY.medium} / ${XP_BY_PRIORITY.high} XP by difficulty, all of it to its stat (Discipline when none is picked). Daily quests are tasks too, Chronicle just picks them. All three in one day add +${DAILY_COMBO_XP} Discipline. You can swap one daily quest a day, and unfinished ones disappear the next day.`,
          )}
        </p>
        <p>
          {t(
            'Привычки (15) и успешные дни челленджей (20) качают Дисциплину. Освоенная тема в карте обучения (30) качает Интеллект. Всё это вместе даёт XP и ранг сезона. Отмена отметки уменьшает XP.',
            'Habits (15) and successful challenge days (20) train Discipline. A mastered learning topic (30) trains Intellect. Together they make your XP and the rank of the season. Undoing a check reduces XP.',
          )}
        </p>
      </section>
    </div>
  )
}
