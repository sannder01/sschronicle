'use client'
// /app/learning/doc/[id]: one document on a sheet of paper. Word-like ribbon, ink colours,
// highlighter, pictures that resize and wrap, tables, stickers on the page, Word import,
// printing to PDF. Saves itself: changes are sent a moment after typing stops, with the
// version last seen, so two tabs never silently overwrite each other.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Caveat, Lora } from 'next/font/google'
import { EditorContent, useEditor } from '@tiptap/react'
import { Selection } from '@tiptap/pm/state'
import { useApp } from '@/components/AppContext'
import { Button, Dialog, ErrorState, LoadingState, Select } from '@/components/ui'
import Icon from '@/components/Icon'
import {
  sanitizeDocument,
  documentText,
  countWords,
  DOC_LIMITS,
  PAPERS,
  FONTS,
} from '@/lib/learning-docs/format.mjs'
import { learningApi, errorText, statusLabel } from '../shared'
import { mapTree } from '../MapEditor'
import { useLearningTree } from '../LearningLayout'
import { docExtensions } from './extensions'
import { prepareImage, imageFiles, countImages } from './images'
import Ribbon from './Ribbon'
import Stickers, { newStickerId } from './Stickers'

const DARK_KEY = 'chronicle.doc.dark'

const hand = Caveat({ subsets: ['latin', 'cyrillic'], variable: '--doc-hand', display: 'swap' })
const serif = Lora({ subsets: ['latin', 'cyrillic'], variable: '--doc-serif', display: 'swap' })

const PAPER_LABELS = {
  plain: ['Чистый лист', 'Plain'],
  lined: ['В линейку', 'Lined'],
  grid: ['В клетку', 'Grid'],
  dots: ['В точку', 'Dotted'],
}
const FONT_LABELS = {
  sans: ['Обычный шрифт', 'Sans'],
  serif: ['Книжный шрифт', 'Serif'],
  hand: ['Рукописный', 'Handwriting'],
}

function imageError(err, t) {
  switch (err?.message) {
    case 'IMAGE_TYPE':
      return t('Подойдут JPG, PNG, WebP или GIF', 'Use JPG, PNG, WebP or GIF')
    case 'IMAGE_SIZE':
      return t('Картинка слишком большая (до 25 МБ)', 'The picture is too large (up to 25 MB)')
    default:
      return t('Не удалось открыть картинку', 'Could not open the picture')
  }
}
function docError(err, t) {
  switch (err?.code) {
    case 'DOC_TOO_LARGE':
      return t(
        'Документ слишком большой. Уберите часть картинок или разделите его на два',
        'The document is too large. Remove some pictures or split it in two',
      )
    case 'TOO_MANY_IMAGES':
      return t(
        `Не больше ${DOC_LIMITS.images} картинок в документе`,
        `Up to ${DOC_LIMITS.images} pictures per document`,
      )
    case 'IMAGE_TOO_LARGE':
      return t('Одна из картинок слишком большая', 'One of the pictures is too large')
    case 'TOO_MANY_STICKERS':
      return t(
        `Не больше ${DOC_LIMITS.stickers} стикеров на листе`,
        `Up to ${DOC_LIMITS.stickers} stickers per page`,
      )
    default:
      return errorText(err, t, t('Не удалось сохранить документ', 'Could not save the document'))
  }
}

export default function DocEditor({ id }) {
  const { t, notify, language } = useApp(),
    router = useRouter(),
    treeCtx = useLearningTree()
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    [title, setTitle] = useState(''),
    [paper, setPaper] = useState('plain'),
    [font, setFont] = useState('sans'),
    [dark, setDark] = useState(false),
    [stickers, setStickers] = useState([]),
    [status, setStatus] = useState('saved'),
    [savedAt, setSavedAt] = useState(null),
    [conflict, setConflict] = useState(null),
    [props, setProps] = useState(null),
    [, setTick] = useState(0)
  const sheet = useRef(null),
    titleRef = useRef(null),
    imageInput = useRef(null),
    wordInput = useRef(null),
    version = useRef(0),
    pending = useRef({}),
    inflight = useRef(false),
    again = useRef(false),
    timer = useRef(null),
    retry = useRef(null),
    editorRef = useRef(null),
    flushRef = useRef(null),
    savedJson = useRef('') // the document as the server has it, to skip no-op saves

  // ---------- saving ----------
  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    clearTimeout(retry.current)
    if (inflight.current) {
      again.current = true
      return
    }
    const changes = pending.current
    if (!Object.keys(changes).length) return
    pending.current = {}
    inflight.current = true
    setStatus('saving')
    let failed = false
    try {
      const body = { ...changes }
      let json = null
      if (body.document) {
        body.document = sanitizeDocument(editorRef.current?.getJSON() || { type: 'doc' })
        json = JSON.stringify(body.document)
        // Opening a document can normalise it without any edit: nothing to send then.
        if (json === savedJson.current) delete body.document
      }
      if (!Object.keys(body).length) return
      const saved = await learningApi.updateDoc(id, { ...body, version: version.current })
      version.current = saved.version
      if (json) savedJson.current = json
      if (changes.title !== undefined) treeCtx?.patchDoc(Number(id), { title: saved.title })
      setSavedAt(new Date())
    } catch (err) {
      failed = true
      pending.current = { ...changes, ...pending.current }
      if (err?.code === 'VERSION_CONFLICT' && err.data?.current) {
        setConflict(err.data.current)
        setStatus('conflict')
      } else {
        setStatus('error')
        notify(docError(err, t), 'error')
        // Network trouble: try again later. Limits: wait for the user to change something.
        if (!err?.code || err.code === 'NETWORK_ERROR' || err.status >= 500)
          retry.current = setTimeout(() => flushRef.current?.(), 5000)
      }
    } finally {
      inflight.current = false
      if (!failed) {
        if (again.current || Object.keys(pending.current).length) {
          again.current = false
          setStatus('pending')
          timer.current = setTimeout(() => flushRef.current?.(), 400)
        } else setStatus('saved')
      }
    }
  }, [id, notify, t, treeCtx])
  flushRef.current = flush
  const queue = useCallback((patch) => {
    Object.assign(pending.current, patch)
    setStatus((s) => (s === 'conflict' ? s : 'pending'))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flushRef.current?.(), 900)
  }, [])

  // ---------- editor ----------
  const extensions = useMemo(
    () =>
      docExtensions({
        placeholder: t(
          'Начните писать… Вставьте фото через Ctrl+V или перетащите его сюда',
          'Start writing… Paste a photo with Ctrl+V or drop it here',
        ),
      }),
    [t],
  )
  async function insertImages(files, at) {
    const editor = editorRef.current
    if (!editor || !files.length) return
    let room = DOC_LIMITS.images - countImages(editor.getJSON())
    if (room <= 0)
      return notify(
        t(
          `Не больше ${DOC_LIMITS.images} картинок в документе`,
          `Up to ${DOC_LIMITS.images} pictures per document`,
        ),
        'error',
      )
    for (const file of files.slice(0, room)) {
      try {
        const { src, width } = await prepareImage(file)
        // Small pictures keep their size; big photos fill the page width.
        const attrs = {
          src,
          alt: file.name?.replace(/\.[a-z0-9]+$/i, '').slice(0, 120) || null,
          width: width < 500 ? Math.max(20, Math.round((width / 720) * 100)) : null,
        }
        const node = { type: 'image', attrs }
        // Never replace selected text with a picture: put it right after the selection.
        editor
          .chain()
          .focus()
          .insertContentAt(at ?? editor.state.selection.to, node)
          .run()
        room--
      } catch (err) {
        notify(imageError(err, t), 'error')
      }
    }
    if (files.length > room + 1)
      notify(
        t(
          'Часть картинок не поместилась: лимит документа',
          'Some pictures did not fit: document limit',
        ),
        'error',
      )
  }
  const insertRef = useRef(insertImages)
  insertRef.current = insertImages

  const editor = useEditor({
    extensions,
    content: null,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editable: false,
    editorProps: {
      attributes: {
        class: 'doc-prose',
        spellcheck: 'true',
        'aria-label': t('Текст документа', 'Document text'),
      },
      // Pictures from other pages or from Word's clipboard point at files we cannot keep.
      transformPastedHTML: (html) =>
        html.replace(/<img\b[^>]*\bsrc\s*=\s*["'](?!data:image\/)[^"']*["'][^>]*>/gi, ''),
      handlePaste: (view, event) => {
        const files = imageFiles(event.clipboardData)
        if (!files.length) return false
        event.preventDefault()
        insertRef.current(files)
        return true
      },
      handleDrop: (view, event, slice, moved) => {
        if (moved) return false
        const files = imageFiles(event.dataTransfer)
        if (!files.length) return false
        event.preventDefault()
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        insertRef.current(files, pos)
        return true
      },
    },
    onUpdate: () => queue({ document: true }),
  })
  editorRef.current = editor

  // ---------- loading ----------
  const load = useCallback(async () => {
    setError(null)
    try {
      const doc = await learningApi.doc(id)
      version.current = doc.version
      pending.current = {}
      setData(doc)
      setTitle(doc.title)
      setPaper(doc.paper)
      setFont(doc.font)
      setStickers(doc.stickers || [])
      setStatus('saved')
    } catch (err) {
      setError(err)
    }
  }, [id])
  // dark sheet: a per-device viewing preference, not part of the document
  useEffect(() => {
    try {
      setDark(localStorage.getItem(DARK_KEY) === '1')
    } catch {}
  }, [])
  const toggleDark = () =>
    setDark((on) => {
      try {
        localStorage.setItem(DARK_KEY, on ? '0' : '1')
      } catch {}
      return !on
    })

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (!editor || !data) return
    if (!editor.isEditable) {
      editor.commands.setContent(data.document, { emitUpdate: false })
      savedJson.current = JSON.stringify(sanitizeDocument(editor.getJSON()))
      editor.setEditable(true)
      if (!data.title) setTimeout(() => titleRef.current?.focus(), 50)
      else if (editor.isEmpty) editor.commands.focus('end')
    }
  }, [editor, data])

  // Save on leave; warn when closing the tab with unsaved changes.
  useEffect(() => {
    const warn = (e) => {
      if (Object.keys(pending.current).length || inflight.current) {
        flushRef.current?.()
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        flushRef.current?.()
      }
    }
    const renamed = (e) => {
      if (Number(e.detail?.id) !== Number(id)) return
      setTitle(e.detail.title)
      queue({ title: e.detail.title })
    }
    addEventListener('beforeunload', warn)
    addEventListener('keydown', keys)
    addEventListener('learning-doc-rename', renamed)
    return () => {
      removeEventListener('beforeunload', warn)
      removeEventListener('keydown', keys)
      removeEventListener('learning-doc-rename', renamed)
      flushRef.current?.()
    }
  }, [id, queue])
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [title, data])
  // "Saved 2 min ago" stays fresh.
  useEffect(() => {
    const i = setInterval(() => setTick((n) => n + 1), 30000)
    return () => clearInterval(i)
  }, [])

  // ---------- actions ----------
  function changeStickers(next) {
    setStickers(next)
    queue({ stickers: next })
  }
  function addSticker(kind, emoji) {
    if (stickers.length >= DOC_LIMITS.stickers)
      return notify(
        t(
          `Не больше ${DOC_LIMITS.stickers} стикеров на листе`,
          `Up to ${DOC_LIMITS.stickers} stickers per page`,
        ),
        'error',
      )
    const rect = sheet.current?.getBoundingClientRect()
    const y = rect ? Math.max(30, Math.min(rect.height - 140, innerHeight * 0.32 - rect.top)) : 60
    const jitter = (Math.random() - 0.5) * 0.08
    const s =
      kind === 'stamp'
        ? {
            id: newStickerId(),
            kind: 'stamp',
            emoji,
            x: 0.82 + jitter,
            y: Math.round(y),
            rot: Math.round((Math.random() - 0.5) * 16),
            size: 52,
          }
        : {
            id: newStickerId(),
            kind: 'note',
            x: 0.66 + jitter,
            y: Math.round(y),
            rot: Math.round((Math.random() - 0.5) * 50) / 10,
            w: 210,
            color: 'yellow',
            text: '',
          }
    changeStickers([...stickers, s])
    if (kind !== 'stamp')
      setTimeout(
        () => sheet.current?.querySelector(`[data-sticker="${s.id}"] textarea`)?.focus(),
        60,
      )
  }
  async function importWordHere(file) {
    if (!file || !editor) return
    notify(t('Читаю документ Word…', 'Reading the Word document…'))
    try {
      const { importDocx } = await import('./importDocx')
      const result = await importDocx(file)
      if (editor.isEmpty) {
        editor.commands.setContent(result.document)
        if (!title.trim()) {
          setTitle(result.title)
          queue({ title: result.title })
        }
      } else editor.chain().focus().insertContent(result.document.content).run()
      notify(
        result.skippedImages
          ? t(
              `Импортировано. Не перенеслось картинок: ${result.skippedImages}`,
              `Imported. Pictures not carried over: ${result.skippedImages}`,
            )
          : t('Текст из Word добавлен', 'Word content added'),
      )
    } catch (err) {
      notify(
        err?.message === 'DOCX_TYPE'
          ? t('Нужен файл .docx', 'Pick a .docx file')
          : err?.message === 'DOCX_SIZE'
            ? t('Файл больше 15 МБ', 'The file is over 15 MB')
            : err?.code
              ? docError(err, t)
              : t('Не получилось прочитать файл Word', 'Could not read the Word file'),
        'error',
      )
    }
  }
  function keepMine() {
    version.current = conflict.version
    pending.current = { title, document: true, stickers, paper, font }
    setConflict(null)
    flush()
  }
  function takeTheirs() {
    const c = conflict
    version.current = c.version
    pending.current = {}
    setConflict(null)
    setTitle(c.title)
    setPaper(c.paper)
    setFont(c.font)
    setStickers(c.stickers || [])
    editor?.commands.setContent(c.document, { emitUpdate: false })
    if (editor) savedJson.current = JSON.stringify(sanitizeDocument(editor.getJSON()))
    setStatus('saved')
  }

  if (error)
    return error.status === 404 ? (
      <div className="page">
        <div className="error-panel" role="alert">
          <strong>{t('Документ не найден', 'Document not found')}</strong>
          <Link href="/app/learning">{t('К обучению', 'Back to learning')}</Link>
        </div>
      </div>
    ) : (
      <ErrorState error={error} onRetry={load} t={t} />
    )
  if (!data) return <LoadingState />

  const text = editor ? documentText(editor.getJSON()) : ''
  const words = countWords(text)
  const images = editor ? countImages(editor.getJSON()) : 0
  const lowest = stickers.reduce(
    (m, s) => Math.max(m, s.y + (s.kind === 'stamp' ? s.size + 20 : 200)),
    0,
  )
  const crumbs = data.breadcrumbs || []
  const statusText = {
    saved: savedAt
      ? t('Сохранено', 'Saved') +
        ' ' +
        new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
        }).format(savedAt)
      : t('Сохранено', 'Saved'),
    pending: t('Есть изменения…', 'Unsaved changes…'),
    saving: t('Сохраняю…', 'Saving…'),
    error: t('Не сохранено', 'Not saved'),
    conflict: t('Конфликт версий', 'Version conflict'),
  }[status]

  return (
    <div className={`page lm-page doc-page ${hand.variable} ${serif.variable}`}>
      <div className="doc-topbar">
        <nav
          className="lm-crumbs doc-crumbs"
          aria-label={t('Где документ', 'Where the document is')}
        >
          <Link href="/app/learning">{t('Обучение', 'Learning')}</Link>
          {crumbs.map((b) => (
            <span key={b.id}>
              <Icon name="chevron" size={13} />
              <Link href={'/app/learning/' + b.id}>{b.title}</Link>
            </span>
          ))}
          {data.node && (
            <span>
              <Icon name="chevron" size={13} />
              <Link
                href={`/app/learning/${data.map_id}?node=${data.node.id}`}
                className="doc-topic-chip"
              >
                <span className={`lm-status-dot ${data.node.status}`} aria-hidden="true" />
                {data.node.title}
              </Link>
            </span>
          )}
        </nav>
        <span className={`doc-status ${status}`} role="status" aria-live="polite">
          <span className="doc-status-dot" aria-hidden="true" />
          {statusText}
          {status === 'error' && (
            <button type="button" className="doc-link-button" onClick={() => flush()}>
              {t('Повторить', 'Retry')}
            </button>
          )}
        </span>
        <div className="doc-top-actions">
          <Select
            className="doc-select"
            aria-label={t('Бумага', 'Paper')}
            value={paper}
            onChange={(v) => {
              setPaper(v)
              queue({ paper: v })
            }}
            options={PAPERS.map((p) => ({ value: p, label: t(...PAPER_LABELS[p]) }))}
          />
          <Select
            className="doc-select"
            aria-label={t('Шрифт документа', 'Document font')}
            value={font}
            onChange={(v) => {
              setFont(v)
              queue({ font: v })
            }}
            options={FONTS.map((f) => ({ value: f, label: t(...FONT_LABELS[f]) }))}
          />
          <Button
            variant="ghost"
            onClick={() => wordInput.current?.click()}
            title={t('Вставить текст из файла Word', 'Insert text from a Word file')}
          >
            <span className="lt-word small">W</span>
            <span className="lm-hide-phone">{t('Из Word', 'From Word')}</span>
          </Button>
          <Button
            variant="ghost"
            onClick={toggleDark}
            aria-pressed={dark}
            aria-label={t('Тёмный лист', 'Dark sheet')}
            title={dark ? t('Светлый лист', 'Light sheet') : t('Тёмный лист', 'Dark sheet')}
          >
            <Icon name={dark ? 'sun' : 'moon'} size={17} />
          </Button>
          <Button
            variant="ghost"
            onClick={() => (flush(), setTimeout(() => window.print(), 50))}
            title={t('Печать или сохранить как PDF', 'Print or save as PDF')}
          >
            <Icon name="download" size={17} />
            <span className="lm-hide-phone">PDF</span>
          </Button>
          <Button
            variant="ghost"
            onClick={() => setProps({ map_id: data.map_id, node_id: data.node_id })}
            aria-label={t('Свойства документа', 'Document properties')}
          >
            <Icon name="more" size={18} />
          </Button>
        </div>
      </div>

      {conflict && (
        <div className="doc-conflict" role="alert">
          <strong>
            {t(
              'Документ изменили в другой вкладке или на другом устройстве.',
              'The document was changed in another tab or device.',
            )}
          </strong>
          <span>{t('Что оставить?', 'Which version to keep?')}</span>
          <Button variant="primary" onClick={keepMine}>
            {t('Мою версию', 'Mine')}
          </Button>
          <Button onClick={takeTheirs}>{t('Ту версию', 'The other one')}</Button>
        </div>
      )}

      <div className="doc-ribbon-wrap">
        <Ribbon
          editor={editor}
          t={t}
          disabled={!editor?.isEditable}
          onPickImage={() => imageInput.current?.click()}
          onAddSticker={() => addSticker('note')}
          onAddStamp={(e) => addSticker('stamp', e)}
        />
      </div>

      <div className="doc-desk">
        <article
          ref={sheet}
          className={`doc-sheet paper-${paper} font-${font}${dark ? ' sheet-dark' : ''}`}
          style={{ minHeight: Math.max(1000, lowest + 80) }}
        >
          <textarea
            ref={titleRef}
            className="doc-title"
            rows={1}
            maxLength={DOC_LIMITS.title}
            value={title}
            placeholder={t('Без названия', 'Untitled')}
            aria-label={t('Название документа', 'Document title')}
            onChange={(e) => {
              const v = e.target.value.replace(/\n/g, ' ')
              setTitle(v)
              queue({ title: v })
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' ||
                (e.key === 'ArrowDown' && e.currentTarget.selectionStart === title.length)
              ) {
                e.preventDefault()
                // synchronously: commands.focus() waits a frame, and the
                // first letters typed meanwhile would land in the title
                if (!editor || editor.isDestroyed) return
                const { view } = editor
                view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)))
                view.focus()
              }
            }}
          />
          <EditorContent editor={editor} />
          <Stickers
            stickers={stickers}
            editable={Boolean(editor?.isEditable)}
            onChange={changeStickers}
            sheetRef={sheet}
            t={t}
          />
        </article>
      </div>

      <footer className="doc-footer">
        <span>
          {t('Слов', 'Words')}: <b>{words}</b>
        </span>
        <span>
          {t('Символов', 'Characters')}: <b>{text.replace(/\s/g, '').length}</b>
        </span>
        <span>
          {t('Картинок', 'Pictures')}: <b>{images}</b>/{DOC_LIMITS.images}
        </span>
        <span>
          {t('Стикеров', 'Stickers')}: <b>{stickers.length}</b>
        </span>
      </footer>

      <input
        ref={imageInput}
        type="file"
        hidden
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={(e) => {
          insertImages([...(e.target.files || [])])
          e.target.value = ''
        }}
      />
      <input
        ref={wordInput}
        type="file"
        hidden
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => {
          importWordHere(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <PropertiesDialog
        value={props}
        doc={data}
        t={t}
        maps={treeCtx?.tree?.maps || []}
        onClose={() => setProps(null)}
        onSaved={async () => {
          setProps(null)
          const fresh = await learningApi.doc(id)
          setData((d) => ({
            ...d,
            map_id: fresh.map_id,
            node_id: fresh.node_id,
            breadcrumbs: fresh.breadcrumbs,
            node: fresh.node,
          }))
          treeCtx?.reload()
        }}
        onDeleted={() => {
          pending.current = {}
          clearTimeout(timer.current)
          treeCtx?.reload()
          router.push(data.map_id ? '/app/learning/' + data.map_id : '/app/learning')
        }}
      />
    </div>
  )
}

function PropertiesDialog({ value, doc, maps, t, onClose, onSaved, onDeleted }) {
  const { notify } = useApp()
  const [draft, setDraft] = useState(null),
    [nodes, setNodes] = useState([]),
    [busy, setBusy] = useState(false),
    [confirming, setConfirming] = useState(false)
  useEffect(() => {
    setDraft(value)
    setConfirming(false)
  }, [value])
  useEffect(() => {
    if (draft?.map_id == null) return setNodes([])
    let alive = true
    learningApi
      .map(draft.map_id)
      .then((m) => alive && setNodes(m.nodes || []))
      .catch(() => alive && setNodes([]))
    return () => {
      alive = false
    }
  }, [draft?.map_id])
  const folders = useMemo(() => mapTree(maps), [maps])
  async function save() {
    setBusy(true)
    try {
      await learningApi.updateDoc(doc.id, { map_id: draft.map_id, node_id: draft.node_id })
      notify(t('Сохранено', 'Saved'))
      onSaved()
    } catch (err) {
      notify(
        errorText(err, t, t('Не удалось переместить документ', 'Could not move the document')),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    setBusy(true)
    try {
      await learningApi.deleteDoc(doc.id)
      notify(t('Документ удалён', 'Document deleted'))
      onDeleted()
    } catch (err) {
      notify(
        errorText(err, t, t('Не удалось удалить документ', 'Could not delete the document')),
        'error',
      )
      setBusy(false)
    }
  }
  return (
    <Dialog open={!!draft} title={t('Свойства документа', 'Document properties')} onClose={onClose}>
      {draft && (
        <div className="stack">
          <label className="field">
            {t('Папка', 'Folder')}
            <Select
              value={draft.map_id ?? ''}
              onChange={(v) => setDraft({ map_id: v === '' ? null : Number(v), node_id: null })}
              options={[
                { value: '', label: t('— Без папки —', '— No folder —') },
                ...folders.map((m) => ({ value: m.id, label: ' '.repeat(m.depth) + m.title })),
              ]}
            />
          </label>
          {draft.map_id != null && (
            <label className="field">
              {t('Конспект к теме', 'Notes for topic')}
              <Select
                value={draft.node_id ?? ''}
                onChange={(v) => setDraft({ ...draft, node_id: v === '' ? null : Number(v) })}
                options={[
                  { value: '', label: t('— Ко всей папке —', '— Whole folder —') },
                  ...nodes.map((n) => ({
                    value: n.id,
                    label: n.title + ' · ' + statusLabel(n.status, t),
                  })),
                ]}
              />
            </label>
          )}
          <p className="muted small">
            {t(
              'Документ, привязанный к теме, виден в панели этой темы на карте и на доске.',
              'A document attached to a topic shows in that topic’s panel and on the board.',
            )}
          </p>
          <div className="dialog-actions doc-props-actions">
            {confirming ? (
              <>
                <span className="muted small">{t('Удалить навсегда?', 'Delete for good?')}</span>
                <Button onClick={() => setConfirming(false)}>{t('Нет', 'No')}</Button>
                <Button variant="danger" disabled={busy} onClick={remove}>
                  {t('Удалить', 'Delete')}
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" className="danger-text" onClick={() => setConfirming(true)}>
                  <Icon name="trash" size={16} />
                  {t('Удалить', 'Delete')}
                </Button>
                <span className="spacer" />
                <Button onClick={onClose}>{t('Отмена', 'Cancel')}</Button>
                <Button variant="primary" disabled={busy} onClick={save}>
                  {t('Сохранить', 'Save')}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
