'use client'
// Board, "Learning" view: learning maps (folders), their topics and documents as one graph.
// Nesting is drawn as fixed lines (folder → subfolder → topic → subtopic, documents hang on
// their folder or topic). Topic dependencies are real links: Shift-drag from one topic to
// another in the same map adds "learn this first", select a link and press Delete to remove it.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useApp } from '@/components/AppContext'
import { learningApi, statusLabel, errorText } from '@/components/learning/shared'
import GraphView from './GraphView'

const DOC_BASE = 1_000_000_000
const mapNode = (id) => -Number(id)
const docNode = (id) => DOC_BASE + Number(id)
const isTopic = (id) => id > 0 && id < DOC_BASE
const STATUS_COLOR = {
  not_started: '#8e8e93',
  learning: '#007aff',
  review: '#ff9500',
  mastered: '#34c759',
}
const DEP = 'dep:'

export default function LearningBoard() {
  const { t, notify } = useApp(),
    router = useRouter()
  const [data, setData] = useState(null),
    [error, setError] = useState(null)
  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await learningApi.graph())
    } catch (err) {
      setError(err)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const nodeById = useMemo(() => new Map((data?.nodes || []).map((n) => [n.id, n])), [data])

  const items = useMemo(() => {
    if (!data) return []
    const mapTitle = new Map(data.maps.map((m) => [m.id, m.title]))
    return [
      ...data.maps
        .filter((m) => !m.archived_at)
        .map((m) => ({
          id: mapNode(m.id),
          kind: 'folder',
          title: m.title,
          meta: t('папка обучения', 'learning folder'),
          color: m.color,
          done: false,
          raw: { type: 'map', ...m },
        })),
      ...data.nodes.map((n) => ({
        id: n.id,
        kind: 'topic',
        title: n.title,
        meta: statusLabel(n.status, t) + ' · ' + (mapTitle.get(n.map_id) || ''),
        color: STATUS_COLOR[n.status],
        done: n.status === 'mastered',
        raw: { type: 'node', ...n },
      })),
      ...data.docs.map((d) => ({
        id: docNode(d.id),
        kind: 'doc',
        title: d.title || t('Без названия', 'Untitled'),
        meta: t('документ', 'document'),
        color: '#2b579a',
        done: false,
        raw: { type: 'doc', ...d },
      })),
    ]
  }, [data, t])

  const structure = useMemo(() => {
    if (!data) return []
    const maps = new Set(data.maps.filter((m) => !m.archived_at).map((m) => m.id))
    const out = []
    for (const m of data.maps)
      if (m.parent_id != null && maps.has(m.parent_id) && maps.has(m.id))
        out.push({
          id: 'nest-map:' + m.id,
          from_id: mapNode(m.parent_id),
          to_id: mapNode(m.id),
          fixed: true,
        })
    for (const n of data.nodes) {
      if (n.parent_id != null && nodeById.has(n.parent_id))
        out.push({ id: 'nest-node:' + n.id, from_id: n.parent_id, to_id: n.id, fixed: true })
      else if (maps.has(n.map_id))
        out.push({ id: 'in-map:' + n.id, from_id: mapNode(n.map_id), to_id: n.id, fixed: true })
    }
    for (const d of data.docs) {
      if (d.node_id != null && nodeById.has(d.node_id))
        out.push({ id: 'doc-node:' + d.id, from_id: d.node_id, to_id: docNode(d.id), fixed: true })
      else if (d.map_id != null && maps.has(d.map_id))
        out.push({
          id: 'doc-map:' + d.id,
          from_id: mapNode(d.map_id),
          to_id: docNode(d.id),
          fixed: true,
        })
    }
    return out
  }, [data, nodeById])

  const adapter = useMemo(
    () => ({
      listLinks: async () =>
        (data?.edges || []).map((e) => ({ id: DEP + e.id, from_id: e.from_id, to_id: e.to_id })),
      async createLink(from, to) {
        const map = nodeById.get(from)?.map_id
        try {
          const edge = await learningApi.createEdge(map, from, to)
          return { id: DEP + edge.id, from_id: edge.from_id, to_id: edge.to_id }
        } catch (err) {
          notify(
            errorText(err, t, t('Не удалось связать темы', 'Could not link the topics')),
            'error',
          )
          err.shown = true
          throw err
        }
      },
      deleteLink: (id) => learningApi.deleteEdge(String(id).slice(DEP.length)),
    }),
    [data, nodeById, notify, t],
  )

  const canConnect = (a, b) => {
    if (!isTopic(a) || !isTopic(b))
      return t(
        'Здесь связи — это зависимости тем: «сначала изучить эту». Тяните с Shift от темы к теме одной карты.',
        'Links here are topic dependencies ("learn this first"). Shift-drag from topic to topic in one map.',
      )
    if (nodeById.get(a)?.map_id !== nodeById.get(b)?.map_id)
      return t(
        'Зависимость связывает темы одной карты',
        'A dependency joins topics of the same map',
      )
    return null
  }

  function open(item) {
    const r = item.raw
    if (r.type === 'map') router.push('/app/learning/' + r.id)
    else if (r.type === 'node') router.push(`/app/learning/${r.map_id}?node=${r.id}`)
    else router.push('/app/learning/doc/' + r.id)
  }

  return (
    <GraphView
      key={data ? 'ready' : 'loading'}
      items={items}
      structure={structure}
      canConnect={canConnect}
      directed
      loading={!data && !error}
      error={error}
      onRetry={load}
      adapter={adapter}
      onOpen={open}
      empty={
        <>
          <h2>{t('Обучение пока пустое', 'Learning is empty so far')}</h2>
          <p className="muted">
            {t(
              'Создайте папку обучения, темы и документы — здесь они станут точками, а вложенность и зависимости — линиями.',
              'Create learning folders, topics and documents: they become dots here, nesting and dependencies become lines.',
            )}
          </p>
        </>
      }
    />
  )
}
