'use client'
// The world map: folders are fortified cities and castles, tasks are villages and camps,
// links between them are hand-drawn roads across the parchment table.
import { useMemo, useRef, useState } from 'react'
import { useData, useStore } from '../../data/store'
import { useTasks } from '../../data/tasks'
import { count, fold, isQuest, match } from '../../data/words'
import { hash } from '../../engine/math'
import { Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { TaskSheet } from '../../ui/TaskSheet'
import { Button, Icon, Line, Prop } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './board.css'

const SHOTS = {
  map: {
    focus: 1.0,
    look: false,
    lean: 0,
    phone: { rect: [840, 0, 1848, 1512], fit: 'cover', look: true, frames: [720, 1344, 1960] },
  },
}
const CITY_PROPS = ['map-castle', 'map-city', 'map-tower', 'map-mountains', 'map-forest']
const TOWN_PROPS = ['map-village', 'map-camp', 'map-ruins']

export default function Board() {
  useBed('tower')
  return (
    <Room shots={SHOTS} light={[0.5, 0.5]} className="cartography">
      <Plate name="map_table">
        <Motes kind="dust" box={[300, 80, 2380, 1420]} near={[0.9, 1.3]} power={0.32} />
        <Light at={[1344, 720]} kind="candle" color={[1, 0.84, 0.56]} reach={1550} power={0.32} />
        <WorldMap />
      </Plate>
    </Room>
  )
}

function WorldMap() {
  const { t, api, say } = useWorld()
  const store = useStore()
  const tasks = useTasks()
  const { data: taskLinks, load: reloadTaskLinks } = useData('/api/tasks/links')
  const { data: folderLinks, load: reloadFolderLinks } = useData('/api/folders/links')

  const [layer, setLayer] = useState('all') // all | cities | towns
  const [query, setQuery] = useState('')
  const [roadStart, setRoadStart] = useState(null) // { kind: 'task'|'folder', id, name }
  const [openTask, setOpenTask] = useState(null)
  const [overrides, setOverrides] = useState({})
  const dragRef = useRef(null)
  const suppressClickRef = useRef(false)
  const canvasRef = useRef(null)

  const q = fold(query.trim())
  const clampX = (v) => Math.max(90, Math.min(1810, Number(v)))
  const clampY = (v) => Math.max(90, Math.min(1150, Number(v)))
  const cities = useMemo(() => {
    if (layer === 'towns') return []
    return tasks.folders
      .filter((f) => !q || match(f.name, q) >= 0)
      .map((f, i) => {
        const key = `f:${f.id}`
        const pos = overrides[key]
        const rawX = pos?.x ?? f.canvas_x ?? 420 + (i % 4) * 420
        const rawY = pos?.y ?? f.canvas_y ?? 260 + Math.floor(i / 4) * 340
        const x = Number.isFinite(Number(rawX)) ? clampX(rawX) : 420 + (i % 4) * 420
        const y = Number.isFinite(Number(rawY)) ? clampY(rawY) : 260 + Math.floor(i / 4) * 340
        return { ...f, key, x, y, prop: CITY_PROPS[hash(f.id) % CITY_PROPS.length] }
      })
  }, [tasks.folders, layer, q, overrides])

  const towns = useMemo(() => {
    if (layer === 'cities') return []
    return tasks.list
      .filter((x) => !isQuest(x) && !x.completed)
      .filter((x) => !q || match(x.title, q) >= 0)
      .slice(0, 24)
      .map((task, i) => {
        const key = `t:${task.id}`
        const pos = overrides[key]
        const rawX = pos?.x ?? task.canvas_x ?? 360 + (i % 5) * 360
        const rawY = pos?.y ?? task.canvas_y ?? 520 + Math.floor(i / 5) * 260
        const x = Number.isFinite(Number(rawX)) ? clampX(rawX) : 360 + (i % 5) * 360
        const y = Number.isFinite(Number(rawY)) ? clampY(rawY) : 520 + Math.floor(i / 5) * 260
        return { ...task, key, x, y, prop: TOWN_PROPS[hash(task.id) % TOWN_PROPS.length] }
      })
  }, [tasks.list, layer, q, overrides])

  const cityById = useMemo(() => new Map(cities.map((c) => [Number(c.id), c])), [cities])
  const townById = useMemo(() => new Map(towns.map((x) => [Number(x.id), x])), [towns])

  const startDrag = (kind, item) => (e) => {
    if (roadStart || e.button) return
    e.stopPropagation()
    const box = canvasRef.current.getBoundingClientRect()
    dragRef.current = { kind, id: item.id, key: item.key, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y, box, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onMove = (e) => {
    const d = dragRef.current
    if (!d) return
    e.stopPropagation()
    const dx = ((e.clientX - d.startX) / d.box.width) * 1900
    const dy = ((e.clientY - d.startY) / d.box.height) * 1240
    if (Math.hypot(dx, dy) > 8) d.moved = true
    if (!d.moved) return
    const x = Math.max(90, Math.min(1810, Math.round(d.origX + dx)))
    const y = Math.max(90, Math.min(1150, Math.round(d.origY + dy)))
    d.x = x
    d.y = y
    setOverrides((old) => ({ ...old, [d.key]: { x, y } }))
  }
  const endDrag = async () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d?.moved) return
    suppressClickRef.current = true
    setTimeout(() => { suppressClickRef.current = false }, 220)
    const url = d.kind === 'folder' ? '/api/folders/canvas' : '/api/tasks/canvas'
    try {
      await api(url, { method: 'PUT', body: { positions: [{ id: d.id, x: d.x, y: d.y }] } })
      sound.play('stone')
      store.refresh(d.kind === 'folder' ? '/api/folders' : '/api/tasks')
    } catch {
      say({ text: t('Не удалось сохранить положение', 'Could not save position'), tone: 'bad' })
    }
  }

  const pickRoadNode = async (kind, id, name) => {
    if (!roadStart) return false
    if (roadStart.kind !== kind || roadStart.id === id) {
      setRoadStart(null)
      return true
    }
    const url = kind === 'folder' ? '/api/folders/links' : '/api/tasks/links'
    try {
      await api(url, { method: 'POST', body: { from_id: roadStart.id, to_id: id } })
      sound.play('chime')
      if (kind === 'folder') reloadFolderLinks()
      else reloadTaskLinks()
      say(t(`Дорога к «${name}» проложена`, `Road to "${name}" drawn`))
    } catch {
      say({ text: t('Не удалось проложить дорогу', 'Could not draw road'), tone: 'bad' })
    } finally {
      setRoadStart(null)
    }
    return true
  }

  const deleteRoad = async (kind, id) => {
    try {
      await api(kind === 'folder' ? `/api/folders/links/${id}` : `/api/tasks/links/${id}`, { method: 'DELETE' })
      sound.play('paper')
      if (kind === 'folder') reloadFolderLinks()
      else reloadTaskLinks()
    } catch {
      say({ text: t('Не удалось убрать дорогу', 'Could not remove road'), tone: 'bad' })
    }
  }

  return (
    <Spot rect={[410, 82, 2020, 1420]} near={1.0} className="map-stage">
      <header className="map-bar">
        <div className="map-layers">
          {[
            ['all', t('Вся карта', 'Full map')],
            ['cities', t('Города (папки)', 'Cities (folders)')],
            ['towns', t('Поселения (задачи)', 'Towns (tasks)')],
          ].map(([k, label]) => (
            <button key={k} type="button" data-on={layer === k || undefined} onClick={() => setLayer(k)}>
              {label}
            </button>
          ))}
        </div>
        <Line value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Найти на карте…', 'Find on map…')} className="map-search" />
        <Button tone="wax" icon="plus" onClick={() => setOpenTask({})}>
          {t('Новое поселение', 'New task')}
        </Button>
      </header>

      {roadStart && (
        <div className="map-road-hint" role="status">
          <span>
            {t(
              `Выберите ${roadStart.kind === 'folder' ? 'город' : 'поселение'}, чтобы проложить дорогу от «${roadStart.name}»`,
              `Pick another ${roadStart.kind === 'folder' ? 'city' : 'town'} to connect from "${roadStart.name}"`,
            )}
          </span>
          <Button tone="quiet" icon="close" onClick={() => setRoadStart(null)}>
            {t('Отмена', 'Cancel')}
          </Button>
        </div>
      )}

      <div className="map-canvas" ref={canvasRef} onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {/* Cartographic sea ornaments drawn in multiply */}
        <Prop name="map-rose" className="map-deco map-rose" />
        <Prop name="map-ship" className="map-deco map-ship" />

        {/* Roads SVG */}
        <svg viewBox="0 0 1900 1240" className="map-roads">
          {(folderLinks ?? []).map((l) => {
            const a = cityById.get(Number(l.from_id))
            const b = cityById.get(Number(l.to_id))
            if (!a || !b) return null
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2 - 42
            return (
              <g key={`fl-${l.id}`} className="map-road-group">
                <path d={`M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`} className="map-road-major" />
                <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2 - 20} r="13" className="map-road-cut" onClick={() => deleteRoad('folder', l.id)}>
                  <title>{t('Убрать дорогу', 'Remove road')}</title>
                </circle>
              </g>
            )
          })}
          {(taskLinks ?? []).map((l) => {
            const a = townById.get(Number(l.from_id))
            const b = townById.get(Number(l.to_id))
            if (!a || !b) return null
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2 + 28
            return (
              <g key={`tl-${l.id}`} className="map-road-group">
                <path d={`M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`} className="map-road-minor" />
                <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2 + 14} r="11" className="map-road-cut" onClick={() => deleteRoad('task', l.id)}>
                  <title>{t('Убрать дорогу', 'Remove road')}</title>
                </circle>
              </g>
            )
          })}
        </svg>

        {/* Cities (folders) */}
        {cities.map((c) => (
          <div
            key={c.key}
            className="map-node map-city"
            data-still=""
            style={{ left: `${(c.x / 1900) * 100}%`, top: `${(c.y / 1240) * 100}%` }}
            onPointerDown={startDrag('folder', c)}
            onClick={() => {
              if (suppressClickRef.current) return
              pickRoadNode('folder', c.id, c.name)
            }}
          >
            <Prop name={c.prop} className="map-ink" />
            <span className="map-label">
              <b>{c.name}</b>
              <button
                type="button"
                className="map-road-btn"
                title={t('Проложить дорогу от города', 'Draw road from city')}
                aria-label={`${t('Дорога от', 'Road from')} ${c.name}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  setRoadStart({ kind: 'folder', id: c.id, name: c.name })
                }}
              >
                <Icon name="path" size="0.9em" />
              </button>
            </span>
          </div>
        ))}

        {/* Towns (open tasks) */}
        {towns.map((task) => (
          <div
            key={task.key}
            className="map-node map-town"
            data-still=""
            data-urgent={task.priority === 'high' || undefined}
            style={{ left: `${(task.x / 1900) * 100}%`, top: `${(task.y / 1240) * 100}%` }}
            onPointerDown={startDrag('task', task)}
            onClick={async () => {
              if (suppressClickRef.current) return
              if (await pickRoadNode('task', task.id, task.title)) return
              setOpenTask(task)
            }}
          >
            <Prop name={task.prop} className="map-ink" />
            <span className="map-label">
              <b>{task.title}</b>
              <button
                type="button"
                className="map-road-btn"
                title={t('Проложить дорогу от задачи', 'Draw road from task')}
                aria-label={`${t('Дорога от', 'Road from')} ${task.title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  setRoadStart({ kind: 'task', id: task.id, name: task.title })
                }}
              >
                <Icon name="path" size="0.9em" />
              </button>
            </span>
          </div>
        ))}
      </div>

      <footer className="map-legend">
        <span>{count(cities.length, t, ['город', 'города', 'городов'], ['city', 'cities'])}</span>
        <span>·</span>
        <span>{count(towns.length, t, ['поселение', 'поселения', 'поселений'], ['town', 'towns'])}</span>
        <span>·</span>
        <span>{t('Перетаскивайте поселения мышью, нажимайте на значок тропы для связи', 'Drag settlements to arrange, press the path icon to draw roads')}</span>
      </footer>

      {openTask && <TaskSheet task={openTask} onClose={() => setOpenTask(null)} />}
    </Spot>
  )
}
