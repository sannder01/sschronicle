'use client'
// The alchemy lab: experiments glow as flasks on wooden shelves, and pulling one down opens
// the lab journal on the slate stone bench. Breaking the wax seal publishes it to /lab.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent } from '@tiptap/react'
import { EMPTY_EXPERIMENT_DOCUMENT } from '@/lib/experiments/format.mjs'
import { useData, useStore } from '../../data/store'
import { count, fold, match } from '../../data/words'
import { hash } from '../../engine/math'
import { useBack } from '../../ui/back'
import { useRouter } from '../../ui/router'
import { Flames, Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Choice, Field, Icon, Line, Paper, Prop } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { Quills, useWriting } from '../../ui/writing'
import './lab.css'

const SHOTS = {
  lab: {
    plate: 'lab',
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [760, 1344, 1920] },
  },
  bench: {
    plate: 'desk',
    focus: 1.0,
    look: false,
    lean: 0,
    close: true,
    ms: 820,
    door: { lab: [722, 1180, 2100, 1460] },
  },
}
const FLASKS = ['flask-blue', 'flask-green', 'flask-amber', 'flask-violet', 'flask-red', 'flask-gold', 'flask-rose']
const SHELVES = [
  { y: 416, near: 0.92, slots: 5 },
  { y: 666, near: 1.02, slots: 5 },
  { y: 902, near: 1.12, slots: 5 },
]
const OUTCOMES = [
  [null, 'В процессе', 'In progress'],
  ['worked', 'Сработало', 'Worked'],
  ['mixed', 'Частично', 'Mixed'],
  ['failed', 'Не вышло', 'Failed'],
]

function flaskFor(exp) {
  if (exp.outcome === 'failed') return 'flask-grey'
  if (exp.outcome === 'worked') return 'flask-gold'
  if (exp.status === 'published') return 'flask-blue'
  return FLASKS[hash(exp.id + (exp.title || '')) % FLASKS.length]
}

export default function Lab() {
  const router = useRouter()
  const matchId = /^\/app\/lab\/(\d+)/.exec(router.path)?.[1] ?? null
  useBed('lab')
  return (
    <Room shots={SHOTS} start={matchId ? 'bench' : 'lab'} light={[0.5, 0.45]} className="alchemy">
      <Alchemy initialId={matchId ? Number(matchId) : null} />
    </Room>
  )
}

function Alchemy({ initialId }) {
  const { t, api, say } = useWorld()
  const router = useRouter()
  const store = useStore()
  const { shot, go } = useRoom()

  const { data: list, load: reloadList } = useData('/api/experiments')
  const [filter, setFilter] = useState('all') // all | published | draft
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState(initialId)

  const { data: detail, load: reloadDetail } = useData(activeId ? `/api/experiments/${activeId}` : null)

  const pathId = /^\/app\/lab\/(\d+)/.exec(router.path)?.[1] ?? null
  useEffect(() => {
    if (pathId) {
      setActiveId(Number(pathId))
      if (shot !== 'bench') go('bench')
    } else if (shot === 'bench') {
      go('lab')
    }
  }, [pathId, shot, go])

  useBack(shot === 'bench', t('Вернуться к полкам', 'Back to shelves'), () => router.go('/app/lab'))

  const filtered = useMemo(() => {
    const q = fold(query.trim())
    return (list ?? []).filter((e) => {
      if (filter !== 'all' && e.status !== filter) return false
      if (!q) return true
      return match(`${e.title} ${e.summary ?? ''} ${(e.tags ?? []).join(' ')}`, q) >= 0
    })
  }, [list, filter, query])

  const placed = useMemo(() => {
    const out = []
    let idx = 0
    for (const shelf of SHELVES) {
      const row = filtered.slice(idx, idx + shelf.slots)
      idx += shelf.slots
      const n = row.length
      row.forEach((exp, i) => {
        const x = 940 + ((i + 0.5) / Math.max(1, n)) * 820
        out.push({ exp, x, y: shelf.y, near: shelf.near, prop: flaskFor(exp) })
      })
    }
    return out
  }, [filtered])

  const create = async () => {
    try {
      const created = await api('/api/experiments', { method: 'POST', body: { title: '', document: EMPTY_EXPERIMENT_DOCUMENT } })
      sound.play('spark')
      store.refresh('/api/experiments', '/api/hub')
      await reloadList()
      router.go(`/app/lab/${created.id}`)
    } catch {
      say({ text: t('Не удалось начать эксперимент', 'Could not create experiment'), tone: 'bad' })
    }
  }

  return (
    <>
      <Plate id="lab" name="lab_room">
        <Motes kind="magic" box={[820, 220, 1880, 1020]} near={[0.85, 1.15]} power={0.45} />
        <Flames list={[{ at: [920, 1210], size: [26, 58], near: 1.24 }]} heat={0.9} tint="magic" halo={2.2} />
        <Light at={[920, 1210]} kind="magic" color={[0.42, 0.82, 1]} reach={920} power={0.55} />

        {/* Shelf flasks */}
        {placed.map(({ exp, x, y, near, prop }) => (
          <Spot
            key={exp.id}
            as="button"
            at={[x, y]}
            size={[156, 200]}
            origin={[0.5, 0.92]}
            near={near}
            className="flask-slot"
            data-pub={exp.status === 'published' || undefined}
            onClick={() => {
              sound.play('chime')
              router.go(`/app/lab/${exp.id}`)
            }}
          >
            <Prop name={prop} className="flask-img" />
            <span className="flask-tag">
              <b>{exp.title || t('Черновик', 'Draft')}</b>
              <small>{exp.status === 'published' ? t('Опубликован', 'Published') : t('Черновик', 'Draft')}</small>
            </span>
          </Spot>
        ))}

        {/* Bench filter bar */}
        <Spot rect={[760, 1020, 1940, 1140]} near={1.18} className="lab-bench-bar">
          <div className="lab-filters">
            {[
              ['all', t('Все опыты', 'All')],
              ['published', t('Опубликованные', 'Published')],
              ['draft', t('Черновики', 'Drafts')],
            ].map(([k, label]) => (
              <button key={k} type="button" data-on={filter === k || undefined} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
            <Line value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Поиск по опытам…', 'Search experiments…')} className="lab-search" />
          </div>
        </Spot>

        {/* Bench burner & interactive lab journal */}
        <Spot at={[920, 1345]} size={[148, 224]} near={1.24} className="lab-deco-spot" aria-hidden="true">
          <Prop name="burner" />
        </Spot>
        <Hot
          label={t('Новый опыт', 'New experiment')}
          hint={count((list ?? []).length, t, ['колба на полках', 'колбы на полках', 'колб на полках'], ['flask on shelves', 'flasks on shelves'])}
          at={[1420, 1350]}
          size={[290, 224]}
          near={1.26}
          ribbon="top"
          className="lab-journal-btn"
          onPress={create}
        >
          <Prop name="journal" />
        </Hot>
      </Plate>

      {/* Slate bench journal */}
      <Plate id="desk" name="desk_stone">
        <Light at={[1344, 620]} kind="magic" color={[0.62, 0.85, 1]} reach={1450} power={0.34} />
        {detail && (
          <ExperimentJournal
            key={detail.id}
            exp={detail}
            onChanged={() => {
              store.refresh('/api/experiments', '/api/hub')
              reloadDetail()
              reloadList()
            }}
            onDeleted={async () => {
              try {
                await api(`/api/experiments/${detail.id}`, { method: 'DELETE' })
                setActiveId(null)
                store.refresh('/api/hub')
                await reloadList()
                router.go('/app/lab')
              } catch {
                say({ text: t('Не удалось удалить эксперимент', 'Could not delete experiment'), tone: 'bad' })
              }
            }}
          />
        )}
      </Plate>
    </>
  )
}

function ExperimentJournal({ exp, onChanged, onDeleted }) {
  const { t, api, say, ask } = useWorld()
  const [title, setTitle] = useState(exp.title ?? '')
  const [summary, setSummary] = useState(exp.summary ?? '')
  const [tagsText, setTagsText] = useState((exp.tags ?? []).join(', '))
  const [outcome, setOutcome] = useState(exp.outcome ?? null)
  const [status, setStatus] = useState(exp.status ?? 'draft')
  const [slug, setSlug] = useState(exp.slug ?? null)
  const versionRef = useRef(exp.version)
  const [saveState, setSaveState] = useState('saved')
  const latestDoc = useRef(exp.document ?? EMPTY_EXPERIMENT_DOCUMENT)
  const pendingRef = useRef({})
  const timer = useRef(null)

  const commit = useCallback(
    async (patch = {}) => {
      clearTimeout(timer.current)
      const merged = { ...pendingRef.current, ...patch }
      pendingRef.current = {}
      if (!Object.keys(merged).length) {
        setSaveState('saved')
        return null
      }
      setSaveState('saving')
      try {
        const res = await api(`/api/experiments/${exp.id}`, { method: 'PATCH', body: { version: versionRef.current, ...merged } })
        versionRef.current = res.version
        setStatus(res.status)
        setSlug(res.slug)
        setSaveState('saved')
        onChanged()
        return res
      } catch {
        pendingRef.current = { ...merged, ...pendingRef.current }
        setSaveState('error')
        say({ text: t('Не удалось сохранить опыт. Для публикации нужны заголовок и текст.', 'Could not save. Publishing requires a title and content.'), tone: 'bad' })
        return null
      }
    },
    [api, exp.id, onChanged, say, t],
  )

  const schedule = useCallback(
    (patch) => {
      pendingRef.current = { ...pendingRef.current, ...patch }
      clearTimeout(timer.current)
      setSaveState('saving')
      timer.current = setTimeout(() => commit({}), 700)
    },
    [commit],
  )
  useEffect(() => () => clearTimeout(timer.current), [])

  const { editor, glue } = useWriting({
    doc: exp.document ?? EMPTY_EXPERIMENT_DOCUMENT,
    label: t('Записи опыта', 'Experiment journal'),
    placeholder: t('Гипотеза, ход опыта, выводы…', 'Hypothesis, method, findings…'),
    onChange: (json) => {
      latestDoc.current = json
      schedule({ document: json })
    },
  })

  const parseTags = (raw) => raw.split(',').map((x) => x.trim()).filter(Boolean)

  return (
    <Spot rect={[460, 100, 2228, 1400]} near={1.0} className="lab-journal-spot">
      <Paper kind={3} className="lab-journal-paper">
        <header className="lab-journal-head">
          <Line
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              schedule({ title: e.target.value })
            }}
            placeholder={t('Название эксперимента…', 'Experiment title…')}
            className="lab-journal-title"
          />
          <div className="lab-journal-actions">
            {status === 'published' && slug && (
              <Button
                tone="quiet"
                icon="copy"
                onClick={() => {
                  const link = `${location.origin}/lab/${slug}`
                  navigator.clipboard?.writeText(link).catch(() => {})
                  say(t('Публичная ссылка скопирована', 'Public link copied'))
                }}
              >
                {t('Ссылка', 'Link')}
              </Button>
            )}
            <Button
              tone={status === 'published' ? 'wood' : 'wax'}
              icon={status === 'published' ? 'lock' : 'seal'}
              onClick={async () => {
                const next = status === 'published' ? 'draft' : 'published'
                const res = await commit({ title, summary, tags: parseTags(tagsText), outcome, document: latestDoc.current, status: next })
                if (res) {
                  sound.play('seal')
                  say(next === 'published' ? t('Печать снята: опыт опубликован в /lab', 'Published to /lab') : t('Возвращено в черновики', 'Returned to drafts'))
                }
              }}
            >
              {status === 'published' ? t('Снять с публикации', 'Unpublish') : t('Опубликовать', 'Publish')}
            </Button>
            <Button
              tone="quiet"
              icon="trash"
              label={t('Удалить опыт', 'Delete experiment')}
              onClick={async () => {
                const yes = await ask({ title: t('Удалить эксперимент?', 'Delete experiment?'), yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
                if (yes) onDeleted()
              }}
            />
          </div>
        </header>

        <div className="lab-journal-meta">
          <Area
            value={summary}
            rows={1}
            placeholder={t('Короткий итог или гипотеза в одну строку…', 'Short summary or hypothesis…')}
            onChange={(e) => {
              setSummary(e.target.value)
              schedule({ summary: e.target.value })
            }}
          />
          <div className="row">
            <Field label={t('Теги (через запятую)', 'Tags (comma separated)')}>
              <Line
                value={tagsText}
                onChange={(e) => {
                  setTagsText(e.target.value)
                  schedule({ tags: parseTags(e.target.value) })
                }}
                placeholder={t('оптика, фокус', 'optics, focus')}
              />
            </Field>
            <Field label={t('Итог', 'Outcome')} group>
              <Choice
                label={t('Итог', 'Outcome')}
                value={outcome}
                onChange={(v) => {
                  setOutcome(v)
                  commit({ outcome: v })
                }}
                options={OUTCOMES.map(([v, ru, en]) => ({ value: v, label: t(ru, en) }))}
              />
            </Field>
          </div>
        </div>

        <div className="lab-journal-body selectable">
          <EditorContent editor={editor} className="writing" />
        </div>

        <footer className="lab-journal-foot">
          <Quills editor={editor} onPicture={glue} />
          <span className="lab-save-state">
            {saveState === 'saving' ? t('Сохранение…', 'Saving…') : saveState === 'error' ? t('Ошибка', 'Error') : t('Сохранено', 'Saved')}
          </span>
        </footer>
      </Paper>
    </Spot>
  )
}
