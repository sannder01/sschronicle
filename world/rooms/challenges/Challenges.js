'use client'
// The labyrinth: every challenge is a dungeon descent, one painted biome floor per day.
// Light the torch on each floor and carve your note into the stone panel.
import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, daysBetween, displayDate } from '@/lib/dates'
import { canMarkChallengeDate } from '@/lib/challenges'
import { useData, useStore } from '../../data/store'
import { count } from '../../data/words'
import { useBack } from '../../ui/back'
import { useRouter } from '../../ui/router'
import { Flames, Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Choice, Field, Icon, Line, Paper, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './challenges.css'

const BIOMES = [
  { key: 'floor_moss', torch: [853, 620], panel: [1096, 460, 1592, 1020], motes: 'dust' },
  { key: 'floor_water', torch: [991, 665], panel: [1112, 570, 1586, 895], motes: 'mist' },
  { key: 'floor_crystal', torch: [974, 675], panel: [1086, 580, 1605, 930], motes: 'magic' },
  { key: 'floor_ember', torch: [874, 645], panel: [1020, 560, 1670, 950], motes: 'embers' },
  { key: 'floor_treasure', torch: [900, 640], panel: [1072, 570, 1618, 920], motes: 'gold' },
]
const FLOOR_SHOT = {
  focus: 1.0,
  ms: 820,
  door: { hall: [1123, 484, 1583, 1129] },
  phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [760, 1344, 1920] },
}
const SHOTS = {
  hall: {
    plate: 'hall',
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [680, 1344, 2000] },
  },
  ...Object.fromEntries(BIOMES.map((b) => [b.key, { ...FLOOR_SHOT, plate: b.key }])),
}
const COLORS = ['#d96b38', '#4f7fb5', '#4e8a5c', '#8258a8', '#c44536', '#c99a4a']
const ICONS = ['flame', 'book', 'run', 'apple', 'water', 'sleep', 'sword', 'star']

function biomeFor(dayIndex, total) {
  if (dayIndex >= total - 1) return BIOMES[4]
  return BIOMES[Math.min(3, Math.floor(dayIndex / 7))]
}

export default function Challenges() {
  const router = useRouter()
  const matchId = /^\/app\/challenges\/(\d+)/.exec(router.path)?.[1] ?? null
  useBed('cave')
  return (
    <Room shots={SHOTS} start={matchId ? 'floor_moss' : 'hall'} light={[0.5, 0.52]} className="labyrinth">
      <Labyrinth initialId={matchId ? Number(matchId) : null} />
    </Room>
  )
}

function Labyrinth({ initialId }) {
  const { t, today, lang, api, say, ask } = useWorld()
  const router = useRouter()
  const store = useStore()
  const { shot, go } = useRoom()
  const { data: list, load: reloadList } = useData('/api/challenges')
  const [activeId, setActiveId] = useState(initialId)
  const [dayIdx, setDayIdx] = useState(0)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const handledNew = useRef(false)

  const detailUrl = activeId ? `/api/challenges/${activeId}` : null
  const { data: detail, load: reloadDetail } = useData(detailUrl)

  const pathId = /^\/app\/challenges\/(\d+)/.exec(router.path)?.[1] ?? null
  const inFloor = !!pathId

  const visibleList = useMemo(() => (list ?? []).filter((c) => (showArchived ? !!c.archived_at : !c.archived_at)), [list, showArchived])
  const selectedPreview = useMemo(() => visibleList.find((c) => c.id === activeId) ?? visibleList[0] ?? null, [visibleList, activeId])

  const attempt = detail?.attempt
  const duration = attempt?.duration ?? 30
  const entriesByDate = useMemo(() => new Map((detail?.entries ?? []).map((e) => [e.entry_date, e])), [detail])

  // default to today's floor when opening a challenge
  useEffect(() => {
    if (!attempt) return
    const offset = daysBetween(attempt.start_date, today)
    setDayIdx(Math.max(0, Math.min(duration - 1, offset)))
  }, [attempt?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const currentDate = attempt ? addDays(attempt.start_date, dayIdx) : today
  const currentEntry = entriesByDate.get(currentDate)
  const canMark = attempt ? canMarkChallengeDate(attempt, currentDate) && !detail?.challenge?.archived_at : false
  const biome = biomeFor(dayIdx, duration)

  useEffect(() => {
    if (pathId) {
      setActiveId(Number(pathId))
      if (shot !== biome.key) go(biome.key)
    } else if (shot !== 'hall') {
      go('hall')
    }
  }, [pathId, biome.key, shot, go])

  useEffect(() => {
    if (router.params.get('new') && !handledNew.current) {
      handledNew.current = true
      setCreating(true)
    }
  }, [router.params])

  useBack(inFloor, t('Выйти из лабиринта', 'Leave labyrinth'), () => router.go('/app/challenges'))

  useEffect(() => {
    setNoteDraft(currentEntry?.note ?? '')
  }, [currentDate, currentEntry?.note])

  const markDay = async (status, note = noteDraft) => {
    if (!detail || !attempt || !canMark) return
    setSaving(true)
    try {
      await api(`/api/challenges/${detail.challenge.id}/entries`, {
        method: 'PUT',
        body: { attempt_id: attempt.id, date: currentDate, status, note },
      })
      sound.play(status === 'success' ? 'flame' : 'stone')
      store.refresh('/api/challenges', '/api/hub', '/api/quests')
      await reloadDetail()
      reloadList()
    } catch {
      say({ text: t('Не удалось сохранить день', 'Could not save day'), tone: 'bad' })
    } finally {
      setSaving(false)
    }
  }

  const restart = async () => {
    if (!detail || !attempt) return
    const yes = await ask({ title: t('Начать новую попытку?', 'Start a new attempt?'), text: t('Прошлая попытка сохранится в истории, а лабиринт начнётся с первого этажа.', 'The past attempt stays in history and the labyrinth begins on floor 1.'), yes: t('Начать заново', 'Restart'), no: t('Отмена', 'Cancel') })
    if (!yes) return
    try {
      await api(`/api/challenges/${detail.challenge.id}/restart`, {
        method: 'POST',
        body: { previous_attempt_id: attempt.id, start_date: today, duration },
      })
      sound.play('whoosh')
      store.refresh('/api/challenges', '/api/hub')
      await reloadDetail()
      reloadList()
      setDayIdx(0)
      say(t('Новая попытка начата', 'New attempt started'))
    } catch {
      say({ text: t('Не удалось перезапустить челлендж', 'Could not restart challenge'), tone: 'bad' })
    }
  }

  const toggleArchive = async () => {
    if (!detail) return
    const archived = !detail.challenge.archived_at
    await api(`/api/challenges/${detail.challenge.id}`, { method: 'PATCH', body: { archived } })
    store.refresh('/api/challenges', '/api/hub')
    await reloadDetail()
    reloadList()
    say(archived ? t('Убрано в архив', 'Moved to archive') : t('Возвращено из архива', 'Restored from archive'))
  }

  const remove = async () => {
    if (!detail) return
    const yes = await ask({ title: t('Удалить челлендж?', 'Delete challenge?'), text: t('Все попытки и записи этажей исчезнут навсегда.', 'All attempts and floor records will be permanently deleted.'), yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
    if (!yes) return
    await api(`/api/challenges/${detail.challenge.id}`, { method: 'DELETE' })
    setActiveId(null)
    store.refresh('/api/hub')
    reloadList()
    say(t('Челлендж удалён', 'Challenge deleted'))
    router.go('/app/challenges')
  }

  const lit = currentEntry?.status === 'success'

  return (
    <>
      <Plate id="hall" name="challenges_hall">
        <Motes kind="embers" box={[600, 720, 2100, 1250]} near={[0.9, 1.3]} count={22} />
        <Flames list={[{ at: [880, 820], size: [40, 88], near: 1.1 }, { at: [1808, 820], size: [40, 88], near: 1.1 }]} heat={1} tint="fire" halo={2.4} />
        <Light at={[880, 820]} kind="fire" color={[1, 0.56, 0.2]} reach={950} power={0.62} />
        <Light at={[1808, 820]} kind="fire" color={[1, 0.56, 0.2]} reach={950} power={0.62} />

        {/* Stone plaque above arch */}
        <Spot rect={[1090, 350, 1598, 495]} near={1.0} className="lab-plaque">
          <h1>{selectedPreview ? selectedPreview.title : t('Лабиринт челленджей', 'Labyrinth of challenges')}</h1>
          {selectedPreview && (
            <p>
              {selectedPreview.stats?.successful_days ?? 0} / {selectedPreview.attempt?.duration ?? 30} · {t('серия', 'streak')} {selectedPreview.stats?.current_streak ?? 0}
            </p>
          )}
        </Spot>

        {/* The central archway descends into the selected challenge */}
        {selectedPreview ? (
          <Hot
            label={t('Спуститься в лабиринт', 'Descend into labyrinth')}
            hint={selectedPreview.title}
            rect={[1123, 484, 1583, 1129]}
            glow={[1353, 820]}
            color={[1, 0.7, 0.3]}
            ribbon="top"
            onPress={() => {
              sound.play('stone')
              router.go(`/app/challenges/${selectedPreview.id}`)
            }}
          />
        ) : (
          <Hot
            label={t('Высечь новый вход', 'Carve a new challenge')}
            rect={[1123, 484, 1583, 1129]}
            ribbon="top"
            onPress={() => setCreating(true)}
          />
        )}

        {/* List of challenges along the stone hall */}
        <Spot rect={[300, 1140, 2388, 1445]} near={1.25} className="lab-shelf">
          <div className="lab-tabs">
            {visibleList.map((c) => (
              <button
                key={c.id}
                type="button"
                className="lab-card"
                data-on={selectedPreview?.id === c.id || undefined}
                style={{ '--own': c.color }}
                onClick={() => {
                  sound.play('step')
                  setActiveId(c.id)
                }}
                onDoubleClick={() => router.go(`/app/challenges/${c.id}`)}
              >
                <Icon name={ICONS.includes(c.icon) ? c.icon : 'flame'} />
                <span>
                  <b>{c.title}</b>
                  <small>
                    {c.stats?.successful_days ?? 0}/{c.attempt?.duration ?? 30} · {c.stats?.percentage ?? 0}%
                  </small>
                </span>
              </button>
            ))}
            <button type="button" className="lab-card lab-add" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              <b>{t('Новый челлендж', 'New challenge')}</b>
            </button>
            <button type="button" className="lab-card lab-arch-toggle" onClick={() => setShowArchived((v) => !v)}>
              <Icon name="archive" />
              <b>{showArchived ? t('Активные', 'Active') : t('Архив', 'Archive')}</b>
            </button>
          </div>
        </Spot>
      </Plate>

      {/* All 5 biome floor plates mounted statically so switching biomes loads and crossfades cleanly */}
      {BIOMES.map((b) => (
        <Plate key={b.key} id={b.key} name={b.key}>
          <Motes kind={b.motes} box={[350, 150, 2350, 1360]} near={[0.8, 1.3]} power={0.55} />
          <Flames list={[{ at: [b.torch[0], b.torch[1] - 58], size: [36, 86], near: 1.05 }]} heat={lit && biome.key === b.key ? 1 : 0} tint="fire" halo={2.6} />
          <Light at={b.torch} kind="fire" color={[1, 0.58, 0.22]} reach={1250} power={lit && biome.key === b.key ? 0.92 : 0.14} />

          {biome.key === b.key && (
            <>
              <Hot
                label={lit ? t('Факел зажжён', 'Torch is lit') : t('Зажечь факел дня', 'Light today’s torch')}
                hint={canMark ? t('Нажмите, чтобы отметить день пройденным', 'Press to mark this day complete') : t('Этот этаж пока закрыт', 'This floor is locked')}
                at={[b.torch[0], b.torch[1] + 165]}
                size={[112, 310]}
                near={1.08}
                ribbon="top"
                className="floor-torch"
                onPress={() => canMark && markDay(lit ? 'unset' : 'success')}
              >
                <Prop name="torch" />
              </Hot>

              <Spot rect={b.panel} near={1.06} className="floor-panel">
                <div className="floor-stone">
                  <span className="floor-kicker">{detail?.challenge?.title}</span>
                  <h2>
                    {t(`Этаж ${dayIdx + 1}`, `Floor ${dayIdx + 1}`)} <small>/ {duration}</small>
                  </h2>
                  <p className="floor-date">{displayDate(currentDate, lang, { weekday: 'short', day: 'numeric', month: 'long' })}</p>
                  <div className="floor-actions">
                    <Button tone={lit ? 'wax' : 'wood'} icon="flame" disabled={!canMark || saving} onClick={() => markDay(lit ? 'unset' : 'success')}>
                      {lit ? t('Пройден', 'Completed') : t('Зажечь факел', 'Light torch')}
                    </Button>
                    <Button tone={currentEntry?.status === 'failed' ? 'danger' : 'quiet'} icon="close" disabled={!canMark || saving} onClick={() => markDay(currentEntry?.status === 'failed' ? 'unset' : 'failed')}>
                      {t('Срыв', 'Missed')}
                    </Button>
                  </div>
                  <Area
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder={t('Заметка на камне этого этажа…', 'Carve a note for this floor…')}
                    disabled={!canMark}
                    maxLength={2000}
                    className="floor-note"
                  />
                  {canMark && noteDraft !== (currentEntry?.note ?? '') && (
                    <Button tone="wax" size="s" busy={saving} onClick={() => markDay(currentEntry?.status ?? 'success', noteDraft)}>
                      {t('Сохранить заметку', 'Save note')}
                    </Button>
                  )}
                </div>
              </Spot>

              <Spot at={[360, 760]} near={1.1} className="floor-nav">
                <Button tone="wood" icon="up" disabled={dayIdx <= 0} onClick={() => { sound.play('step'); setDayIdx((d) => Math.max(0, d - 1)) }}>
                  {t('Этаж выше', 'Floor up')}
                </Button>
              </Spot>
              <Spot at={[2290, 760]} near={1.1} className="floor-nav">
                <Button tone="wood" icon="down" disabled={dayIdx >= duration - 1} onClick={() => { sound.play('step'); setDayIdx((d) => Math.min(duration - 1, d + 1)) }}>
                  {t('Этаж ниже', 'Floor down')}
                </Button>
              </Spot>

              <Spot rect={[1960, 210, 2320, 1280]} near={1.16} className="rope-box" as="nav" aria-label={t('Этажи лабиринта', 'Labyrinth floors')}>
                <div className="rope-line" />
                <div className="rope-knots">
                  {Array.from({ length: duration }, (_, i) => {
                    const d = attempt ? addDays(attempt.start_date, i) : today
                    const st = entriesByDate.get(d)?.status
                    const future = d > today
                    return (
                      <button
                        key={i}
                        type="button"
                        className="rope-knot"
                        data-status={st || (future ? 'future' : 'open')}
                        data-now={i === dayIdx || undefined}
                        title={`${t('Этаж', 'Floor')} ${i + 1}: ${d}`}
                        onClick={() => {
                          sound.play('step')
                          setDayIdx(i)
                        }}
                      >
                        {i + 1}
                      </button>
                    )
                  })}
                </div>
              </Spot>

              <Hot
                label={t('Сундук попытки', 'Attempt chest')}
                hint={t('Настройки, перезапуск и история попыток', 'Settings, restart and attempts')}
                at={[580, 1340]}
                size={[220, 180]}
                near={1.2}
                ribbon="top"
                className="floor-chest"
                onPress={() => {
                  sound.play('clasp')
                  setEditing(true)
                }}
              >
                <Prop name={lit ? 'chest-open' : 'chest-closed'} />
              </Hot>
            </>
          )}
        </Plate>
      ))}

      {creating && (
        <ChallengeFormSheet
          onSave={async (body) => {
            const created = await api('/api/challenges', { method: 'POST', body })
            store.refresh('/api/challenges', '/api/hub')
            await reloadList()
            sound.play('chime')
            say(t('Новый лабиринт открыт', 'New labyrinth opened'))
            setCreating(false)
            router.go(`/app/challenges/${created.id}`)
          }}
          onClose={() => {
            setCreating(false)
            if (router.params.get('new')) router.swap('/app/challenges')
          }}
        />
      )}

      {editing && detail && (
        <ChallengeFormSheet
          challenge={detail.challenge}
          attempt={detail.attempt}
          stats={detail.stats}
          onSave={async (body) => {
            await api(`/api/challenges/${detail.challenge.id}`, { method: 'PATCH', body })
            store.refresh('/api/challenges', '/api/hub')
            await reloadDetail()
            reloadList()
            setEditing(false)
            say(t('Челлендж обновлён', 'Challenge updated'))
          }}
          onRestart={restart}
          onArchive={toggleArchive}
          onDelete={remove}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  )
}

function ChallengeFormSheet({ challenge = null, attempt = null, stats = null, onSave, onRestart, onArchive, onDelete, onClose }) {
  const { t, today } = useWorld()
  const [title, setTitle] = useState(challenge?.title ?? '')
  const [description, setDescription] = useState(challenge?.description ?? '')
  const [duration, setDuration] = useState(attempt?.duration ?? 30)
  const [startDate, setStartDate] = useState(attempt?.start_date ?? today)
  const [color, setColor] = useState(challenge?.color ?? COLORS[0])
  const [icon, setIcon] = useState(challenge?.icon ?? 'flame')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!title.trim()) return setError(t('Дайте челленджу название.', 'Give the challenge a title.'))
    setBusy(true)
    setError('')
    try {
      const payload = challenge
        ? { title: title.trim(), description: description.trim(), color, icon }
        : { title: title.trim(), description: description.trim(), duration: Number(duration) || 30, start_date: startDate, color, icon }
      await onSave(payload)
    } catch {
      setBusy(false)
      setError(t('Не удалось сохранить челлендж.', 'Could not save challenge.'))
    }
  }

  return (
    <Sheet
      title={challenge ? t('Сундук челленджа', 'Challenge settings') : t('Новый челлендж', 'New challenge')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          {challenge && (
            <>
              <Button tone="quiet" icon="trash" onClick={onDelete}>{t('Удалить', 'Delete')}</Button>
              <Button tone="quiet" icon="archive" onClick={onArchive}>{challenge.archived_at ? t('Вернуть', 'Restore') : t('В архив', 'Archive')}</Button>
              <Button tone="quiet" icon="refresh" onClick={onRestart}>{t('Заново', 'Restart')}</Button>
            </>
          )}
          {error && <p className="sheet-error" role="alert">{error}</p>}
          <Button tone="wax" type="submit" busy={busy}>
            {challenge ? t('Сохранить', 'Save') : t('Открыть вход', 'Open entrance')}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        {stats && (
          <p className="guild-note">
            {t(`Пройдено ${count(stats.successful_days ?? 0, t, ['день', 'дня', 'дней'], ['day', 'days'])} (${stats.percentage ?? 0}%), лучшая серия: ${stats.best_streak ?? 0}`, `${stats.successful_days ?? 0} days done (${stats.percentage ?? 0}%), best streak: ${stats.best_streak ?? 0}`)}
          </p>
        )}
        <Field label={t('Название', 'Title')}>
          <Line value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={t('Например: 30 дней без сахара', 'For example: 30 days no sugar')} data-first />
        </Field>
        <Field label={t('Правила испытания', 'Rules')}>
          <Area value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} />
        </Field>
        {!challenge && (
          <div className="row">
            <Field label={t('Дней (1-366)', 'Days (1-366)')}>
              <Line type="number" min={1} max={366} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </Field>
            <Field label={t('Дата начала', 'Start date')}>
              <Line type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label={t('Знак', 'Emblem')} group>
          <Choice label={t('Знак', 'Emblem')} value={icon} onChange={setIcon} options={ICONS.map((ic) => ({ value: ic, label: ic, icon: ic }))} bare />
        </Field>
        <Field label={t('Цвет', 'Colour')} group>
          <Choice label={t('Цвет', 'Colour')} value={color} onChange={setColor} options={COLORS.map((c) => ({ value: c, label: c, color: c }))} bare />
        </Field>
      </div>
    </Sheet>
  )
}
