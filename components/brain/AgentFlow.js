'use client'
// The agent team as a node editor (React Flow): every agent is a card, an arrow says who hands
// work to whom. Saving also rewrites team.md, the file the agents read.
import '@xyflow/react/dist/base.css'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
} from '@xyflow/react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { officeLink } from '../matter/MatterBrainHub'
import { useMotionOff } from '../motion'
import { Button, ErrorState, Input, LoadingState, Select } from '../ui'
import AnimatedSvgEdge from '../vendor/react-flow-ui/AnimatedSvgEdge'
import { APPS, APP_BY_KEY, AppLogo } from './apps'

// phones start closer in: the text must be readable, the rest is one swipe away
const fitOptions = () => ({ padding: '28px', maxZoom: 1, minZoom: innerWidth < 640 ? 0.62 : 0.3 })
const arrow = { type: MarkerType.ArrowClosed, width: 16, height: 16 }

function AgentNode({ data }) {
  const { t } = useApp()
  const app = APP_BY_KEY[data.app]
  return (
    <div className={`agent-node ${data.enabled ? '' : 'is-paused'}`} style={{ '--app': app.color }}>
      <Handle type="target" position={Position.Left} />
      <header>
        <span className="agent-logo">
          <AppLogo app={data.app} size={20} />
        </span>
        <span className="agent-title">
          <strong>{data.name}</strong>
          <span>{t(...app.name)}</span>
        </span>
        {!data.enabled && <Icon name="pause" size={15} />}
      </header>
      {data.role && <p>{data.role}</p>}
      <Handle type="source" position={Position.Right} />
    </div>
  )
}
const nodeTypes = { agent: AgentNode }
const edgeTypes = { flow: AnimatedSvgEdge }

const toNodes = (agents) =>
  agents.map(({ id, x, y, ...data }) => ({ id, type: 'agent', position: { x, y }, data }))
const toEdges = (links) =>
  links.map((link) => ({
    id: `${link.from}>${link.to}`,
    type: 'flow',
    source: link.from,
    target: link.to,
    label: link.label,
    markerEnd: arrow,
  }))
const toDocument = (nodes, edges) => ({
  agents: nodes.map(({ id, position, data }) => ({
    id,
    ...data,
    x: Math.round(position.x),
    y: Math.round(position.y),
  })),
  links: edges.map((edge) => ({ from: edge.source, to: edge.target, label: edge.label || '' })),
})

export default function AgentFlow({ onSaved }) {
  const { t, notify, style } = useApp(),
    still = useMotionOff(),
    [nodes, setNodes, onNodesChange] = useNodesState([]),
    [edges, setEdges, onEdgesChange] = useEdgesState([]),
    [version, setVersion] = useState(null),
    [saved, setSaved] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    flow = useRef(null),
    canvas = useRef(null)

  const ready = version !== null

  const load = useCallback(() => {
    setError(null)
    api('/api/brain/team')
      .then((team) => {
        const nextNodes = toNodes(team.document.agents),
          nextEdges = toEdges(team.document.links)
        setNodes(nextNodes)
        setEdges(nextEdges)
        setVersion(team.version)
        // version 0 is the starter scheme: it still has to be saved once to make team.md
        setSaved(team.version ? JSON.stringify(toDocument(nextNodes, nextEdges)) : '')
      })
      .catch(setError)
  }, [setNodes, setEdges])
  useEffect(load, [load])

  const node = nodes.find((item) => item.selected),
    edge = node ? null : edges.find((item) => item.selected),
    dirty = JSON.stringify(toDocument(nodes, edges)) !== saved,
    nameless = nodes.some((item) => !item.data.name.trim())

  // work flows along an arrow only when the agents at both ends are active
  const shownEdges = useMemo(() => {
    const byId = new Map(nodes.map((item) => [item.id, item.data]))
    return edges.map((item) => {
      const from = byId.get(item.source),
        to = byId.get(item.target)
      return {
        ...item,
        data: {
          active: Boolean(from?.enabled && to?.enabled),
          moving: !still,
          color: APP_BY_KEY[to?.app]?.color,
        },
      }
    })
  }, [nodes, edges, still])

  // keep the whole scheme in view when the canvas changes size (a turned phone, a resized window)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth) flow.current?.fitView(fitOptions())
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ready])

  const patch = (change) =>
    setNodes((list) =>
      list.map((item) =>
        item.id === node.id ? { ...item, data: { ...item.data, ...change } } : item,
      ),
    )
  const connect = useCallback(
    (link) => {
      if (link.source === link.target) return
      setEdges((list) =>
        addEdge(
          {
            ...link,
            id: `${link.source}>${link.target}`,
            type: 'flow',
            label: '',
            markerEnd: arrow,
          },
          list,
        ),
      )
    },
    [setEdges],
  )
  function add() {
    const id = 'a' + Date.now().toString(36)
    const bottom = nodes.reduce((max, item) => Math.max(max, item.position.y), -140)
    setNodes((list) => [
      ...list.map((item) => ({ ...item, selected: false })),
      {
        id,
        type: 'agent',
        position: { x: 0, y: bottom + 140 },
        selected: true,
        data: {
          app: 'claude',
          name: t('Новый агент', 'New agent'),
          role: '',
          instructions: '',
          enabled: true,
        },
      },
    ])
    setEdges((list) => list.map((item) => ({ ...item, selected: false })))
    requestAnimationFrame(() => flow.current?.fitView(fitOptions()))
  }
  function remove() {
    if (node) {
      setEdges((list) => list.filter((x) => x.source !== node.id && x.target !== node.id))
      setNodes((list) => list.filter((x) => x.id !== node.id))
    } else setEdges((list) => list.filter((x) => x.id !== edge.id))
  }
  async function save() {
    setBusy(true)
    const document = toDocument(nodes, edges)
    try {
      const result = await api('/api/brain/team', { method: 'PUT', body: { document, version } })
      setVersion(result.version)
      setSaved(JSON.stringify(document))
      notify(t('Схема сохранена, team.md обновлён', 'Scheme saved, team.md updated'))
      onSaved()
    } catch (cause) {
      notify(
        cause.code === 'VERSION_CONFLICT'
          ? t(
              'Схему уже изменили в другой вкладке. Обнови страницу',
              'The scheme changed in another tab. Reload the page',
            )
          : t('Не удалось сохранить схему', 'Could not save the scheme'),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  if (error) return <ErrorState error={error} onRetry={load} t={t} />
  if (!ready) return <LoadingState variant="cards" />
  return (
    <>
      <div className="agent-bar">
        <p>
          {t(
            'Нажми на агента, чтобы настроить, тяни от точки к точке, чтобы связать. Схема задаёт роли, но сама агентов пока не запускает',
            'Press an agent to set it up, drag from dot to dot to connect. The scheme sets roles; it does not start agents yet',
          )}
        </p>
        <Button onClick={add} disabled={nodes.length >= 30}>
          <Icon name="plus" />
          {t('Агент', 'Agent')}
        </Button>
        <Button variant="primary" onClick={save} disabled={!dirty || busy || nameless}>
          {t('Сохранить', 'Save')}
        </Button>
      </div>
      <div className={`agent-board ${node || edge ? 'has-panel' : ''}`}>
        <div className="agent-canvas" ref={canvas}>
          <ReactFlow
            nodes={nodes}
            edges={shownEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={connect}
            onInit={(instance) => (flow.current = instance)}
            deleteKeyCode={['Delete', 'Backspace']}
            fitView
            fitViewOptions={fitOptions()}
            minZoom={0.3}
            elevateNodesOnSelect={false}
          >
            <Background gap={22} size={1.4} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {(node || edge) && (
          <aside className="agent-panel" aria-label={t('Настройки', 'Settings')}>
            {node ? (
              <>
                <label className="field">
                  {t('Имя', 'Name')}
                  <Input
                    value={node.data.name}
                    maxLength={60}
                    onChange={(event) => patch({ name: event.target.value })}
                  />
                </label>
                <div className="field">
                  {t('Кто это', 'Which AI')}
                  <Select
                    value={node.data.app}
                    onChange={(app) => patch({ app })}
                    options={APPS.map((app) => ({ value: app.key, label: t(...app.name) }))}
                    aria-label={t('Кто это', 'Which AI')}
                  />
                </div>
                <label className="field">
                  {t('Роль', 'Role')}
                  <Input
                    value={node.data.role}
                    maxLength={160}
                    onChange={(event) => patch({ role: event.target.value })}
                  />
                </label>
                <label className="field">
                  {t('Инструкция', 'Instructions')}
                  <textarea
                    className="input"
                    rows={6}
                    maxLength={4000}
                    value={node.data.instructions}
                    onChange={(event) => patch({ instructions: event.target.value })}
                  />
                </label>
                <label className="agent-toggle">
                  <input
                    type="checkbox"
                    checked={node.data.enabled}
                    onChange={(event) => patch({ enabled: event.target.checked })}
                  />
                  {t('Работает (иначе на паузе)', 'Active (otherwise paused)')}
                </label>
                {style === 'matter' && node.data.app !== 'human' && (
                  <Link className="m-button" href={officeLink(node.data.app)}>
                    {t('Посмотреть в офисе', 'See in the office')}
                  </Link>
                )}
              </>
            ) : edge ? (
              <label className="field">
                {t('Что передаёт', 'What it hands over')}
                <Input
                  value={edge.label || ''}
                  maxLength={80}
                  onChange={(event) => {
                    const text = event.target.value
                    setEdges((list) =>
                      list.map((x) => (x.id === edge.id ? { ...x, label: text } : x)),
                    )
                  }}
                />
              </label>
            ) : null}
            <Button variant="danger" onClick={remove}>
              <Icon name="trash" />
              {node ? t('Убрать агента', 'Remove agent') : t('Убрать связь', 'Remove link')}
            </Button>
          </aside>
        )}
      </div>
    </>
  )
}
