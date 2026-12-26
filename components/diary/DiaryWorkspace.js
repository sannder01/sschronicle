'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Lora } from 'next/font/google'
import { EditorContent, useEditor } from '@tiptap/react'
import { useApp } from '@/components/AppContext'
import { Button, ErrorState, LoadingState } from '@/components/ui'
import Icon from '@/components/Icon'
import { api } from '@/lib/client'
import { addDays, displayDate, todayInZone } from '@/lib/dates'
import {
  LIMITS,
  MOODS,
  PAPERS,
  validDiaryDate,
  cardColor,
  textToRich,
} from '@/lib/diary/format.mjs'
import { DOC_LIMITS, documentText } from '@/lib/learning-docs/format.mjs'
import { DiaryWriter } from '@/lib/diary/autosave.mjs'
import { docExtensions } from '@/components/learning/docs/extensions'
import { prepareImage, imageFiles, countImages } from '@/components/learning/docs/images'
import Ribbon from '@/components/learning/docs/Ribbon'
import Stickers, { newStickerId } from '@/components/learning/docs/Stickers'
import DiaryDrawing from './DiaryDrawing'
import DiaryPhotos from './DiaryPhotos'
import { Stage, useMatterData } from '@/components/matter/store'
import { diaryBook } from '@/components/matter/numbers'
import '@/components/learning/docs/docs.css'
import './diary.css'

const serif = Lora({ subsets: ['latin', 'cyrillic'], variable: '--doc-serif', display: 'swap' })
const moodSymbols = ['😊', '😌', '✨', '😴']
const moodLabels = (t) => [
  t('Радостно', 'Happy'),
  t('Спокойно', 'Calm'),
  t('Вдохновение', 'Inspired'),
  t('Усталость', 'Tired'),
]
const SHEET_PAPER = { ruled: 'lined', grid: 'grid', plain: 'plain' }

/** Sticky notes from the old "notes in the margins" become stickers on the sheet. */
function cardsToStickers(cards) {
  return cards.slice(0, DOC_LIMITS.stickers).map((card, i) => ({
    id: newStickerId() + i,
    kind: 'note',
    x: i % 2 ? 0.52 : 0.04,
    y: 330 + Math.floor(i / 2) * 190,
    rot: ((i % 3) - 1) * 1.5,
    w: 220,
    color: cardColor(card.color) === 'white' ? 'blue' : 'yellow',
    text: card.text.slice(0, DOC_LIMITS.stickerText),
  }))
}

function DiaryEntry({ day, userId, language, t, notify, theme, onSaved }) {
  const [state, setState] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const writer = useRef(null)
  const sheet = useRef(null)
  const imageInput = useRef(null)
  const editorRef = useRef(null)
  useEffect(() => {
    let active = true
    let instance
    setError(null)
    setState(null)
    api(`/api/diary/${day}`)
      .then((entry) => {
        if (!active) return
        let storage
        try {
          storage = window.sessionStorage
        } catch {
          /* In-memory editing still works. */
        }
        instance = new DiaryWriter({
          entry,
          userId,
          storage,
          request: async (body) => {
            const saved = await api(`/api/diary/${day}`, { method: 'PUT', body })
            onSaved({
              entry_date: day,
              version: saved.version,
              preview: saved.document.text.slice(0, 120),
              mood: saved.document.mood,
              mood_note: saved.document.mood_note,
            })
            return saved
          },
          onChange: (snapshot) => {
            if (!active) return
            setState(snapshot)
          },
        })
        writer.current = instance
        // the old margin notes move onto the sheet as stickers
        const doc = instance.document
        if (doc.cards.length && !(doc.stickers || []).length)
          instance.update({ cards: [], stickers: cardsToStickers(doc.cards) })
        setState(instance.snapshot())
      })
      .catch((err) => {
        if (active) setError(err)
      })
    const unload = (event) => {
      if (!writer.current?.dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    const flush = () => writer.current?.flush()
    const online = () => writer.current?.flush(true)
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('beforeunload', unload)
    window.addEventListener('pagehide', flush)
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      active = false
      window.removeEventListener('beforeunload', unload)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', hidden)
      instance?.dispose()
      writer.current = null
    }
  }, [day, userId, attempt, onSaved])

  // ---------- the page as a document, same editor as in Learning ----------
  async function insertImages(files, at) {
    const editor = editorRef.current
    if (!editor || !files.length) return
    let room = LIMITS.richImages - countImages(editor.getJSON())
    if (room <= 0)
      return notify(
        t(
          `Не больше ${LIMITS.richImages} картинок на странице`,
          `Up to ${LIMITS.richImages} pictures per page`,
        ),
        'error',
      )
    for (const file of files.slice(0, room)) {
      try {
        const { src, width } = await prepareImage(file)
        const attrs = {
          src,
          alt: file.name?.replace(/\.[a-z0-9]+$/i, '').slice(0, 120) || null,
          width: width < 500 ? Math.max(20, Math.round((width / 720) * 100)) : null,
        }
        editor
          .chain()
          .focus()
          .insertContentAt(at ?? editor.state.selection.to, { type: 'image', attrs })
          .run()
        room--
      } catch {
        notify(
          t(
            'Не удалось открыть картинку (подойдут JPG, PNG, WebP, GIF до 25 МБ)',
            'Could not open the picture (JPG, PNG, WebP or GIF up to 25 MB)',
          ),
          'error',
        )
      }
    }
  }
  const insertRef = useRef(insertImages)
  insertRef.current = insertImages
  const extensions = useMemo(
    () =>
      docExtensions({
        placeholder: t(
          'Что хочется запомнить об этом дне? Начните с одной мысли…',
          'What would you like to remember about this day? Start with a single thought…',
        ),
      }),
    [t],
  )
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
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('Запись в дневнике', 'Diary entry'),
      },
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
        insertRef.current(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate: ({ editor: ed }) => {
      const rich = ed.getJSON()
      writer.current?.update({ rich, text: documentText(rich).slice(0, LIMITS.text) })
    },
  })
  editorRef.current = editor
  const loaded = state !== null
  const showDocument = useCallback(() => {
    const ed = editorRef.current
    const doc = writer.current?.document
    if (!ed || ed.isDestroyed || !doc) return
    ed.commands.setContent(doc.rich || textToRich(doc.text), { emitUpdate: false })
    ed.setEditable(true)
  }, [])
  useEffect(() => {
    if (editor && loaded) showDocument()
  }, [editor, loaded, showDocument])

  if (error)
    return <ErrorState error={error} onRetry={() => setAttempt((value) => value + 1)} t={t} />
  if (!state) return <LoadingState label={t('Открываем страницу…', 'Opening your page…')} />
  const doc = state.document
  const update = (patch) => writer.current.update(patch)
  const stickers = doc.stickers || []
  const resolve = async (choice) => {
    await writer.current?.resolve(choice)
    if (choice === 'server') showDocument()
  }
  function addSticker(kind, emoji) {
    if (stickers.length >= DOC_LIMITS.stickers)
      return notify(
        t(
          `Не больше ${DOC_LIMITS.stickers} стикеров на странице`,
          `Up to ${DOC_LIMITS.stickers} stickers per page`,
        ),
        'error',
      )
    const rect = sheet.current?.getBoundingClientRect()
    const y = Math.round(
      rect ? Math.max(30, Math.min(rect.height - 140, innerHeight * 0.32 - rect.top)) : 60,
    )
    const jitter = (Math.random() - 0.5) * 0.08
    const s =
      kind === 'stamp'
        ? {
            id: newStickerId(),
            kind: 'stamp',
            emoji,
            x: 0.82 + jitter,
            y,
            rot: Math.round((Math.random() - 0.5) * 16),
            size: 52,
          }
        : {
            id: newStickerId(),
            kind: 'note',
            x: 0.62 + jitter,
            y,
            rot: Math.round((Math.random() - 0.5) * 50) / 10,
            w: 210,
            color: 'yellow',
            text: '',
          }
    update({ stickers: [...stickers, s] })
    if (kind !== 'stamp')
      setTimeout(
        () => sheet.current?.querySelector(`[data-sticker="${s.id}"] textarea`)?.focus(),
        60,
      )
  }
  const lowest = stickers.reduce(
    (max, s) => Math.max(max, s.y + (s.kind === 'stamp' ? s.size : 220)),
    0,
  )
  const status =
    state.status === 'saved'
      ? state.version
        ? t('Все изменения сохранены', 'All changes saved')
        : t('Новая страница', 'A fresh page')
      : state.status === 'saving'
        ? t('Сохраняем…', 'Saving…')
        : state.status === 'error'
          ? t('Не удалось сохранить', 'Could not save')
          : state.conflict
            ? t('Нужно выбрать версию', 'Choose a version')
            : t('Есть изменения…', 'Unsaved changes…')
  const labels = moodLabels(t)
  return (
    <div className={`diary-entry ${serif.variable}`}>
      <div className="diary-page-tools">
        <div className="diary-paper-options" role="group" aria-label={t('Бумага', 'Paper')}>
          {PAPERS.map((paper, i) => (
            <button
              key={paper}
              type="button"
              aria-pressed={doc.paper === paper}
              onClick={() => update({ paper })}
            >
              {[t('Линии', 'Lines'), t('Клетка', 'Grid'), t('Чистый лист', 'Plain')][i]}
            </button>
          ))}
        </div>
        <span className={`diary-save-state ${state.status}`} role="status">
          <span />
          {status}
        </span>
      </div>
      {state.status === 'error' && (
        <div className="diary-alert" role="alert">
          <p>
            {writer.current?.error?.status === 401
              ? t(
                  'Сессия истекла. Войдите снова, чтобы сохранить страницу.',
                  'Your session expired. Sign in again to save this page.',
                )
              : writer.current?.error?.status === 400 || writer.current?.error?.status === 413
                ? t(
                    'Страница слишком большая: уберите часть картинок.',
                    'The page is too large: remove some pictures.',
                  )
                : t(
                    'Проверьте подключение. Изменения пока не сохранены в аккаунте.',
                    'Check your connection. Changes have not been saved to your account yet.',
                  )}
          </p>
          <Button onClick={() => writer.current.flush(true)}>
            {t('Повторить сохранение', 'Retry saving')}
          </Button>
        </div>
      )}
      {state.conflict && (
        <div className="diary-alert" role="alert">
          <div>
            <strong>
              {state.status === 'recovered'
                ? t('На устройстве есть черновик', 'There is a draft on this device')
                : t('Страница изменилась в другом окне', 'This page changed in another window')}
            </strong>
            <p>
              {t(
                'Сейчас показан ваш текст. Выберите, какую страницу сохранить.',
                'Your text is shown below. Choose which page to keep.',
              )}
            </p>
            {state.conflict.document.text && (
              <blockquote>{state.conflict.document.text.slice(0, 240)}</blockquote>
            )}
          </div>
          <div className="diary-dialog-actions">
            <Button onClick={() => resolve('server')}>
              {t('Открыть сохранённую', 'Use saved page')}
            </Button>
            <Button variant="primary" onClick={() => resolve('local')}>
              {t('Сохранить мой вариант', 'Keep my version')}
            </Button>
          </div>
        </div>
      )}
      {state.dirty && state.storageError && (
        <p className="diary-tool-hint" role="status">
          {t(
            'Черновик недоступен. Не закрывайте вкладку до сохранения.',
            'Draft storage is unavailable. Keep this tab open until saved.',
          )}
        </p>
      )}

      <section className="diary-mood" aria-label={t('Настроение дня', 'Today’s mood')}>
        <h2>{t('Как ты сегодня?', 'How are you today?')}</h2>
        <div className="diary-mood-chips" role="group" aria-label={t('Настроение', 'Mood')}>
          {MOODS.map((mood, i) => (
            <button
              type="button"
              key={mood}
              aria-label={labels[i]}
              aria-pressed={doc.mood === mood}
              onClick={() => update({ mood: doc.mood === mood ? null : mood })}
            >
              <b aria-hidden="true">{moodSymbols[i]}</b>
              <span>{labels[i]}</span>
            </button>
          ))}
        </div>
        <input
          className="diary-mood-note"
          type="text"
          value={doc.mood_note || ''}
          maxLength={LIMITS.moodNote}
          aria-label={t('Настроение своими словами', 'Mood in your own words')}
          placeholder={t(
            'Или своими словами: «тревожно, но бодро»…',
            'Or in your own words: “nervous but upbeat”…',
          )}
          onChange={(e) => update({ mood_note: e.target.value.replace(/[\r\n]+/g, ' ') })}
        />
      </section>

      <div className="doc-ribbon-wrap diary-ribbon">
        <Ribbon
          editor={editor}
          t={t}
          disabled={!editor?.isEditable}
          onPickImage={() => imageInput.current?.click()}
          onAddSticker={() => addSticker('note')}
          onAddStamp={(e) => addSticker('stamp', e)}
        />
      </div>
      <input
        ref={imageInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        onChange={(e) => {
          insertImages([...e.target.files])
          e.target.value = ''
        }}
      />

      <article
        ref={sheet}
        className={`doc-sheet diary-sheet diary-paper diary-paper-${doc.paper} paper-${SHEET_PAPER[doc.paper]} font-serif${theme === 'dark' ? ' sheet-dark' : ''}`}
        style={{ minHeight: Math.max(560, lowest + 60) }}
      >
        <header className="diary-sheet-header">
          <p className="diary-weekday">
            {displayDate(day, language, { weekday: 'long', day: undefined, month: undefined })}
          </p>
          <h2>
            {displayDate(day, language, { day: 'numeric', month: 'long' })}
            <span className="diary-date-year">{day.slice(0, 4)}</span>
          </h2>
          {(doc.mood || doc.mood_note) && (
            <p className="diary-sheet-mood">
              {doc.mood && <span aria-hidden="true">{moodSymbols[MOODS.indexOf(doc.mood)]}</span>}
              {doc.mood_note || labels[MOODS.indexOf(doc.mood)]}
            </p>
          )}
        </header>
        <EditorContent editor={editor} />
        <Stickers
          stickers={stickers}
          editable={Boolean(editor?.isEditable)}
          onChange={(next) => update({ stickers: next })}
          sheetRef={sheet}
          t={t}
        />
      </article>

      <div className="diary-extras">
        <DiaryDrawing strokes={doc.strokes} onChange={(strokes) => update({ strokes })} t={t} />
        <DiaryPhotos
          photos={doc.photos || []}
          t={t}
          onAdd={(photo) => {
            const current = writer.current
            if (!current) return false
            const photos = current.document.photos || []
            if (photos.length >= LIMITS.photos) return false
            current.update({ photos: [...photos, photo] })
            return true
          }}
          onRemove={(id) => {
            const current = writer.current
            if (current)
              current.update({
                photos: (current.document.photos || []).filter((photo) => photo.id !== id),
              })
          }}
        />
      </div>
    </div>
  )
}

export default function DiaryWorkspace() {
  const { user, settings, language, t, notify, theme } = useApp()
  const router = useRouter()
  const params = useSearchParams()
  const today = todayInZone(settings.timezone || 'UTC')
  const requested = params.get('day')
  const day = validDiaryDate(requested) ? requested : today
  const [entries, setEntries] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const current = ++generation.current
    setLoading(true)
    try {
      const rows = await api('/api/diary')
      if (generation.current === current) {
        setEntries((previous) => {
          const merged = new Map(rows.map((row) => [row.entry_date, row]))
          for (const row of previous)
            if (!merged.has(row.entry_date) || merged.get(row.entry_date).version <= row.version)
              merged.set(row.entry_date, row)
          return [...merged.values()].sort((a, b) => b.entry_date.localeCompare(a.entry_date))
        })
        setError(null)
      }
    } catch (err) {
      if (generation.current === current) setError(err)
    } finally {
      if (generation.current === current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    const counter = generation
    load()
    return () => {
      counter.current++
    }
  }, [load])
  const saved = useCallback((entry) => {
    setEntries((rows) =>
      [entry, ...rows.filter((row) => row.entry_date !== entry.entry_date)].sort((a, b) =>
        b.entry_date.localeCompare(a.entry_date),
      ),
    )
  }, [])
  const written = entries.some((row) => row.entry_date === day && row.preview)
  useMatterData('diary', diaryBook(day, written))
  const select = (value) => {
    if (validDiaryDate(value)) router.push(`/app/diary?day=${value}`, { scroll: false })
  }
  return (
    <div className="diary-workspace">
      <header className="page-header diary-header">
        <div>
          <h1>{t('Дневник', 'Diary')}</h1>
        </div>
        <Button onClick={() => select(today)}>
          <Icon name="plus" size={17} />
          {t('Сегодняшняя страница', 'Today’s page')}
        </Button>
      </header>
      <div className="diary-layout">
        <aside className="diary-archive" aria-label={t('Страницы дневника', 'Diary pages')}>
          <Stage className="diary-stage" />
          <div className="diary-archive-title">
            <Icon name="diary" size={19} />
            <h2>{t('Мои страницы', 'My pages')}</h2>
            <span>{entries.length}</span>
          </div>
          <label className="diary-date-label" htmlFor="diary-date">
            {t('Открыть дату', 'Open a date')}
          </label>
          <input
            id="diary-date"
            className="input diary-date-input"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={day}
            onChange={(e) => select(e.target.value)}
          />
          <div className="diary-day-step">
            <Button
              variant="ghost"
              aria-label={t('Предыдущий день', 'Previous day')}
              disabled={day === '0001-01-01'}
              onClick={() => select(addDays(day, -1))}
            >
              <Icon name="back" size={17} />
            </Button>
            <button type="button" onClick={() => select(today)}>
              {t('Сегодня', 'Today')}
            </button>
            <Button
              variant="ghost"
              aria-label={t('Следующий день', 'Next day')}
              disabled={day === '9999-12-31'}
              onClick={() => select(addDays(day, 1))}
            >
              <Icon name="chevron" size={17} />
            </Button>
          </div>
          {error ? (
            <ErrorState error={error} onRetry={load} t={t} />
          ) : loading ? (
            <LoadingState label={t('Загрузка…', 'Loading…')} />
          ) : (
            <div className="diary-page-list">
              {entries.length ? (
                entries.map((entry) => (
                  <button
                    type="button"
                    key={entry.entry_date}
                    aria-current={entry.entry_date === day ? 'date' : undefined}
                    className={`diary-page-link ${entry.entry_date === day ? 'active' : ''}`}
                    onClick={() => select(entry.entry_date)}
                  >
                    <span className="diary-page-link-top">
                      <strong>
                        {displayDate(entry.entry_date, language, { year: 'numeric' })}
                      </strong>
                      <span aria-hidden="true">{moodSymbols[MOODS.indexOf(entry.mood)] || ''}</span>
                    </span>
                    {entry.mood_note && <span className="diary-page-mood">{entry.mood_note}</span>}
                    <span className="diary-page-preview">
                      {entry.preview || t('Пустая страница', 'An empty page')}
                    </span>
                  </button>
                ))
              ) : (
                <div className="diary-archive-empty">
                  <span aria-hidden="true">✧</span>
                  <p>{t('Записей пока нет', 'No pages yet')}</p>
                </div>
              )}
            </div>
          )}
        </aside>
        <DiaryEntry
          key={`${user.id}:${day}`}
          day={day}
          userId={user.id}
          language={language}
          t={t}
          notify={notify}
          theme={theme}
          onSaved={saved}
        />
      </div>
    </div>
  )
}
