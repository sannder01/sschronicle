'use client'
// The memory cave: synced markdown files grow as glowing crystals on the dais,
// and AI agents hover above as guardian spirits.
import { useMemo, useState } from 'react'
import { APPS, isPersonal, TEAM_FILE } from '@/lib/brain/format.mjs'
import { useData, useStore } from '../../data/store'
import { count, fold, match } from '../../data/words'
import { hash } from '../../engine/math'
import { useRouter } from '../../ui/router'
import { Hot, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Field, Icon, Line, Prop, Sheet, Tick } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './brain.css'

const SHOTS = {
  cave: {
    focus: 0.96,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [720, 1344, 1960] },
  },
}
const CRYSTALS = ['crystal-1', 'crystal-2', 'crystal-3', 'crystal-4', 'crystal-5', 'crystal-6']
const SPIRITS = ['spirit-fire', 'spirit-water', 'spirit-seed', 'spirit-leaf', 'spirit-star', 'spirit-wind']

export default function Brain() {
  useBed('cave')
  return (
    <Room shots={SHOTS} light={[0.5, 0.52]} className="cave">
      <Plate name="brain_cave">
        <Motes kind="magic" box={[450, 160, 2240, 1340]} near={[0.8, 1.3]} power={0.62} />
        <Light at={[1310, 1080]} kind="magic" color={[0.45, 0.82, 1]} reach={1300} power={0.64} />
        <Cave />
      </Plate>
    </Room>
  )
}

function Cave() {
  const { t, api, say, ask } = useWorld()
  const router = useRouter()
  const store = useStore()
  const { data: brain, load: reloadBrain } = useData('/api/brain')
  const { data: teamData, load: reloadTeam } = useData('/api/brain/team')

  const [query, setQuery] = useState('')
  const [openFile, setOpenFile] = useState(null)
  const [creating, setCreating] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const [devicesOpen, setDevicesOpen] = useState(false)

  const files = useMemo(() => {
    const q = fold(query.trim())
    return (brain?.files ?? []).filter((f) => !q || match(f.path, q) >= 0)
  }, [brain, query])

  const agents = teamData?.document?.agents ?? []

  const inspectCrystal = async (file) => {
    sound.play('chime')
    try {
      const full = await api(`/api/brain/files/${file.id}`)
      setOpenFile(full)
    } catch {
      say({ text: t('Не удалось прочитать кристалл', 'Could not read crystal'), tone: 'bad' })
    }
  }

  return (
    <>
      <Spot at={[1344, 155]} near={0.9} className="cave-banner">
        <h1>{t('Пещера памяти', 'Memory cave')}</h1>
        <p>
          {count((brain?.files ?? []).length, t, ['кристалл памяти', 'кристалла памяти', 'кристаллов памяти'], ['memory crystal', 'memory crystals'])}
          {' · '}
          {count((brain?.devices ?? []).length, t, ['устройство', 'устройства', 'устройств'], ['device', 'devices'])}
        </p>
      </Spot>

      {/* Guardian spirits hovering above the crystal dais */}
      {agents.slice(0, 6).map((agent, i) => {
        const x = 640 + ((i + 0.5) / Math.min(6, agents.length || 1)) * 1400
        const y = 480 + (i % 2) * 90
        return (
          <Hot
            key={agent.id}
            label={agent.name || APPS[agent.app] || agent.app}
            hint={agent.enabled ? t('Дух активен', 'Spirit active') : t('Дух спит', 'Spirit sleeping')}
            at={[x, y]}
            size={[165, 195]}
            near={0.96}
            ribbon="top"
            color={[0.5, 0.85, 1]}
            className={`cave-spirit ${agent.enabled ? '' : 'cave-spirit-off'}`}
            onPress={() => {
              sound.play('spark')
              setTeamOpen(true)
            }}
          >
            <Prop name={SPIRITS[i % SPIRITS.length]} />
          </Hot>
        )
      })}

      {/* Memory crystals arranged on the stone dais */}
      <Spot rect={[560, 740, 2128, 1270]} near={1.14} className="cave-dais" as="section" aria-label={t('Кристаллы памяти', 'Memory crystals')}>
        <div className="cave-crystals">
          {files.map((f, i) => {
            const personal = isPersonal(f.path)
            const isTeam = f.path.toLowerCase() === TEAM_FILE
            return (
              <button
                key={f.id}
                type="button"
                className="crystal-btn"
                data-personal={personal || undefined}
                onClick={() => (isTeam ? setTeamOpen(true) : inspectCrystal(f))}
              >
                <Prop name={CRYSTALS[hash(f.path + i) % CRYSTALS.length]} className="crystal-img" />
                <span className="crystal-label">
                  {personal && <Icon name="lock" size="0.85em" />}
                  <b>{f.path}</b>
                </span>
              </button>
            )
          })}
          {!files.length && <p className="cave-empty">{t('Кристаллов не найдено.', 'No crystals found.')}</p>}
        </div>
      </Spot>

      {/* Bottom controls bar */}
      <Spot at={[1344, 1368]} near={1.24} className="cave-bar">
        <Line value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Найти файл памяти…', 'Search memory files…')} className="cave-search" />
        <Button tone="wax" icon="plus" onClick={() => setCreating(true)}>
          {t('Новый кристалл', 'New crystal')}
        </Button>
        <Button tone="wood" icon="sparkles" onClick={() => setTeamOpen(true)}>
          {t('Схема духов (ИИ)', 'AI team')}
        </Button>
        {brain?.claude_md && (
          <Button tone="wood" icon="book" onClick={() => router.go(`/app/notes?folder=all&note=${brain.claude_md.id}`)}>
            CLAUDE.md
          </Button>
        )}
        <Button tone="wood" icon="computer" onClick={() => setDevicesOpen(true)}>
          {t('Устройства', 'Devices')}
        </Button>
      </Spot>

      {(openFile || creating) && (
        <CrystalSheet
          file={openFile}
          onSave={async ({ path, content, base_version }) => {
            await api('/api/brain/files', { method: 'PUT', body: { path, content, base_version, device: 'Сайт' } })
            sound.play('chime')
            store.refresh('/api/brain')
            await reloadBrain()
            setOpenFile(null)
            setCreating(false)
            say(t('Кристалл сохранён', 'Crystal saved'))
          }}
          onDelete={
            openFile && openFile.path.toLowerCase() !== TEAM_FILE
              ? async () => {
                  const yes = await ask({ title: t('Расколоть кристалл?', 'Delete memory file?'), text: openFile.path, yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
                  if (!yes) return
                  await api(`/api/brain/files/${openFile.id}?version=${openFile.version}`, { method: 'DELETE' })
                  store.refresh('/api/brain')
                  await reloadBrain()
                  setOpenFile(null)
                  say(t('Файл удалён', 'File deleted'))
                }
              : null
          }
          onClose={() => {
            setOpenFile(null)
            setCreating(false)
          }}
        />
      )}

      {teamOpen && teamData && (
        <TeamSheet
          team={teamData.document}
          onSave={async (document) => {
            await api('/api/brain/team', { method: 'PUT', body: { document, version: teamData.version ?? 0 } })
            sound.play('spark')
            store.refresh('/api/brain', '/api/brain/team')
            await reloadTeam()
            reloadBrain()
            setTeamOpen(false)
            say(t('Схема духов обновлена', 'AI team saved'))
          }}
          onClose={() => setTeamOpen(false)}
        />
      )}

      {devicesOpen && (
        <Sheet title={t('Синхронизированные устройства', 'Synced devices')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={() => setDevicesOpen(false)}>
          <ul className="cave-devices">
            {(brain?.devices ?? []).map((d, i) => (
              <li key={i}>
                <Icon name="computer" />
                <div>
                  <b>{d.name}</b>
                  <small>{d.agent} · {d.last_sync?.slice(0, 16).replace('T', ' ')}</small>
                </div>
              </li>
            ))}
            {!(brain?.devices ?? []).length && <li>{t('Подключённых устройств пока нет.', 'No synced devices yet.')}</li>}
          </ul>
        </Sheet>
      )}
    </>
  )
}

function CrystalSheet({ file, onSave, onDelete, onClose }) {
  const { t } = useWorld()
  const [path, setPath] = useState(file?.path ?? 'notes/idea.md')
  const [content, setContent] = useState(file?.content ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!path.trim()) return setError(t('Укажите путь файла (.md, .txt, .json)', 'Enter a file path (.md, .txt, .json)'))
    setBusy(true)
    setError('')
    try {
      await onSave({ path: path.trim(), content, base_version: file?.version ?? 0 })
    } catch (err) {
      setBusy(false)
      setError(err.message || t('Не удалось сохранить файл', 'Could not save file'))
    }
  }

  return (
    <Sheet
      title={file ? file.path : t('Новый кристалл памяти', 'New memory crystal')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      size="xl"
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          {onDelete && <Button tone="quiet" icon="trash" onClick={onDelete}>{t('Удалить', 'Delete')}</Button>}
          {error && <p className="sheet-error" role="alert">{error}</p>}
          <Button tone="wax" type="submit" busy={busy}>{t('Сохранить', 'Save')}</Button>
        </>
      }
    >
      <div className="sheet-form">
        {!file && (
          <Field label={t('Путь файла (например: study/notes.md)', 'File path (e.g. study/notes.md)')}>
            <Line value={path} onChange={(e) => setPath(e.target.value)} maxLength={160} data-first />
          </Field>
        )}
        <Field label={t('Содержимое (Markdown)', 'Content (Markdown)')}>
          <Area value={content} onChange={(e) => setContent(e.target.value)} rows={14} className="cave-editor" />
        </Field>
      </div>
    </Sheet>
  )
}

function TeamSheet({ team, onSave, onClose }) {
  const { t } = useWorld()
  const [draft, setDraft] = useState(() => structuredClone(team))
  const [busy, setBusy] = useState(false)

  const toggle = (idx, enabled) => setDraft((old) => ({ ...old, agents: old.agents.map((a, i) => (i === idx ? { ...a, enabled } : a)) }))
  const edit = (idx, key, val) => setDraft((old) => ({ ...old, agents: old.agents.map((a, i) => (i === idx ? { ...a, [key]: val } : a)) }))

  return (
    <Sheet
      title={t('Духи-хранители (команда ИИ)', 'Guardian spirits (AI team)')}
      closeLabel={t('Закрыть', 'Close')}
      kind={3}
      size="l"
      busy={busy}
      onClose={onClose}
      onSubmit={async () => {
        setBusy(true)
        try {
          await onSave(draft)
        } finally {
          setBusy(false)
        }
      }}
      foot={<Button tone="wax" type="submit" busy={busy}>{t('Сохранить схему', 'Save team')}</Button>}
    >
      <div className="sheet-form">
        <p className="guild-note">{t('Изменения автоматически обновляют файл team.md для всех устройств.', 'Changes automatically regenerate team.md for all synced devices.')}</p>
        {draft.agents.map((a, i) => (
          <div key={a.id} className="cave-agent-row">
            <Tick checked={a.enabled} onChange={(v) => toggle(i, v)}>
              <b>{a.name || APPS[a.app] || a.app}</b> <small>({APPS[a.app] || a.app})</small>
            </Tick>
            <Line value={a.role ?? ''} onChange={(e) => edit(i, 'role', e.target.value)} placeholder={t('Роль духа…', 'Agent role…')} />
          </div>
        ))}
      </div>
    </Sheet>
  )
}
