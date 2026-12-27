'use client'
// The endless library: knowledge maps stand as bound volumes on the shelf,
// topics shine as star constellations under the dome, notes open on the velvet lectern,
// and exam flashcards wait on the desk.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent } from '@tiptap/react'
import { EMPTY_DOC } from '@/lib/learning-docs/format.mjs'
import { useData, useStore } from '../../data/store'
import { count } from '../../data/words'
import { hash } from '../../engine/math'
import { useBack } from '../../ui/back'
import { useRouter } from '../../ui/router'
import { Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Area, Button, Choice, Field, Icon, Line, Paper, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { Quills, useWriting } from '../../ui/writing'
import './learning.css'

const SHOTS = {
  hall: {
    plate: 'hall',
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [720, 1344, 1960] },
  },
  dome: {
    plate: 'dome',
    focus: 1.0,
    ms: 880,
    door: { hall: [920, 140, 1768, 760] },
    phone: { rect: [940, 0, 1748, 1512], fit: 'cover', look: true, frames: [840, 1344, 1848] },
  },
  lectern: {
    plate: 'lectern',
    focus: 1.0,
    look: false,
    lean: 0,
    close: true,
    ms: 820,
    door: { hall: [1036, 1000, 1657, 1260] },
  },
}
const BOOKS = ['book-1', 'book-2', 'book-3', 'book-4', 'book-5', 'book-6', 'book-7', 'book-8', 'book-9']
const STATUSES = [
  ['not_started', 'Не начато', 'Not started'],
  ['learning', 'Изучаю', 'Learning'],
  ['review', 'Повторяю', 'Review'],
  ['mastered', 'Освоено', 'Mastered'],
]
const GRADES = [
  ['again', 'Снова', 'Again'],
  ['hard', 'Трудно', 'Hard'],
  ['good', 'Хорошо', 'Good'],
  ['easy', 'Легко', 'Easy'],
]

export default function Learning() {
  const router = useRouter()
  useBed('library')
  return (
    <Room shots={SHOTS} start={router.params.has('map') ? 'dome' : 'hall'} light={[0.5, 0.36]} className="library">
      <Library />
    </Room>
  )
}

function Library() {
  const { t, api, say, ask } = useWorld()
  const router = useRouter()
  const store = useStore()
  const { shot, go } = useRoom()

  const { data: maps, load: reloadMaps } = useData('/api/learning/maps')
  const { data: exams, load: reloadExams } = useData('/api/learning/exams')
  const [mapId, setMapId] = useState(() => (router.params.get('map') ? Number(router.params.get('map')) : null))
  const [docId, setDocId] = useState(null)
  const [selectedNode, setSelectedNode] = useState(null)
  const [linkFrom, setLinkFrom] = useState(null)
  const [newMapOpen, setNewMapOpen] = useState(false)
  const [newTopicOpen, setNewTopicOpen] = useState(false)
  const [examModal, setExamModal] = useState(false)
  const [starPos, setStarPos] = useState({})
  const handledNew = useRef(false)
  const skyRef = useRef(null)
  const dragRef = useRef(null)
  const suppressClickRef = useRef(false)

  const { data: mapDetail, load: reloadMap } = useData(mapId ? `/api/learning/maps/${mapId}` : null)
  const { data: activeDoc, load: reloadDoc } = useData(docId ? `/api/learning/docs/${docId}` : null)

  const askedMap = router.params.get('map')
  useEffect(() => {
    if (askedMap) {
      setMapId(Number(askedMap))
      if (shot === 'hall') go('dome')
    } else if (shot === 'dome') {
      go('hall')
    }
  }, [askedMap, shot, go])

  useEffect(() => {
    if (router.params.get('new') && !handledNew.current) {
      handledNew.current = true
      setNewMapOpen(true)
    }
  }, [router.params])

  useBack(shot === 'lectern', t('Закрыть конспект', 'Close document'), () => {
    setDocId(null)
    go(mapId ? 'dome' : 'hall')
  })
  useBack(shot === 'dome', t('Спуститься в зал', 'Back to library hall'), () => router.go('/app/learning'))

  const openMap = (id) => {
    sound.play('book')
    setMapId(id)
    setSelectedNode(null)
    setLinkFrom(null)
    router.go(`/app/learning?map=${id}`)
  }

  const openDoc = (id) => {
    sound.play('paper')
    setDocId(id)
    go('lectern')
  }

  const createDoc = async (nodeId = null) => {
    try {
      const created = await api('/api/learning/docs', { method: 'POST', body: { map_id: mapId, node_id: nodeId, title: t('Новый конспект', 'New study sheet'), document: EMPTY_DOC } })
      reloadMap()
      openDoc(created.id)
    } catch {
      say({ text: t('Не удалось создать конспект', 'Could not create study sheet'), tone: 'bad' })
    }
  }

  const dueCards = (exams ?? []).reduce((sum, e) => sum + (e.due ?? 0), 0)
  const nodes = useMemo(() => mapDetail?.nodes ?? [], [mapDetail])
  const edges = mapDetail?.edges ?? []
  const materials = mapDetail?.materials ?? []
  const docs = mapDetail?.docs ?? []
  const liveNode = selectedNode ? nodes.find((n) => n.id === selectedNode.id) ?? selectedNode : null

  const placedNodes = useMemo(() => {
    return nodes.map((n, i) => {
      const ov = starPos[n.id]
      let x = ov?.x ?? (n.x == null ? null : Number(n.x))
      let y = ov?.y ?? (n.y == null ? null : Number(n.y))
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
        const angle = i * 2.39996
        const radius = 85 + Math.sqrt(i + 1) * 78
        x = Math.round(Math.cos(angle) * Math.min(370, radius))
        y = Math.round(Math.sin(angle) * Math.min(230, radius * 0.66))
      }
      x = Math.max(-430, Math.min(430, x))
      y = Math.max(-280, Math.min(280, y))
      return { ...n, cx: x, cy: y }
    })
  }, [nodes, starPos])

  const placedById = useMemo(() => new Map(placedNodes.map((n) => [n.id, n])), [placedNodes])

  const startStarDrag = (node) => (e) => {
    if (linkFrom || e.button) return
    e.stopPropagation()
    const box = skyRef.current?.getBoundingClientRect()
    if (!box) return
    dragRef.current = { id: node.id, startX: e.clientX, startY: e.clientY, origX: node.cx, origY: node.cy, box, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const moveStarDrag = (e) => {
    const d = dragRef.current
    if (!d) return
    e.stopPropagation()
    const dx = ((e.clientX - d.startX) / d.box.width) * 1000
    const dy = ((e.clientY - d.startY) / d.box.height) * 680
    if (Math.hypot(dx, dy) > 8) d.moved = true
    if (!d.moved) return
    const x = Math.max(-430, Math.min(430, Math.round(d.origX + dx)))
    const y = Math.max(-280, Math.min(280, Math.round(d.origY + dy)))
    d.x = x
    d.y = y
    setStarPos((old) => ({ ...old, [d.id]: { x, y } }))
  }

  const endStarDrag = async () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d?.moved || !mapId) return
    suppressClickRef.current = true
    setTimeout(() => { suppressClickRef.current = false }, 220)
    try {
      await api(`/api/learning/maps/${mapId}/positions`, { method: 'PUT', body: { positions: [{ id: d.id, x: d.x, y: d.y }] } })
      sound.play('spark')
      reloadMap()
    } catch {
      say({ text: t('Не удалось сохранить положение звезды', 'Could not save star position'), tone: 'bad' })
    }
  }

  return (
    <>
      {/* Main library hall with bound volumes and exam card deck */}
      <Plate id="hall" name="learning_hall">
        <Motes kind="dust" box={[260, 120, 2420, 1400]} near={[0.8, 1.3]} power={0.5} />
        <Light at={[1344, 420]} kind="steady" color={[1, 0.88, 0.62]} reach={1450} power={0.42} />

        <Spot at={[1344, 170]} near={0.9} className="lib-banner">
          <h1>{t('Бесконечная библиотека', 'Endless library')}</h1>
          <p>{count((maps ?? []).length, t, ['карта знаний', 'карты знаний', 'карт знаний'], ['knowledge map', 'knowledge maps'])}</p>
        </Spot>

        {/* Bookshelf of knowledge maps */}
        <Spot rect={[520, 1005, 2168, 1390]} near={1.18} className="lib-shelf" as="section" aria-label={t('Карты знаний', 'Knowledge maps')}>
          <div className="lib-books">
            {(maps ?? []).map((m, i) => (
              <button key={m.id} type="button" className="lib-book" onClick={() => openMap(m.id)} style={{ '--own': m.color }}>
                <Prop name={BOOKS[hash(m.id + i) % BOOKS.length]} className="lib-book-art" />
                <span className="lib-book-spine">
                  <b>{m.title}</b>
                  <small>{m.stats?.percent ?? 0}%</small>
                </span>
              </button>
            ))}
            <button type="button" className="lib-book lib-book-add" onClick={() => setNewMapOpen(true)}>
              <Icon name="plus" />
              <span>{t('Новая карта', 'New map')}</span>
            </button>
          </div>
        </Spot>

        {/* Exam flashcards on the central lectern */}
        <Hot
          label={t('Карточки к экзаменам', 'Exam flashcards')}
          hint={dueCards ? t(`К повторению: ${dueCards}`, `${dueCards} due today`) : t('Повторение по карточкам', 'Spaced repetition cards')}
          at={[1344, 1090]}
          size={[220, 180]}
          near={1.08}
          ribbon="top"
          color={[0.6, 0.86, 1]}
          className="lib-deck"
          onPress={() => {
            sound.play('paper')
            setExamModal(true)
          }}
        >
          <Prop name="card-back" />
          {dueCards > 0 && <i className="lib-due">{dueCards}</i>}
        </Hot>
      </Plate>

      {/* Constellation dome */}
      <Plate id="dome" name="learning_dome">
        <Motes kind="magic" box={[580, 100, 2100, 1400]} near={[0.8, 1.2]} power={0.62} />
        <Light at={[1344, 756]} kind="magic" color={[0.5, 0.8, 1]} reach={1500} power={0.48} />

        <Spot rect={[520, 80, 2168, 1420]} near={1.0} className="dome-wrap">
          <header className="dome-head">
            <div>
              <h1>{mapDetail?.map?.title ?? t('Созвездие', 'Constellation')}</h1>
              {mapDetail?.map?.stats && (
                <p>
                  {t(`Освоено ${mapDetail.map.stats.mastered} из ${mapDetail.map.stats.nodes} (${mapDetail.map.stats.percent}%)`, `Mastered ${mapDetail.map.stats.mastered} of ${mapDetail.map.stats.nodes} (${mapDetail.map.stats.percent}%)`)}
                </p>
              )}
            </div>
            <div className="dome-actions">
              <Button tone="wax" icon="plus" onClick={() => setNewTopicOpen(true)}>
                {t('Новая звезда', 'Add topic')}
              </Button>
              <Button tone="wood" icon="quill" onClick={() => createDoc(null)}>
                {t('Конспект', 'Study sheet')}
              </Button>
              <Button
                tone="quiet"
                icon="trash"
                label={t('Удалить карту', 'Delete map')}
                onClick={async () => {
                  const yes = await ask({ title: t('Удалить карту знаний?', 'Delete knowledge map?'), text: mapDetail?.map?.title, yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
                  if (!yes) return
                  try {
                    await api(`/api/learning/maps/${mapId}`, { method: 'DELETE' })
                    setMapId(null)
                    setSelectedNode(null)
                    store.refresh('/api/hub')
                    reloadMaps()
                    router.go('/app/learning')
                  } catch {
                    say({ text: t('Не удалось удалить карту', 'Could not delete map'), tone: 'bad' })
                  }
                }}
              />
            </div>
          </header>

          {linkFrom && (
            <div className="dome-linking" role="status">
              <span>{t(`Выберите вторую звезду, чтобы соединить с «${linkFrom.title}»`, `Select a second star to link with "${linkFrom.title}"`)}</span>
              <Button tone="quiet" icon="close" onClick={() => setLinkFrom(null)}>
                {t('Отмена', 'Cancel')}
              </Button>
            </div>
          )}

          {/* Constellation SVG + interactive star buttons */}
          <div className="dome-sky" ref={skyRef} onPointerMove={moveStarDrag} onPointerUp={endStarDrag} onPointerCancel={endStarDrag}>
            <svg viewBox="-500 -340 1000 680" className="dome-lines" aria-hidden="true">
              {edges.map((e) => {
                const a = placedById.get(e.from_id)
                const b = placedById.get(e.to_id)
                if (!a || !b) return null
                return <line key={e.id} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} />
              })}
            </svg>
            {placedNodes.map((n) => {
              const left = `${((n.cx + 500) / 1000) * 100}%`
              const top = `${((n.cy + 340) / 680) * 100}%`
              return (
                <button
                  key={n.id}
                  type="button"
                  className="dome-star"
                  data-still=""
                  data-status={n.status}
                  data-selected={liveNode?.id === n.id || undefined}
                  style={{ left, top }}
                  onPointerDown={startStarDrag(n)}
                  onClick={async () => {
                    if (suppressClickRef.current) return
                    if (linkFrom) {
                      if (linkFrom.id !== n.id) {
                        try {
                          await api(`/api/learning/maps/${mapId}/edges`, { method: 'POST', body: { from_id: linkFrom.id, to_id: n.id } })
                          sound.play('spark')
                          reloadMap()
                        } catch {
                          say({ text: t('Не удалось соединить звёзды', 'Could not link stars'), tone: 'bad' })
                        }
                      }
                      setLinkFrom(null)
                      return
                    }
                    sound.play('chime')
                    setSelectedNode(n)
                  }}
                >
                  <i aria-hidden="true" />
                  <span>{n.title}</span>
                </button>
              )
            })}
            {!nodes.length && <p className="dome-empty">{t('На куполе пока нет звёзд. Добавьте первую тему!', 'No stars on the dome yet. Add your first topic!')}</p>}
          </div>

          {docs.length > 0 && (
            <div className="dome-docs">
              {docs.map((d) => (
                <button key={d.id} type="button" onClick={() => openDoc(d.id)}>
                  <Icon name="paper" /> {d.title || t('Конспект', 'Study sheet')}
                </button>
              ))}
            </div>
          )}
        </Spot>
      </Plate>

      {/* Velvet lectern for rich study documents */}
      <Plate id="lectern" name="desk_lectern">
        <Light at={[1344, 620]} kind="candle" color={[1, 0.84, 0.56]} reach={1450} power={0.34} />
        {activeDoc && (
          <LecternDoc
            key={activeDoc.id}
            doc={activeDoc}
            onSaved={() => {
              reloadDoc()
              reloadMap()
            }}
            onDeleted={async () => {
              try {
                await api(`/api/learning/docs/${activeDoc.id}`, { method: 'DELETE' })
                setDocId(null)
                reloadMap()
                go(mapId ? 'dome' : 'hall')
              } catch {
                say({ text: t('Не удалось удалить конспект', 'Could not delete document'), tone: 'bad' })
              }
            }}
          />
        )}
      </Plate>

      {newMapOpen && (
        <NewMapSheet
          onSave={async (body) => {
            const created = await api('/api/learning/maps', { method: 'POST', body })
            store.refresh('/api/learning/maps', '/api/hub')
            await reloadMaps()
            setNewMapOpen(false)
            openMap(created.id)
          }}
          onClose={() => {
            setNewMapOpen(false)
            if (router.params.get('new')) router.swap('/app/learning')
          }}
        />
      )}

      {newTopicOpen && mapId && (
        <NewTopicSheet
          onSave={async (body) => {
            const i = nodes.length
            const angle = i * 2.39996
            const radius = 85 + Math.sqrt(i + 1) * 78
            const x = Math.round(Math.cos(angle) * Math.min(360, radius))
            const y = Math.round(Math.sin(angle) * Math.min(220, radius * 0.65))
            await api(`/api/learning/maps/${mapId}/nodes`, { method: 'POST', body: { ...body, x, y } })
            sound.play('spark')
            store.refresh('/api/hub')
            await reloadMap()
            reloadMaps()
            setNewTopicOpen(false)
          }}
          onClose={() => setNewTopicOpen(false)}
        />
      )}

      {liveNode && (
        <TopicSheet
          node={liveNode}
          materials={materials.filter((m) => m.node_id === liveNode.id)}
          docs={docs.filter((d) => d.node_id === liveNode.id)}
          onPatch={async (body) => {
            try {
              await api(`/api/learning/nodes/${liveNode.id}`, { method: 'PATCH', body })
              store.refresh('/api/hub')
              await reloadMap()
              reloadMaps()
            } catch {
              say({ text: t('Не удалось обновить тему', 'Could not update topic'), tone: 'bad' })
            }
          }}
          onAddMaterial={async (body) => {
            await api(`/api/learning/nodes/${liveNode.id}/materials`, { method: 'POST', body })
            await reloadMap()
          }}
          onDeleteMaterial={async (mid) => {
            try {
              await api(`/api/learning/materials/${mid}`, { method: 'DELETE' })
              await reloadMap()
            } catch {
              say({ text: t('Не удалось удалить материал', 'Could not delete material'), tone: 'bad' })
            }
          }}
          onStartLink={() => {
            setLinkFrom(liveNode)
            setSelectedNode(null)
          }}
          onCreateDoc={() => {
            const nid = liveNode.id
            setSelectedNode(null)
            createDoc(nid)
          }}
          onOpenDoc={(id) => {
            setSelectedNode(null)
            openDoc(id)
          }}
          onDelete={async () => {
            const yes = await ask({ title: t('Удалить звезду-тему?', 'Delete topic star?'), text: liveNode.title, yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
            if (!yes) return
            try {
              await api(`/api/learning/nodes/${liveNode.id}`, { method: 'DELETE' })
              setSelectedNode(null)
              store.refresh('/api/hub')
              await reloadMap()
              reloadMaps()
            } catch {
              say({ text: t('Не удалось удалить тему', 'Could not delete topic'), tone: 'bad' })
            }
          }}
          onClose={() => setSelectedNode(null)}
        />
      )}

      {examModal && (
        <ExamsSheet
          exams={exams ?? []}
          maps={maps ?? []}
          api={api}
          onChanged={() => {
            store.refresh('/api/learning/exams', '/api/hub')
            reloadExams()
          }}
          onClose={() => setExamModal(false)}
        />
      )}
    </>
  )
}

function LecternDoc({ doc, onSaved, onDeleted }) {
  const { t, api, ask } = useWorld()
  const [title, setTitle] = useState(doc.title ?? '')
  const versionRef = useRef(doc.version)
  const [status, setStatus] = useState('saved')
  const timer = useRef(null)
  const latest = useRef(doc.document)

  const save = useCallback(
    (nextTitle, nextDoc) => {
      clearTimeout(timer.current)
      setStatus('saving')
      timer.current = setTimeout(async () => {
        try {
          const res = await api(`/api/learning/docs/${doc.id}`, { method: 'PATCH', body: { version: versionRef.current, title: nextTitle, document: nextDoc } })
          versionRef.current = res.version
          setStatus('saved')
          onSaved()
        } catch {
          setStatus('error')
        }
      }, 650)
    },
    [api, doc.id, onSaved],
  )
  useEffect(() => () => clearTimeout(timer.current), [])

  const { editor, glue } = useWriting({
    doc: doc.document,
    label: t('Конспект', 'Study document'),
    placeholder: t('Пишите конспект прямо на пюпитре…', 'Write your study sheet on the lectern…'),
    onChange: (json) => {
      latest.current = json
      save(title, json)
    },
  })

  return (
    <Spot rect={[380, 120, 2308, 1380]} near={1.0} className="lectern-spot">
      <Paper kind={1} className="lectern-paper">
        <header className="lectern-head">
          <Line
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              save(e.target.value, latest.current)
            }}
            className="lectern-title"
            placeholder={t('Название конспекта…', 'Document title…')}
          />
          <span className="lectern-state">{status === 'saving' ? t('Сохранение…', 'Saving…') : t('Сохранено', 'Saved')}</span>
          <Button
            tone="quiet"
            icon="trash"
            label={t('Удалить конспект', 'Delete document')}
            onClick={async () => {
              const yes = await ask({ title: t('Удалить конспект?', 'Delete document?'), yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
              if (yes) onDeleted()
            }}
          />
        </header>
        <div className="lectern-body selectable">
          <EditorContent editor={editor} className="writing" />
        </div>
        <footer className="lectern-foot">
          <Quills editor={editor} onPicture={glue} />
        </footer>
      </Paper>
    </Spot>
  )
}

function NewMapSheet({ onSave, onClose }) {
  const { t } = useWorld()
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!title.trim()) return
    setBusy(true)
    try {
      await onSave({ title: title.trim(), topic: topic.trim(), description: description.trim(), color: '#4f8fcf' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title={t('Новая карта знаний', 'New knowledge map')} closeLabel={t('Закрыть', 'Close')} kind={2} onClose={onClose} onSubmit={submit} foot={<Button tone="wax" type="submit" busy={busy} disabled={!title.trim()}>{t('Создать том', 'Create volume')}</Button>}>
      <div className="sheet-form">
        <Field label={t('Название курса или темы', 'Title')}>
          <Line value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} data-first />
        </Field>
        <Field label={t('Предмет', 'Subject')}>
          <Line value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={80} />
        </Field>
        <Field label={t('Описание', 'Description')}>
          <Area value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </Field>
      </div>
    </Sheet>
  )
}

function NewTopicSheet({ onSave, onClose }) {
  const { t } = useWorld()
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!title.trim()) return
    setBusy(true)
    try {
      await onSave({ title: title.trim(), description: notes.trim(), kind: 'topic', status: 'not_started' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title={t('Зажечь новую звезду-тему', 'Add a topic star')} closeLabel={t('Закрыть', 'Close')} kind={2} onClose={onClose} onSubmit={submit} foot={<Button tone="wax" type="submit" busy={busy} disabled={!title.trim()}>{t('Добавить', 'Add')}</Button>}>
      <div className="sheet-form">
        <Field label={t('Название темы', 'Topic title')}>
          <Line value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} data-first />
        </Field>
        <Field label={t('Краткий конспект', 'Short notes')}>
          <Area value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Sheet>
  )
}

function TopicSheet({ node, materials, docs, onPatch, onAddMaterial, onDeleteMaterial, onStartLink, onCreateDoc, onOpenDoc, onDelete, onClose }) {
  const { t, say } = useWorld()
  const [notes, setNotes] = useState(node.description ?? node.notes ?? '')
  const [matTitle, setMatTitle] = useState('')
  const [matUrl, setMatUrl] = useState('')
  return (
    <Sheet
      title={node.title}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      size="l"
      onClose={onClose}
      foot={
        <>
          <Button tone="quiet" icon="trash" onClick={onDelete}>{t('Удалить', 'Delete')}</Button>
          <Button tone="quiet" icon="link" onClick={onStartLink}>{t('Соединить со звездой', 'Link star')}</Button>
          <Button tone="wood" icon="quill" onClick={onCreateDoc}>{t('Новый конспект', 'New sheet')}</Button>
          <Button tone="wax" onClick={async () => { await onPatch({ description: notes }); onClose() }}>{t('Сохранить', 'Save')}</Button>
        </>
      }
    >
      <div className="sheet-form">
        <Field label={t('Степень освоения', 'Mastery status')} group>
          <Choice label={t('Статус', 'Status')} value={node.status} onChange={(status) => onPatch({ status })} options={STATUSES.map(([v, ru, en]) => ({ value: v, label: t(ru, en) }))} />
        </Field>
        <Field label={t('Заметка по теме', 'Notes')}>
          <Area value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} />
        </Field>
        {docs.length > 0 && (
          <div className="lib-mats">
            <strong>{t('Конспекты темы', 'Topic documents')}</strong>
            {docs.map((d) => (
              <button key={d.id} type="button" className="lib-mat-doc" onClick={() => onOpenDoc(d.id)}>
                <Icon name="paper" /> {d.title || t('Конспект', 'Sheet')}
              </button>
            ))}
          </div>
        )}
        <div className="lib-mats">
          <strong>{t('Материалы (ссылки и заметки)', 'Materials (links & notes)')}</strong>
          {materials.map((m) => {
            const text = m.body ?? m.content ?? ''
            return (
              <div key={m.id} className="lib-mat-row">
                {m.url ? <a href={m.url} target="_blank" rel="noreferrer">{m.title || m.url}</a> : <span>{text && text !== m.title ? `${m.title}: ${text}` : m.title}</span>}
                <Button tone="quiet" icon="close" label={t('Убрать', 'Remove')} onClick={() => onDeleteMaterial(m.id)} />
              </div>
            )
          })}
          <div className="row">
            <Line value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder={t('Название материала', 'Material title')} />
            <Line value={matUrl} onChange={(e) => setMatUrl(e.target.value)} placeholder={t('Ссылка https:// (необязательно)', 'Link https:// (optional)')} />
            <Button
              tone="wood"
              icon="plus"
              disabled={!matTitle.trim()}
              onClick={async () => {
                const link = matUrl.trim()
                try {
                  await onAddMaterial({ kind: link ? 'link' : 'note', title: matTitle.trim(), url: link || null, body: link ? '' : matTitle.trim() })
                  setMatTitle('')
                  setMatUrl('')
                } catch {
                  say({ text: t('Не удалось добавить материал. Ссылка должна начинаться с https://', 'Could not add material. Links must start with https://'), tone: 'bad' })
                }
              }}
            >
              {t('Добавить', 'Add')}
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}

function ExamsSheet({ exams, api, onChanged, onClose }) {
  const { t, say } = useWorld()
  const [selectedId, setSelectedId] = useState(exams[0]?.id ?? null)
  const [detail, setDetail] = useState(null)
  const [flipped, setFlipped] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDate, setNewDate] = useState('')
  const [q, setQ] = useState('')
  const [a, setA] = useState('')

  const loadExam = useCallback(async (id) => {
    if (!id) return setDetail(null)
    try {
      const data = await api(`/api/learning/exams/${id}`)
      setDetail(data)
      setFlipped(false)
    } catch {
      say({ text: t('Не удалось открыть экзамен', 'Could not open exam'), tone: 'bad' })
    }
  }, [api, say, t])

  useEffect(() => {
    loadExam(selectedId)
  }, [selectedId, loadExam])

  const nextCardId = detail?.queue?.[0]
  const card = detail?.list?.find((c) => c.id === nextCardId) ?? null

  const review = async (grade) => {
    if (!card) return
    try {
      await api(`/api/learning/cards/${card.id}/review`, { method: 'POST', body: { grade } })
      sound.play('paper')
      await loadExam(selectedId)
      onChanged()
    } catch {
      say({ text: t('Не удалось сохранить ответ', 'Could not record review'), tone: 'bad' })
    }
  }

  return (
    <Sheet title={t('Экзамены и карточки', 'Exams & flashcards')} closeLabel={t('Закрыть', 'Close')} kind={2} size="xl" onClose={onClose}>
      <div className="exam-wrap">
        <div className="exam-tabs">
          {exams.map((ex) => (
            <button key={ex.id} type="button" data-on={selectedId === ex.id || undefined} onClick={() => setSelectedId(ex.id)}>
              <b>{ex.title}</b>
              <small>{ex.due ? t(`К повтору: ${ex.due}`, `${ex.due} due`) : t('Всё повторено', 'All done')}</small>
            </button>
          ))}
        </div>

        {card ? (
          <div className="flashcard-area">
            <button type="button" className="flashcard" data-flipped={flipped || undefined} onClick={() => { sound.play('paper'); setFlipped((v) => !v) }}>
              <Prop name={flipped ? 'card-face' : 'card-back'} className="flashcard-bg" />
              <div className="flashcard-text">
                <small>{flipped ? t('Ответ', 'Answer') : t('Вопрос (нажмите, чтобы перевернуть)', 'Question (click to flip)')}</small>
                <p>{flipped ? card.answer : card.question}</p>
              </div>
            </button>
            {flipped && (
              <div className="flashcard-grades">
                {GRADES.map(([g, ru, en]) => (
                  <Button key={g} tone={g === 'again' ? 'danger' : g === 'good' || g === 'easy' ? 'wax' : 'wood'} onClick={() => review(g)}>
                    {t(ru, en)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : (
          detail && <p className="guild-note">{t('Все карточки этого экзамена на сегодня повторены!', 'All cards for this exam are reviewed for today!')}</p>
        )}

        {selectedId && (
          <div className="sheet-form">
            <strong>{t('Добавить карточку', 'Add flashcard')}</strong>
            <div className="row">
              <Line value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Вопрос', 'Question')} />
              <Line value={a} onChange={(e) => setA(e.target.value)} placeholder={t('Ответ', 'Answer')} />
              <Button
                tone="wax"
                disabled={!q.trim() || !a.trim()}
                onClick={async () => {
                  try {
                    await api(`/api/learning/exams/${selectedId}/cards`, { method: 'POST', body: { cards: [{ question: q.trim(), answer: a.trim() }] } })
                    setQ('')
                    setA('')
                    say(t('Карточка добавлена', 'Card added'))
                    await loadExam(selectedId)
                    onChanged()
                  } catch {
                    say({ text: t('Не удалось добавить карточку', 'Could not add card'), tone: 'bad' })
                  }
                }}
              >
                {t('Добавить', 'Add')}
              </Button>
            </div>
          </div>
        )}

        <div className="sheet-form">
          <strong>{t('Новый экзамен', 'New exam')}</strong>
          <div className="row">
            <Line value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder={t('Название экзамена', 'Exam title')} />
            <Line type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
            <Button
              tone="wood"
              disabled={!newTitle.trim()}
              onClick={async () => {
                try {
                  const created = await api('/api/learning/exams', { method: 'POST', body: { title: newTitle.trim(), exam_date: newDate || null } })
                  setNewTitle('')
                  setNewDate('')
                  onChanged()
                  setSelectedId(created.id)
                } catch {
                  say({ text: t('Не удалось создать экзамен', 'Could not create exam'), tone: 'bad' })
                }
              }}
            >
              {t('Создать', 'Create')}
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
