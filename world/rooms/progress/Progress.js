'use client'
// The hall of fame: your guild rank gleams as an adventurer's metal plate on the pedestal,
// the year's activity glows in the stained glass window, and attributes hang on cloth banners.
import { useMemo, useState } from 'react'
import { addDays } from '@/lib/dates'
import { STAT_INFO, STATS } from '@/lib/quests'
import { useData } from '../../data/store'
import { count } from '../../data/words'
import { Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { statIcon } from '../../ui/TaskSheet'
import { Icon, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './progress.css'

const SHOTS = {
  hall: {
    focus: 0.96,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [680, 1344, 2000] },
  },
}
const RANKS = [
  { min: 0, prop: 'rank-1', ru: 'Жетон F · Новобранец', en: 'Rank F · Novice' },
  { min: 300, prop: 'rank-2', ru: 'Жетон E · Ученик', en: 'Rank E · Apprentice' },
  { min: 900, prop: 'rank-3', ru: 'Жетон D · Следопыт', en: 'Rank D · Scout' },
  { min: 1800, prop: 'rank-4', ru: 'Жетон C · Искатель', en: 'Rank C · Seeker' },
  { min: 3200, prop: 'rank-5', ru: 'Жетон B · Мастер', en: 'Rank B · Master' },
  { min: 5500, prop: 'rank-6', ru: 'Жетон A · Рыцарь', en: 'Rank A · Knight' },
  { min: 9000, prop: 'rank-7', ru: 'Жетон S · Архимаг', en: 'Rank S · Archmage' },
  { min: 15000, prop: 'rank-8', ru: 'Жетон SS · Легенда', en: 'Rank SS · Legend' },
]

function rankFor(xp) {
  let idx = 0
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].min) idx = i
  return { current: RANKS[idx], next: RANKS[idx + 1] ?? null }
}

export default function Progress() {
  useBed('hall')
  return (
    <Room shots={SHOTS} light={[0.5, 0.42]} className="fame">
      <Plate name="progress_hall">
        <Motes kind="gold" box={[550, 180, 2140, 1280]} near={[0.8, 1.3]} power={0.52} />
        <Light at={[1344, 680]} kind="steady" color={[1, 0.9, 0.65]} reach={1450} power={0.46} />
        <HallOfFame />
      </Plate>
    </Room>
  )
}

function HallOfFame() {
  const { t, lang, today, profile } = useWorld()
  const { data: board } = useData('/api/quests')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [pickedDay, setPickedDay] = useState(null)

  const xp = profile?.stats?.xp ?? 0
  const { current: rank, next } = rankFor(xp)
  const activityByDay = useMemo(() => new Map((board?.activity ?? []).map((a) => [a.day, a])), [board])

  // 26 weeks (182 days) of jewel stained-glass panes fitting the arched gothic window
  const panes = useMemo(() => {
    return Array.from({ length: 182 }, (_, i) => {
      const day = addDays(today, -(181 - i))
      const entry = activityByDay.get(day)
      const val = entry?.xp ?? 0
      const level = val >= 100 ? 4 : val >= 55 ? 3 : val >= 25 ? 2 : val > 0 ? 1 : 0
      return { day, xp: val, actions: entry?.actions ?? 0, level }
    })
  }, [today, activityByDay])

  const stats = board?.stats ?? {}

  return (
    <>
      {/* Stained-glass activity heatmap in the central cathedral window */}
      <Spot rect={[1024, 388, 1666, 998]} near={0.96} className="fame-glass" as="section" aria-label={t('Витраж активности', 'Activity stained glass')}>
        <div className="glass-grid">
          {panes.map((p) => (
            <button
              key={p.day}
              type="button"
              className="glass-pane"
              data-lvl={p.level}
              title={`${p.day}: ${p.xp} XP`}
              aria-label={`${p.day}: ${p.xp} XP`}
              onClick={() => {
                sound.play('chime')
                setPickedDay(p)
              }}
            />
          ))}
        </div>
        {pickedDay && (
          <p className="glass-readout">
            {pickedDay.day}: <b>{pickedDay.xp} XP</b> ({count(pickedDay.actions, t, ['дело', 'дела', 'дел'], ['action', 'actions'])})
          </p>
        )}
      </Spot>

      {/* Adventurer rank metal plate on the pedestal */}
      <Spot
        as="button"
        at={[1344, 1125]}
        size={[310, 380]}
        near={1.18}
        className="fame-rank"
        onClick={() => {
          sound.play('clasp')
          setHistoryOpen(true)
        }}
      >
        <Prop name={rank.prop} className="fame-rank-img" />
        <span className="fame-rank-info">
          <b>{t(rank.ru, rank.en)}</b>
          <small>
            {xp.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')} XP
            {next ? ` · ${t('до след.', 'next')} ${(next.min - xp).toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')}` : ''}
          </small>
        </span>
      </Spot>

      {/* Left cloth banner: 6 RPG attributes */}
      <Spot rect={[300, 320, 880, 1260]} near={1.12} className="fame-banner" as="section" aria-label={t('Характеристики', 'Attributes')}>
        <Prop name="ribbon-gold" className="fame-banner-bg" />
        <div className="fame-banner-body">
          <h2>{t('Путь авантюриста', 'Adventurer traits')}</h2>
          <ul className="fame-stats">
            {STATS.map((key) => {
              const s = stats[key] ?? { level: 1, xp: 0, progress: 0, needed: 100 }
              const pct = s.needed ? Math.min(100, Math.round((s.progress / s.needed) * 100)) : 100
              return (
                <li key={key}>
                  <Icon name={statIcon(key)} />
                  <div>
                    <span>
                      <b>{t(STAT_INFO[key].ru, STAT_INFO[key].en)}</b>
                      <small>Lv.{s.level}</small>
                    </span>
                    <i className="fame-bar">
                      <b style={{ width: `${pct}%` }} />
                    </i>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </Spot>

      {/* Right cloth banner: streaks & records */}
      <Spot rect={[1810, 320, 2390, 1260]} near={1.12} className="fame-banner" as="section" aria-label={t('Достижения', 'Records')}>
        <Prop name="ribbon-red" className="fame-banner-bg" />
        <div className="fame-banner-body">
          <h2>{t('Летопись славы', 'Chronicle records')}</h2>
          <dl className="fame-records">
            <div>
              <dt>{t('Текущая серия', 'Active streak')}</dt>
              <dd>{count(board?.streak ?? 0, t, ['день', 'дня', 'дней'], ['day', 'days'])}</dd>
            </div>
            <div>
              <dt>{t('Лучшая серия', 'Best streak')}</dt>
              <dd>{count(board?.best_streak ?? 0, t, ['день', 'дня', 'дней'], ['day', 'days'])}</dd>
            </div>
            <div>
              <dt>{t('Выполнено дел', 'Tasks done')}</dt>
              <dd>{board?.totals?.tasks ?? profile?.stats?.completedTasks ?? 0}</dd>
            </div>
            <div>
              <dt>{t('Квестов гильдии', 'Guild quests')}</dt>
              <dd>{board?.totals?.quests ?? 0}</dd>
            </div>
            <div>
              <dt>{t('Дней комбо', 'Combo days')}</dt>
              <dd>{board?.totals?.combos ?? 0}</dd>
            </div>
          </dl>
        </div>
      </Spot>

      {historyOpen && (
        <Sheet title={t('Последние подвиги', 'Recent deeds')} closeLabel={t('Закрыть', 'Close')} kind={1} size="l" onClose={() => setHistoryOpen(false)}>
          <ul className="fame-history">
            {(board?.history ?? []).slice(0, 30).map((h) => (
              <li key={h.id}>
                <Icon name={statIcon(h.stat)} />
                <b>{h.title}</b>
                <small>{h.completed_day}</small>
              </li>
            ))}
            {!(board?.history ?? []).length && <li>{t('Завершите первое дело, и оно появится в летописи.', 'Finish your first deed to record it here.')}</li>}
          </ul>
        </Sheet>
      )}
    </>
  )
}
