'use client'
// The archive: drawers hold folders of notes, cards spread across the table,
// and pulling a sheet opens it flat on the leather writing pad.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isComputerNote } from '@/lib/brain/format.mjs'
import { documentText, EMPTY_DOCUMENT, legacyDocument, validateDocument } from '@/lib/notes/format.mjs'
import { useData, useStore } from '../../data/store'
import { count, dayLabel, fold, match } from '../../data/words'
import { useBack } from '../../ui/back'
import { useRouter } from '../../ui/router'
import { Flames, Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Button, Field, Icon, Line, Paper, Pick, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { Quills, useWriting } from '../../ui/writing'
import { EditorContent } from '@tiptap/react'
import './notes.css'

const SHOTS = {
  archive: {
    plate: 'archive',
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [720, 1344, 1960] },
  },
  desk: {
    plate: 'desk',
    focus: 1.0,
    look: false,
    lean: 0,
    close: true,
    ms: 820,
    door: { archive: [555, 1180, 2066, 1460] },
  },
}

export default function Notes() {
  const router = useRouter()
  useBed('library')
  return (
    <Room shots={SHOTS} start={router.params.has('note') ? 'desk' : 'archive'} light={[0.5, 0.45]} className="archive">
      <Archive />
    </Room>
  )
}

function Archive() {
  const { t, today, lang, api, say, ask } = useWorld()
  const router = useRouter()
  const store = useStore()
  const { shot, go } = useRoom()

  const { data: allNotes, load: reloadNotes } = useData('/api/notes')
  const { data: allFolders, load: reloadFolders } = useData('/api/folders?type=note')
  const [drawer, setDrawer] = useState('all') // 'all' | 'pinned' | 'unfiled' | 'trash' | folderId
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState(() => {
    const n = router.params.get('note')
    return n ? Number(n) : null
  })
  const [folderSheet, setFolderSheet] = useState(false)

  const noteFolders = useMemo(() => (allFolders ?? []).filter((f) => f.entity_type === 'note'), [allFolders])
  const notes = useMemo(() => allNotes ?? [], [allNotes])

  const askedId = router.params.get('note')
  useEffect(() => {
    if (askedId) {
      setActiveId(Number(askedId))
      if (shot !== 'desk') go('desk')
    } else if (shot === 'desk') {
      go('archive')
    }
  }, [askedId, shot, go])

  useBack(shot === 'desk', t('Убрать лист в архив', 'Return sheet to archive'), () => router.go('/app/notes'))

  const filtered = useMemo(() => {
    const q = fold(query.trim())
    return notes.filter((n) => {
      const deleted = !!n.deleted_at
      if (drawer === 'trash') {
        if (!deleted) return false
      } else {
        if (deleted) return false
        if (drawer === 'pinned' && !n.pinned) return false
        if (drawer === 'unfiled' && n.folder_id != null) return false
        if (typeof drawer === 'number' && Number(n.folder_id) !== drawer) return false
      }
      if (!q) return true
      return match(`${n.title} ${n.content ?? ''}`, q) >= 0
    })
  }, [notes, drawer, query])

  const foundNote = useMemo(() => notes.find((n) => Number(n.id) === Number(activeId)) ?? null, [notes, activeId])
  const { data: fetchedNote } = useData(activeId && !foundNote ? `/api/notes/${activeId}` : null)
  const activeNote = foundNote ?? fetchedNote ?? null

  const createNote = async () => {
    try {
      const folder_id = typeof drawer === 'number' ? drawer : null
      const created = await api('/api/notes', { method: 'POST', body: { title: '', document: EMPTY_DOCUMENT, folder_id } })
      sound.play('paper')
      store.refresh('/api/notes', '/api/hub')
      await reloadNotes()
      router.go(`/app/notes?note=${created.id}`)
    } catch {
      say({ text: t('Не удалось создать заметку', 'Could not create note'), tone: 'bad' })
    }
  }

  const trashCount = notes.filter((n) => n.deleted_at).length

  return (
    <>
      <Plate id="archive" name="notes_archive_wide">
        <Motes kind="dust" box={[300, 180, 2380, 1380]} near={[0.9, 1.4]} power={0.44} />
        <Flames list={[{ at: [2235, 1175], size: [34, 72], near: 1.2 }]} heat={trashCount > 0 ? 0.9 : 0.45} tint="fire" halo={2.0} />
        <Light at={[2235, 1175]} kind="fire" color={[1, 0.55, 0.2]} reach={720} power={0.5} />

        {/* Wooden archive drawers in the cabinet recess */}
        <Spot rect={[792, 366, 1896, 1076]} near={1.04} className="arc-cabinet" as="nav" aria-label={t('Ящики архива', 'Archive drawers')}>
          <div className="arc-drawers">
            {[
              { key: 'all', label: t('Все заметки', 'All notes'), n: notes.filter((x) => !x.deleted_at).length },
              { key: 'pinned', label: t('Закреплённые', 'Pinned'), n: notes.filter((x) => !x.deleted_at && x.pinned).length },
              { key: 'unfiled', label: t('Без папки', 'Unfiled'), n: notes.filter((x) => !x.deleted_at && x.folder_id == null).length },
              ...noteFolders.map((f) => ({ key: Number(f.id), label: f.name, n: notes.filter((x) => !x.deleted_at && Number(x.folder_id) === Number(f.id)).length })),
            ].map((d) => (
              <button
                key={String(d.key)}
                type="button"
                className="arc-drawer"
                data-on={drawer === d.key || undefined}
                onClick={() => {
                  sound.play('drawer')
                  setDrawer(d.key)
                }}
              >
                <Prop name="drawer" className="arc-drawer-bg" />
                <span className="arc-drawer-plate">
                  <b>{d.label}</b>
                  <small>{d.n}</small>
                </span>
              </button>
            ))}
            <button type="button" className="arc-drawer arc-drawer-add" onClick={() => setFolderSheet(true)}>
              <Prop name="drawer" className="arc-drawer-bg" />
              <span className="arc-drawer-plate">
                <Icon name="plus" />
                <b>{t('Ящики…', 'Folders…')}</b>
              </span>
            </button>
          </div>
        </Spot>

        {/* Index cards spread on the archive table */}
        <Spot rect={[460, 1085, 2060, 1475]} near={1.24} className="arc-table" as="section" aria-label={t('Карточки заметок', 'Note index cards')}>
          <div className="arc-bar">
            <Line value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Искать по всем заметкам…', 'Search notes…')} className="arc-search" />
            <Button tone="wax" icon="plus" onClick={createNote}>
              {t('Новый лист', 'New note')}
            </Button>
          </div>
          <div className="arc-cards">
            {filtered.map((n) => (
              <button
                key={n.id}
                type="button"
                className="arc-card"
                data-pin={n.pinned || undefined}
                onClick={() => {
                  sound.play('paper')
                  router.go(`/app/notes?note=${n.id}`)
                }}
              >
                <Paper kind={2} className="arc-card-paper">
                  {n.pinned && <Icon name="pin" className="arc-pin" />}
                  <strong>{n.title || t('Без названия', 'Untitled')}</strong>
                  <p>{(n.content || '').slice(0, 110) || t('Пустой лист', 'Blank sheet')}</p>
                  <small>{n.updated_at ? dayLabel(String(n.updated_at).slice(0, 10), today, t, lang) : ''}</small>
                </Paper>
              </button>
            ))}
            {!filtered.length && (
              <p className="arc-empty">{drawer === 'trash' ? t('Жаровня пуста - удалённых листов нет.', 'The brazier is empty.') : t('В этом ящике пока пусто.', 'Nothing in this drawer yet.')}</p>
            )}
          </div>
        </Spot>

        {/* Brazier = Trash */}
        <Hot
          label={t('Корзина (жаровня)', 'Trash (brazier)')}
          hint={count(trashCount, t, ['лист', 'листа', 'листов'], ['sheet', 'sheets'])}
          at={[2235, 1300]}
          size={[240, 190]}
          near={1.24}
          ribbon="top"
          color={[1, 0.56, 0.22]}
          className="arc-brazier"
          onPress={() => {
            sound.play('flame')
            setDrawer((d) => (d === 'trash' ? 'all' : 'trash'))
          }}
        >
          <Prop name="brazier" />
        </Hot>
      </Plate>

      {/* Leather desk pad: open note editor */}
      <Plate id="desk" name="desk_leather">
        <Light at={[1344, 680]} kind="candle" color={[1, 0.78, 0.48]} reach={1450} power={0.36} />
        {activeNote && (
          <NoteSheet
            key={activeNote.id}
            note={activeNote}
            folders={noteFolders}
            onSaved={() => {
              store.refresh('/api/notes', '/api/hub')
              reloadNotes()
            }}
            onRemoved={async () => {
              setActiveId(null)
              router.go('/app/notes')
              store.refresh('/api/notes', '/api/hub')
              await reloadNotes()
            }}
          />
        )}
      </Plate>

      {folderSheet && (
        <NoteFoldersSheet
          folders={noteFolders}
          api={api}
          ask={ask}
          onChanged={() => {
            store.refresh('/api/folders')
            reloadFolders()
          }}
          onClose={() => setFolderSheet(false)}
        />
      )}
    </>
  )
}

function NoteSheet({ note, folders, onSaved, onRemoved }) {
  const { t, api, say, ask } = useWorld()
  const computer = isComputerNote(note.title)
  const [title, setTitle] = useState(note.title ?? '')
  const versionRef = useRef(note.version)
  const [pinned, setPinned] = useState(!!note.pinned)
  const [folderId, setFolderId] = useState(note.folder_id ?? null)
  const [deleted, setDeleted] = useState(!!note.deleted_at)
  const [status, setStatus] = useState('saved') // saved | saving | error | conflict
  const [plainText, setPlainText] = useState(() => documentText(note.document))
  const [conflict, setConflict] = useState(null)
  const timerRef = useRef(null)
  const latestDoc = useRef(note.document)
  const pendingEditRef = useRef(null)

  const persist = useCallback(
    async (patch) => {
      clearTimeout(timerRef.current)
      let merged = { ...patch }
      const pending = pendingEditRef.current
      if (pending && patch.deleted !== true) {
        let safeDoc = pending.document
        try {
          safeDoc = validateDocument(pending.document)
        } catch {
          safeDoc = EMPTY_DOCUMENT
        }
        merged = { title: pending.title, document: safeDoc, ...merged }
        pendingEditRef.current = null
      }
      setStatus('saving')
      try {
        const res = await api(`/api/notes/${note.id}`, { method: 'PATCH', body: { version: versionRef.current, ...merged } })
        versionRef.current = res.version
        setPinned(!!res.pinned)
        setFolderId(res.folder_id ?? null)
        setDeleted(!!res.deleted_at)
        setStatus('saved')
        setConflict(null)
        onSaved()
        return res
      } catch (err) {
        if (pending) pendingEditRef.current = pending
        if (err.status === 409 && err.data?.current) {
          setStatus('conflict')
          setConflict(err.data.current)
        } else {
          setStatus('error')
        }
        return null
      }
    },
    [api, note.id, onSaved],
  )

  const scheduleSave = useCallback(
    (nextTitle, nextDoc) => {
      pendingEditRef.current = { title: nextTitle, document: nextDoc }
      clearTimeout(timerRef.current)
      setStatus('saving')
      timerRef.current = setTimeout(() => {
        persist({})
      }, 650)
    },
    [persist],
  )

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const { editor } = useWriting({
    doc: note.document,
    plain: true,
    editable: !deleted && !computer,
    rules: !computer,
    label: t('Текст заметки', 'Note content'),
    placeholder: t('Начните писать…', 'Start writing…'),
    onChange: (json) => {
      latestDoc.current = json
      scheduleSave(title, json)
    },
  })

  const burnForever = async () => {
    const yes = await ask({ title: t('Сжечь лист навсегда?', 'Burn note permanently?'), text: t('Восстановить его будет нельзя.', 'It cannot be restored.'), yes: t('Сжечь', 'Burn'), no: t('Оставить', 'Keep'), danger: true })
    if (!yes) return
    try {
      await api(`/api/notes/${note.id}`, { method: 'DELETE', body: { confirm: 'DELETE', version: versionRef.current } })
      sound.play('flame')
      say(t('Лист сожжён', 'Note permanently deleted'))
      onRemoved()
    } catch {
      say({ text: t('Не удалось удалить заметку', 'Could not delete note'), tone: 'bad' })
    }
  }

  return (
    <Spot rect={[520, 120, 2168, 1390]} near={1.0} className="note-desk">
      <Paper kind={1} className="note-sheet">
        <header className="note-head">
          <Line
            value={title}
            disabled={deleted}
            onChange={(e) => {
              setTitle(e.target.value)
              scheduleSave(e.target.value, computer ? legacyDocument(plainText) : latestDoc.current)
            }}
            placeholder={t('Заголовок листа…', 'Sheet title…')}
            className="note-title-input"
          />
          <div className="note-tools">
            <Pick
              label={t('Ящик', 'Folder')}
              value={folderId}
              disabled={deleted}
              onChange={(v) => persist({ folder_id: v })}
              options={[{ value: null, label: t('Без папки', 'Unfiled') }, ...folders.map((f) => ({ value: Number(f.id), label: f.name }))]}
            />
            {!deleted && (
              <Button tone="quiet" icon="pin" label={pinned ? t('Открепить', 'Unpin') : t('Закрепить', 'Pin')} onClick={() => persist({ pinned: !pinned })}>
                {pinned ? t('Закреплено', 'Pinned') : t('Закрепить', 'Pin')}
              </Button>
            )}
            {deleted ? (
              <>
                <Button tone="wax" icon="restore" onClick={() => persist({ deleted: false })}>
                  {t('Вернуть из корзины', 'Restore')}
                </Button>
                <Button tone="danger" icon="flame" onClick={burnForever}>
                  {t('Сжечь', 'Burn')}
                </Button>
              </>
            ) : (
              <Button
                tone="quiet"
                icon="trash"
                label={t('В корзину', 'Move to trash')}
                onClick={async () => {
                  const res = await persist({ deleted: true })
                  if (res) {
                    sound.play('flame')
                    say(t('Отправлено в жаровню', 'Moved to trash'))
                    onRemoved()
                  }
                }}
              />
            )}
          </div>
        </header>

        {conflict && (
          <div className="note-conflict" role="alert">
            <span>{t('Лист изменили в другом окне.', 'This sheet was edited elsewhere.')}</span>
            <Button
              tone="wax"
              onClick={() => {
                versionRef.current = conflict.version
                setTitle(conflict.title)
                setConflict(null)
                setStatus('saved')
                editor?.commands.setContent(conflict.document)
              }}
            >
              {t('Взять версию с сервера', 'Load server version')}
            </Button>
          </div>
        )}

        <div className="note-body selectable">
          {computer ? (
            <textarea
              className="note-plain"
              value={plainText}
              disabled={deleted}
              onChange={(e) => {
                setPlainText(e.target.value)
                scheduleSave(title, legacyDocument(e.target.value))
              }}
            />
          ) : (
            <EditorContent editor={editor} className="writing" />
          )}
        </div>

        <footer className="note-foot">
          {!computer && !deleted && <Quills editor={editor} plain />}
          <span className="note-state">
            {status === 'saving' ? t('Чернила сохнут…', 'Saving…') : status === 'error' ? t('Ошибка сохранения', 'Save error') : t('Сохранено', 'Saved')}
          </span>
        </footer>
      </Paper>
    </Spot>
  )
}

function NoteFoldersSheet({ folders, api, ask, onChanged, onClose }) {
  const { t, say } = useWorld()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await api('/api/folders', { method: 'POST', body: { name: name.trim(), entity_type: 'note', color: '#c99a4a' } })
      setName('')
      say(t('Ящик добавлен', 'Drawer added'))
      onChanged()
    } catch {
      say({ text: t('Не удалось добавить ящик', 'Could not add folder'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (f) => {
    const yes = await ask({ title: t('Удалить ящик?', 'Delete folder?'), text: f.name, yes: t('Удалить', 'Delete'), no: t('Оставить', 'Keep'), danger: true })
    if (!yes) return
    try {
      await api(`/api/folders/${f.id}`, { method: 'DELETE' })
      onChanged()
    } catch {
      say({ text: t('Не удалось удалить ящик', 'Could not delete folder'), tone: 'bad' })
    }
  }

  return (
    <Sheet title={t('Ящики архива', 'Archive drawers')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={onClose}>
      <div className="sheet-form">
        <ul className="arc-folder-list">
          {folders.map((f) => (
            <li key={f.id}>
              <span>{f.name}</span>
              <Button tone="quiet" icon="trash" label={t('Удалить', 'Delete')} onClick={() => remove(f)} />
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="row">
          <Field label={t('Новый ящик', 'New folder')}>
            <Line value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('Название…', 'Name…')} />
          </Field>
          <Button tone="wax" type="submit" busy={busy} disabled={!name.trim()}>
            {t('Добавить', 'Add')}
          </Button>
        </form>
      </div>
    </Sheet>
  )
}
