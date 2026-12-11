'use client'
// Frame of the learning section: a folder tree on the left (maps are folders, nested maps
// are subfolders, documents are files) and the page on the right. Like a file explorer:
// expand/collapse, drag to move, rename in place, search titles and document text.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useApp } from '@/components/AppContext'
import { Button, Dialog } from '@/components/ui'
import Icon from '@/components/Icon'
import MapEditor from './MapEditor'
import { learningApi, errorText } from './shared'
import './learning.css'
import './docs/docs.css'

const OPEN_KEY = 'chronicle.learning.tree.open'
const TreeContext = createContext(null)
export const useLearningTree = () => useContext(TreeContext)

function activeFrom(pathname) {
  let m = pathname.match(/^\/app\/learning\/doc\/(\d+)/)
  if (m) return { kind: 'doc', id: Number(m[1]) }
  m = pathname.match(/^\/app\/learning\/(\d+)/)
  if (m) return { kind: 'map', id: Number(m[1]) }
  return null
}

function wordError(err, t) {
  switch (err?.message) {
    case 'DOCX_TYPE':
      return t('Нужен файл Word в формате .docx', 'Pick a Word file in .docx format')
    case 'DOCX_SIZE':
      return t(
        'Файл больше 15 МБ — слишком большой для импорта',
        'The file is over 15 MB, too large to import',
      )
    case 'DOCX_READ':
      return t('Не получилось прочитать этот файл Word', 'Could not read this Word file')
    default:
      return errorText(
        err,
        t,
        t('Не удалось импортировать документ', 'Could not import the document'),
      )
  }
}

export function DocGlyph({ size = 16 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  )
}
function FolderGlyph({ open, color }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" style={{ color }}>
      {open ? (
        <path
          fill="currentColor"
          opacity="0.9"
          d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1H8.5a2 2 0 0 0-1.9 1.4L4 19.5A2 2 0 0 1 3 18zm4.6 4.6A1 1 0 0 1 8.5 11H21a1 1 0 0 1 1 1.3l-2.2 6.4A2 2 0 0 1 17.9 20H5.1z"
        />
      ) : (
        <path
          fill="currentColor"
          opacity="0.9"
          d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2.2 2.2h7.2A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"
        />
      )}
    </svg>
  )
}

export default function LearningLayout({ children }) {
  const { t, notify } = useApp(),
    router = useRouter(),
    pathname = usePathname()
  const [tree, setTree] = useState(null),
    [error, setError] = useState(null),
    [open, setOpen] = useState(() => new Set()),
    [query, setQuery] = useState(''),
    [found, setFound] = useState(null),
    [drawer, setDrawer] = useState(false),
    [renaming, setRenaming] = useState(null),
    [menu, setMenu] = useState(null),
    [editingMap, setEditingMap] = useState(null),
    [confirmDoc, setConfirmDoc] = useState(null),
    [drag, setDrag] = useState(null),
    [dropTarget, setDropTarget] = useState(null),
    [busy, setBusy] = useState(false)
  const fileInput = useRef(null),
    importTarget = useRef(null)
  const active = activeFrom(pathname)

  const reload = useCallback(async () => {
    try {
      setTree(await learningApi.tree())
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  // Pages change data (new topic, mastered status…): refresh percentages on navigation.
  useEffect(() => {
    if (tree) reload()
    setDrawer(false)
    setMenu(null)
  }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      setOpen(new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')))
    } catch {}
  }, [])
  const saveOpen = (next) => {
    setOpen(next)
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...next]))
    } catch {}
  }
  const toggle = (id) => {
    const next = new Set(open)
    next.has(id) ? next.delete(id) : next.add(id)
    saveOpen(next)
  }

  const maps = useMemo(() => tree?.maps || [], [tree])
  const docs = useMemo(() => tree?.docs || [], [tree])
  const mapById = useMemo(() => new Map(maps.map((m) => [m.id, m])), [maps])
  const ancestors = useCallback(
    (mapId) => {
      const out = []
      let cursor = mapById.get(mapId)
      while (cursor && out.length < 8) {
        out.push(cursor.id)
        cursor = cursor.parent_id != null ? mapById.get(cursor.parent_id) : null
      }
      return out
    },
    [mapById],
  )
  // Open the folders that lead to what is on screen.
  useEffect(() => {
    if (!tree || !active) return
    const mapId = active.kind === 'map' ? active.id : docs.find((d) => d.id === active.id)?.map_id
    if (mapId == null) return
    const need = ancestors(mapId).filter((id) => id !== active.id || active.kind === 'doc')
    if (need.some((id) => !open.has(id))) saveOpen(new Set([...open, ...need]))
  }, [tree, pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // Search: titles here, document text on the server.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return setFound(null)
    let alive = true
    const timer = setTimeout(() => {
      learningApi
        .docs(q)
        .then((list) => alive && setFound(list))
        .catch(() => alive && setFound([]))
    }, 250)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  // ---------- actions ----------
  const currentMapId =
    active?.kind === 'map'
      ? active.id
      : active?.kind === 'doc'
        ? (docs.find((d) => d.id === active.id)?.map_id ?? null)
        : null

  async function createDoc(mapId = currentMapId, extra = {}) {
    setBusy(true)
    try {
      const doc = await learningApi.createDoc({
        title: '',
        ...(mapId != null ? { map_id: mapId } : {}),
        ...extra,
      })
      router.push('/app/learning/doc/' + doc.id)
      reload()
      return doc
    } catch (err) {
      notify(
        errorText(err, t, t('Не удалось создать документ', 'Could not create the document')),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }
  function importWord(mapId = currentMapId, nodeId = null) {
    importTarget.current = { mapId, nodeId }
    fileInput.current?.click()
  }
  async function onWordFile(file) {
    if (!file) return
    const { mapId, nodeId } = importTarget.current || {}
    setBusy(true)
    const toast = t('Читаю документ Word…', 'Reading the Word document…')
    notify(toast)
    try {
      const { importDocx } = await import('./docs/importDocx')
      const { title, document, skippedImages } = await importDocx(file)
      const doc = await learningApi.createDoc({
        title,
        document,
        ...(mapId != null ? { map_id: mapId } : {}),
        ...(nodeId != null ? { node_id: nodeId } : {}),
      })
      router.push('/app/learning/doc/' + doc.id)
      reload()
      notify(
        skippedImages
          ? t(
              `Импортировано. Картинок не удалось перенести: ${skippedImages}`,
              `Imported. Pictures that could not be carried over: ${skippedImages}`,
            )
          : t('Документ импортирован', 'Document imported'),
      )
    } catch (err) {
      notify(wordError(err, t), 'error')
    } finally {
      setBusy(false)
    }
  }
  async function moveItem(item, mapId) {
    if (!item) return
    if (item.kind === 'map') {
      if (item.id === mapId || (mapId != null && ancestors(mapId).includes(item.id))) return
      if ((mapById.get(item.id)?.parent_id ?? null) === mapId) return
      try {
        await learningApi.updateMap(item.id, { parent_id: mapId })
      } catch (err) {
        return notify(
          err?.code === 'DEPTH_LIMIT'
            ? t('Вложенность — не больше 4 уровней', 'Nesting is limited to 4 levels')
            : errorText(err, t, t('Не удалось переместить папку', 'Could not move the folder')),
          'error',
        )
      }
    } else {
      if ((docs.find((d) => d.id === item.id)?.map_id ?? null) === mapId) return
      try {
        await learningApi.updateDoc(item.id, { map_id: mapId })
      } catch (err) {
        return notify(
          errorText(err, t, t('Не удалось переместить документ', 'Could not move the document')),
          'error',
        )
      }
    }
    if (mapId != null) saveOpen(new Set([...open, mapId]))
    await reload()
    router.refresh()
  }
  async function rename(item, title) {
    setRenaming(null)
    title = title.trim()
    if (!title) return
    try {
      if (item.kind === 'map') await learningApi.updateMap(item.id, { title })
      else if (active?.kind === 'doc' && active.id === item.id) {
        // The open editor owns this document's version: let it save the new title.
        window.dispatchEvent(
          new CustomEvent('learning-doc-rename', { detail: { id: item.id, title } }),
        )
        patchDoc(item.id, { title })
        return
      } else {
        const doc = await learningApi.doc(item.id)
        await learningApi.updateDoc(item.id, { title, version: doc.version })
      }
      await reload()
    } catch (err) {
      notify(errorText(err, t, t('Не удалось переименовать', 'Could not rename')), 'error')
    }
  }
  async function removeDoc(doc) {
    setConfirmDoc(null)
    try {
      await learningApi.deleteDoc(doc.id)
      notify(t('Документ удалён', 'Document deleted'))
      await reload()
      if (active?.kind === 'doc' && active.id === doc.id)
        router.push(doc.map_id ? '/app/learning/' + doc.map_id : '/app/learning')
    } catch (err) {
      notify(
        errorText(err, t, t('Не удалось удалить документ', 'Could not delete the document')),
        'error',
      )
    }
  }
  const patchDoc = useCallback((id, patch) => {
    setTree((tr) =>
      tr ? { ...tr, docs: tr.docs.map((d) => (d.id === id ? { ...d, ...patch } : d)) } : tr,
    )
  }, [])

  // ---------- drag and drop ----------
  const dragProps = (item) => ({
    draggable: renaming?.id !== item.id,
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', item.kind + ':' + item.id)
      setDrag(item)
    },
    onDragEnd: () => {
      setDrag(null)
      setDropTarget(null)
    },
  })
  const dropProps = (mapId) => ({
    onDragOver: (e) => {
      if (!drag) return
      if (
        drag.kind === 'map' &&
        (drag.id === mapId || (mapId != null && ancestors(mapId).includes(drag.id)))
      )
        return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      if (dropTarget !== (mapId ?? 'root')) setDropTarget(mapId ?? 'root')
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget))
        setDropTarget((d) => (d === (mapId ?? 'root') ? null : d))
    },
    onDrop: (e) => {
      e.preventDefault()
      e.stopPropagation()
      const item = drag
      setDrag(null)
      setDropTarget(null)
      moveItem(item, mapId)
    },
  })

  // ---------- rendering ----------
  const q = query.trim().toLowerCase()
  const childrenOf = (parent, archived = false) =>
    maps.filter(
      (m) => m.parent_id === parent && (parent != null || Boolean(m.archived_at) === archived),
    )
  const docsOf = (mapId) => docs.filter((d) => d.map_id === mapId)

  function RowMenu({ item }) {
    const isMap = item.kind === 'map'
    const close = () => setMenu(null)
    return (
      <div className="lt-menu glass" role="menu" onPointerDown={(e) => e.stopPropagation()}>
        {isMap && (
          <>
            <button role="menuitem" onClick={() => (close(), createDoc(item.id))}>
              <DocGlyph /> {t('Новый документ', 'New document')}
            </button>
            <button role="menuitem" onClick={() => (close(), importWord(item.id))}>
              <Icon name="download" size={16} /> {t('Импорт из Word', 'Import from Word')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                close()
                const m = mapById.get(item.id)
                setEditingMap({ parent_id: item.id, color: m?.color })
              }}
            >
              <Icon name="folder" size={16} /> {t('Новая подпапка', 'New subfolder')}
            </button>
          </>
        )}
        <button role="menuitem" onClick={() => (close(), setRenaming(item))}>
          <Icon name="edit" size={16} /> {t('Переименовать', 'Rename')}
        </button>
        {isMap && (
          <button
            role="menuitem"
            onClick={() => (close(), router.push('/app/learning/' + item.id))}
          >
            <Icon name="graph" size={16} /> {t('Открыть карту', 'Open the map')}
          </button>
        )}
        {!isMap && (
          <>
            {item.map_id != null && (
              <button role="menuitem" onClick={() => (close(), moveItem(item, null))}>
                <Icon name="back" size={16} /> {t('Вынести из папки', 'Move out of the folder')}
              </button>
            )}
            <button
              role="menuitem"
              className="danger"
              onClick={() => (close(), setConfirmDoc(item))}
            >
              <Icon name="trash" size={16} /> {t('Удалить', 'Delete')}
            </button>
          </>
        )}
      </div>
    )
  }

  function Title({ item, title }) {
    if (renaming?.kind === item.kind && renaming.id === item.id)
      return (
        <input
          className="lt-rename"
          autoFocus
          defaultValue={title}
          maxLength={item.kind === 'map' ? 120 : 160}
          aria-label={t('Новое название', 'New name')}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => rename(item, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setRenaming(null)
          }}
        />
      )
    return <span className="lt-title">{title || t('Без названия', 'Untitled')}</span>
  }

  function DocRow({ doc, depth }) {
    const item = { kind: 'doc', id: doc.id, map_id: doc.map_id }
    const current = active?.kind === 'doc' && active.id === doc.id
    return (
      <li
        key={'d' + doc.id}
        className={`lt-row lt-doc ${current ? 'current' : ''}`}
        style={{ '--depth': depth }}
        {...dragProps(item)}
      >
        <Link
          href={'/app/learning/doc/' + doc.id}
          className="lt-link"
          aria-current={current ? 'page' : undefined}
          onClick={(e) => renaming && e.preventDefault()}
          onDoubleClick={(e) => (e.preventDefault(), setRenaming(item))}
        >
          <span className="lt-chevron-space" />
          <span className="lt-icon doc">
            <DocGlyph />
          </span>
          {Title({ item, title: doc.title })}
        </Link>
        {MoreButton({ item })}
      </li>
    )
  }
  function MoreButton({ item }) {
    const on = menu?.kind === item.kind && menu.id === item.id
    return (
      <span className="lt-more-wrap">
        <button
          className="lt-more"
          aria-label={t('Действия', 'Actions')}
          aria-expanded={on}
          onClick={(e) => {
            e.stopPropagation()
            setMenu(on ? null : item)
          }}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="5" cy="12" r="1.7" fill="currentColor" />
            <circle cx="12" cy="12" r="1.7" fill="currentColor" />
            <circle cx="19" cy="12" r="1.7" fill="currentColor" />
          </svg>
        </button>
        {on && RowMenu({ item })}
      </span>
    )
  }
  function MapRow({ map, depth }) {
    const item = { kind: 'map', id: map.id }
    const expanded = open.has(map.id)
    const kids = childrenOf(map.id),
      files = docsOf(map.id)
    const current = active?.kind === 'map' && active.id === map.id
    const hasContent = kids.length + files.length > 0
    return (
      <li key={'m' + map.id} className="lt-branch">
        <div
          className={`lt-row lt-map ${current ? 'current' : ''} ${dropTarget === map.id ? 'drop' : ''} ${map.archived_at ? 'archived' : ''}`}
          style={{ '--depth': depth, '--map': map.color }}
          {...dragProps(item)}
          {...dropProps(map.id)}
        >
          <button
            className={`lt-chevron ${expanded ? 'open' : ''}`}
            aria-label={expanded ? t('Свернуть', 'Collapse') : t('Развернуть', 'Expand')}
            aria-expanded={expanded}
            onClick={() => toggle(map.id)}
            style={{ visibility: hasContent ? 'visible' : 'hidden' }}
          >
            <Icon name="chevron" size={13} />
          </button>
          <Link
            href={'/app/learning/' + map.id}
            className="lt-link"
            aria-current={current ? 'page' : undefined}
            onClick={(e) => {
              if (renaming) return e.preventDefault()
              if (!expanded && hasContent) saveOpen(new Set([...open, map.id]))
            }}
            onDoubleClick={(e) => (e.preventDefault(), setRenaming(item))}
          >
            <span className="lt-icon">
              <FolderGlyph open={expanded && hasContent} color={map.color} />
            </span>
            {Title({ item, title: map.title })}
            {map.nodes > 0 && (
              <span
                className={`lt-pct ${map.percent === 100 ? 'done' : ''}`}
                title={t('Освоено', 'Mastered')}
              >
                {map.percent}%
              </span>
            )}
          </Link>
          {MoreButton({ item })}
        </div>
        {expanded && hasContent && (
          <ul role="group">
            {kids.map((k) => MapRow({ map: k, depth: depth + 1 }))}
            {files.map((d) => DocRow({ doc: d, depth: depth + 1 }))}
          </ul>
        )}
      </li>
    )
  }

  const [showArchive, setShowArchive] = useState(false)
  const rootDocs = docsOf(null)
  const archived = childrenOf(null, true)

  const sidebar = (
    <aside
      className={`lt-side ${drawer ? 'open' : ''}`}
      aria-label={t('Папки и документы', 'Folders and documents')}
    >
      <div className="lt-head">
        <Link
          href="/app/learning"
          className={`lt-home ${pathname === '/app/learning' ? 'current' : ''}`}
        >
          <Icon name="learning" size={17} />
          {t('Обучение', 'Learning')}
        </Link>
        <div className="lt-head-actions">
          <button
            className="lt-tool"
            title={t('Новый документ', 'New document')}
            aria-label={t('Новый документ', 'New document')}
            disabled={busy}
            onClick={() => createDoc()}
          >
            <DocGlyph size={17} />
            <span className="lt-plus">+</span>
          </button>
          <button
            className="lt-tool"
            title={t('Новая папка', 'New folder')}
            aria-label={t('Новая папка', 'New folder')}
            onClick={() => setEditingMap({ parent_id: currentMapId })}
          >
            <Icon name="folder" size={17} />
            <span className="lt-plus">+</span>
          </button>
          <button
            className="lt-tool"
            title={t('Импорт из Word (.docx)', 'Import from Word (.docx)')}
            aria-label={t('Импорт из Word', 'Import from Word')}
            disabled={busy}
            onClick={() => importWord()}
          >
            <span className="lt-word">W</span>
          </button>
        </div>
      </div>
      <label className="lt-search">
        <Icon name="search" size={15} />
        <input
          type="search"
          value={query}
          placeholder={t('Поиск по папкам и тексту…', 'Search folders and text…')}
          aria-label={t('Поиск', 'Search')}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {error && !tree ? (
        <div className="lt-empty">
          <p>{t('Не удалось загрузить папки', 'Could not load folders')}</p>
          <Button variant="ghost" onClick={reload}>
            {t('Повторить', 'Retry')}
          </Button>
        </div>
      ) : !tree ? (
        <div className="lt-skeleton" aria-hidden="true">
          {[70, 55, 80, 45].map((w, i) => (
            <span key={i} style={{ width: w + '%' }} />
          ))}
        </div>
      ) : q ? (
        <ul className="lt-results">
          {maps
            .filter((m) => m.title.toLowerCase().includes(q))
            .map((m) => (
              <li key={'m' + m.id}>
                <Link href={'/app/learning/' + m.id} className="lt-link">
                  <span className="lt-icon">
                    <FolderGlyph color={m.color} />
                  </span>
                  <span className="lt-title">{m.title}</span>
                </Link>
              </li>
            ))}
          {(found || docs.filter((d) => d.title.toLowerCase().includes(q))).map((d) => (
            <li key={'d' + d.id}>
              <Link href={'/app/learning/doc/' + d.id} className="lt-link">
                <span className="lt-icon doc">
                  <DocGlyph />
                </span>
                <span className="lt-title">
                  {d.title || t('Без названия', 'Untitled')}
                  {d.excerpt && <small>{d.excerpt}</small>}
                </span>
              </Link>
            </li>
          ))}
          {!maps.some((m) => m.title.toLowerCase().includes(q)) &&
            !(found || docs.filter((d) => d.title.toLowerCase().includes(q))).length && (
              <li className="lt-none">{t('Ничего не найдено', 'Nothing found')}</li>
            )}
        </ul>
      ) : (
        <nav className="lt-tree-wrap">
          <ul
            className={`lt-tree ${dropTarget === 'root' ? 'drop-root' : ''}`}
            role="tree"
            {...dropProps(null)}
          >
            {childrenOf(null).map((m) => MapRow({ map: m, depth: 0 }))}
            {rootDocs.map((d) => DocRow({ doc: d, depth: 0 }))}
            {!maps.length && !docs.length && (
              <li className="lt-none">
                {t(
                  'Пусто. Создайте папку (например «AITU») или документ.',
                  'Empty. Create a folder (e.g. "University") or a document.',
                )}
              </li>
            )}
          </ul>
          {drag && (
            <div
              className={`lt-drop-root ${dropTarget === 'root' ? 'drop' : ''}`}
              {...dropProps(null)}
            >
              {t('Перетащите сюда — на верхний уровень', 'Drop here for the top level')}
            </div>
          )}
          {archived.length > 0 && (
            <div className="lt-archive">
              <button
                className="lt-archive-toggle"
                aria-expanded={showArchive}
                onClick={() => setShowArchive((v) => !v)}
              >
                <Icon name="chevron" size={13} /> {t('Архив', 'Archive')} ({archived.length})
              </button>
              {showArchive && (
                <ul className="lt-tree">{archived.map((m) => MapRow({ map: m, depth: 0 }))}</ul>
              )}
            </div>
          )}
        </nav>
      )}
      <p className="lt-hint">
        {t(
          'Перетаскивайте папки и документы мышью. Двойной клик — переименовать.',
          'Drag folders and documents to move them. Double-click to rename.',
        )}
      </p>
    </aside>
  )

  const value = useMemo(
    () => ({ tree, reload, patchDoc, createDoc, importWord, busy }),
    [tree, reload, patchDoc, busy], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <TreeContext.Provider value={value}>
      <div className="lt-shell" onPointerDown={() => menu && setMenu(null)}>
        <button className="lt-drawer-toggle" onClick={() => setDrawer(true)} aria-expanded={drawer}>
          <Icon name="folder" size={17} />
          {t('Папки и документы', 'Folders & documents')}
        </button>
        {drawer && (
          <div className="lt-backdrop" onClick={() => setDrawer(false)} aria-hidden="true" />
        )}
        {sidebar}
        <div className="lt-content">{children}</div>
      </div>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => {
          onWordFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <MapEditor
        value={editingMap}
        maps={maps}
        onClose={() => setEditingMap(null)}
        onSaved={async (saved) => {
          setEditingMap(null)
          if (saved.parent_id) saveOpen(new Set([...open, Number(saved.parent_id)]))
          await reload()
          router.push('/app/learning/' + saved.id)
        }}
      />
      <Dialog
        open={!!confirmDoc}
        title={t('Удалить документ?', 'Delete the document?')}
        onClose={() => setConfirmDoc(null)}
      >
        {confirmDoc && (
          <div className="stack">
            <p className="muted">
              {t('«', '“')}
              {docs.find((d) => d.id === confirmDoc.id)?.title || t('Без названия', 'Untitled')}
              {t(
                '» будет удалён вместе с картинками и стикерами. Это нельзя отменить.',
                '” will be deleted with its pictures and stickers. This cannot be undone.',
              )}
            </p>
            <div className="dialog-actions">
              <Button onClick={() => setConfirmDoc(null)}>{t('Отмена', 'Cancel')}</Button>
              <Button
                variant="danger"
                onClick={() => removeDoc(docs.find((d) => d.id === confirmDoc.id) || confirmDoc)}
              >
                {t('Удалить', 'Delete')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </TreeContext.Provider>
  )
}
