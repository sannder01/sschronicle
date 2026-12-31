'use client'
// Two pages of one day: the day itself, its mood, a drawing and photos on the left, words on the right.
// On a narrow screen everything is on one long page. The same pages without an editor (`still`) are shown while a sheet is turned.
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react'
import { displayDate } from '@/lib/dates'
import { MOODS } from '@/lib/diary/format.mjs'
import { documentText } from '@/lib/learning-docs/format.mjs'
import { sound } from '../../ui/sound'
import { Button, Icon, Line, Paper, Pocket, Prop } from '../../ui/things'
import { useWorld } from '../../ui/context'
import { Ink, Still, Stickers, stickersEnd, useWriting } from '../../ui/writing'
import { Drawing } from './Drawing'
import { MOOD_NAMES, weekdayOf } from './Pages'
import { Photos } from './Photos'
import { blank, richOf } from './usePage'

const nothing = () => {}
/** The state of a page that is only looked at. */
export const stillBook = (page) => ({ page: page ?? blank, ready: true, status: 'saved', version: 1, update: nothing })

/**
 * book: what usePage() gives. ref: { left, right } elements of the pages.
 * onEditor(editor, glue): the pen case works with this editor. pen, setPen: ink of the drawing.
 */
export const Spread = forwardRef(function Spread({ day, book, still, single, scale, pen, setPen, onEditor, onPages, sheet, fresh }, ref) {
  const { t } = useWorld()
  const [epoch, setEpoch] = useState(0)
  const page = book.page ?? blank
  const left = useRef(null)
  const right = useRef(null)
  if (ref) ref.current = { left, right }
  const own = useRef(null)
  const paper = sheet ?? own
  const words = (
    <div className="page-words" ref={paper} style={{ minHeight: stickersEnd(page.stickers ?? []) }}>
      {!book.page && !book.error ? (
        <p className="page-wait">{t('Открываем страницу…', 'Opening your page…')}</p>
      ) : still || !book.ready ? (
        <Still doc={richOf(page)} aria-hidden="true" />
      ) : (
        <Words key={`${day}-${epoch}`} page={page} update={book.update} onEditor={onEditor} />
      )}
      <Stickers list={page.stickers ?? []} onChange={(stickers) => book.update({ stickers })} editable={book.ready && !still} sheet={paper} scale={scale} fresh={fresh} />
    </div>
  )
  const memories = (
    <>
      <Drawing strokes={page.strokes} onChange={(strokes) => book.update({ strokes })} pen={pen} setPen={setPen} editable={!!book.page} />
      <Photos photos={page.photos ?? []} onChange={(photos) => book.update({ photos })} editable={!!book.page} />
    </>
  )
  const head = <DayHead day={day} page={page} book={book} onPages={onPages} />
  const trouble = !still && (
    <Trouble
      book={book}
      onServer={() => {
        book.resolve('server')
        setEpoch((n) => n + 1)
      }}
    />
  )
  return (
    <>
      <section className="page" data-side="left" ref={left} aria-label={single ? undefined : t('День', 'The day')}>
        {!single && (
          <div className="page-in" data-scroll="">
            <div className="page-day-side">
              {head}
              {memories}
            </div>
          </div>
        )}
      </section>
      <section className="page" data-side="right" ref={right} data-paper={page.paper ?? 'ruled'} aria-label={t('Запись', 'The entry')}>
        <div className="page-in" data-scroll="">
          <div className="page-long">
            {single && head}
            {trouble}
            {words}
            {single && memories}
          </div>
        </div>
        <Status book={book} />
      </section>
    </>
  )
})

function Words({ page, update, onEditor }) {
  const { t } = useWorld()
  const [doc] = useState(() => richOf(page))
  const change = useCallback((rich) => update({ rich, text: documentText(rich).slice(0, 30000) }), [update])
  const { editor, glue } = useWriting({
    doc,
    onChange: change,
    label: t('Запись в дневнике', 'Diary entry'),
    placeholder: t('Что хочется запомнить об этом дне? Начните с одной мысли…', 'What would you like to remember about this day? Start with a single thought…'),
  })
  useEffect(() => {
    onEditor?.(editor && { editor, glue })
    return () => onEditor?.(null)
  }, [editor, glue, onEditor])
  return editor ? <Ink editor={editor} /> : <Still doc={doc} />
}

function DayHead({ day, page, book, onPages }) {
  const { t, lang, today } = useWorld()
  const words = page.mood_note || (page.mood ? t(...MOOD_NAMES[page.mood]) : '')
  return (
    <header className="page-head">
      <h1>
        <button type="button" onClick={onPages} title={t('Мои страницы', 'My pages')}>
          <b>{Number(day.slice(8))}</b>
          <span>
            {displayDate(day, lang, { day: 'numeric', month: 'long' }).replace(/^\d+\s*|\s*\d+$/g, '')}
            <small>
              {weekdayOf(day, lang)}, {Number(day.slice(0, 4))}
            </small>
          </span>
          <span className="sr">{t('Мои страницы', 'My pages')}</span>
        </button>
      </h1>
      {day === today && <i className="page-today">{t('сегодня', 'today')}</i>}
      <Mood page={page} book={book} words={words} />
    </header>
  )
}

function Mood({ page, book, words }) {
  const { t } = useWorld()
  const [note, setNote] = useState(page.mood_note ?? '')
  useEffect(() => setNote(page.mood_note ?? ''), [page.mood_note])
  return (
    <span className="mood" data-set={!!page.mood || undefined}>
      <em>{words || t('Как ты сегодня?', 'How are you today?')}</em>
      <Pocket
        label={words ? `${t('Настроение дня', 'Today’s mood')}: ${words}` : t('Как ты сегодня?', 'How are you today?')}
        disabled={!book.ready}
        button={page.mood ? <Prop key={page.mood} name={`mood-${page.mood}`} className="mood-seal" /> : <i className="mood-empty" />}
      >
        {(close) => (
          <span className="moods">
            <b>{t('Как ты сегодня?', 'How are you today?')}</b>
            <span role="radiogroup" aria-label={t('Настроение', 'Mood')}>
              {MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={page.mood === m}
                  onClick={() => {
                    sound.play('seal')
                    book.update({ mood: page.mood === m ? null : m })
                    close()
                  }}
                >
                  <Prop name={`mood-${m}`} />
                  {t(...MOOD_NAMES[m])}
                </button>
              ))}
            </span>
            <Line
              value={note}
              maxLength={80}
              aria-label={t('Настроение своими словами', 'Mood in your own words')}
              placeholder={t('Или своими словами: «тревожно, но бодро»…', 'Or in your own words: “nervous but upbeat”…')}
              onChange={(e) => {
                const text = e.target.value.replace(/\s+/g, ' ')
                setNote(text)
                book.update({ mood_note: text })
              }}
              onKeyDown={(e) => e.key === 'Enter' && close()}
            />
          </span>
        )}
      </Pocket>
    </span>
  )
}

function Status({ book }) {
  const { t } = useWorld()
  const [icon, text] = {
    saved: book.version || !book.page ? ['check', t('Все изменения сохранены', 'All changes saved')] : ['quill', t('Новая страница', 'A fresh page')],
    pending: ['quill', t('Есть изменения…', 'Unsaved changes…')],
    saving: ['hourglass', t('Сохраняем…', 'Saving…')],
    error: ['alert', t('Не удалось сохранить', 'Could not save')],
    conflict: ['alert', t('Нужно выбрать версию', 'Choose a version')],
    recovered: ['alert', t('Нужно выбрать версию', 'Choose a version')],
  }[book.status]
  return (
    <p className="page-status" data-state={book.status} role="status">
      <Icon name={icon} />
      {text}
    </p>
  )
}

/** A slip of paper on the page when something is wrong with it. */
function Trouble({ book, onServer }) {
  const { t } = useWorld()
  if (book.error)
    return (
      <Paper kind={1} className="trouble" role="alert">
        <b>{t('Не удалось загрузить данные', 'Could not load data')}</b>
        <p>{t('Проверьте подключение и попробуйте ещё раз.', 'Check your connection and try again.')}</p>
        <Button tone="wax" icon="refresh" onClick={book.retry}>
          {t('Повторить', 'Retry')}
        </Button>
      </Paper>
    )
  if (book.conflict)
    return (
      <Paper kind={1} className="trouble" role="alert">
        <b>{book.status === 'recovered' ? t('На устройстве есть черновик', 'There is a draft on this device') : t('Страница изменилась в другом окне', 'This page changed in another window')}</b>
        <p>{t('Сейчас показан ваш текст. Выберите, какую страницу сохранить.', 'Your text is shown below. Choose which page to keep.')}</p>
        <blockquote>{book.conflict.document?.text?.trim().slice(0, 240) || t('Пустая страница', 'An empty page')}</blockquote>
        <span>
          <Button tone="wax" onClick={() => book.resolve('local')}>
            {t('Сохранить мой вариант', 'Keep my version')}
          </Button>
          <Button onClick={onServer}>{t('Открыть сохранённую', 'Use saved page')}</Button>
        </span>
      </Paper>
    )
  if (book.status === 'error') {
    const code = book.failure?.status
    return (
      <Paper kind={1} className="trouble" role="alert">
        <p>
          {code === 401
            ? t('Сессия истекла. Войдите снова, чтобы сохранить страницу.', 'Your session expired. Sign in again to save this page.')
            : code === 400 || code === 413
              ? t('Страница слишком большая: уберите часть картинок.', 'The page is too large: remove some pictures.')
              : t('Проверьте подключение. Изменения пока не сохранены в аккаунте.', 'Check your connection. Changes have not been saved to your account yet.')}
        </p>
        <Button tone="wax" icon="refresh" onClick={book.save}>
          {t('Повторить сохранение', 'Retry saving')}
        </Button>
      </Paper>
    )
  }
  if (book.storageError && book.dirty)
    return (
      <Paper kind={1} className="trouble" role="status">
        <p>{t('Черновик недоступен. Не закрывайте вкладку до сохранения.', 'Draft storage is unavailable. Keep this tab open until saved.')}</p>
      </Paper>
    )
  return null
}
