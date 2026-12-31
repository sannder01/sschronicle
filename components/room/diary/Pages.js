'use client'
// Written diary pages grouped by month, searchable by word, date, and mood.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { displayDate } from '@/lib/dates'
import { Face, MOOD_NAMES } from './Mood'
import './windows.css'

const MOODS = Object.keys(MOOD_NAMES)

function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  return b === 1 ? one : many
}

const count = (n, t, ru, en) => `${n} ${t(plural(n, ru), en[n === 1 ? 0 : 1])}`
const fold = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replaceAll('ё', 'е')
const cap = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '')

const weekdayOf = (day, lang) =>
  displayDate(day, lang, { weekday: 'long', day: undefined, month: undefined })

const monthLabel = (key, lang) =>
  cap(
    displayDate(`${key}-01`, lang, {
      month: 'long',
      year: 'numeric',
      day: undefined,
    }).replace(' г.', ''),
  )

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function RetryIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M17.66 2.6v3.74h-3.74" />
    </svg>
  )
}

export function Pages({ day, today, list, error, onRetry, onPick, onClose, t, language = 'ru' }) {
  const dialogRef = useRef(null)
  const searchRef = useRef(null)
  const returnTo = useRef(null)
  const startedInside = useRef(false)
  const titleId = useId()
  const searchId = useId()
  const dateId = useId()
  const [text, setText] = useState('')
  const [mood, setMood] = useState(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const active = document.activeElement
    if (
      !returnTo.current &&
      active &&
      typeof active.focus === 'function' &&
      !dialog.contains(active)
    ) {
      returnTo.current = active
    }
    // Guard open state and close on cleanup so StrictMode remounts cleanly.
    if (!dialog.open) dialog.showModal()
    searchRef.current?.focus({ preventScroll: true })
    return () => {
      if (dialog.open) dialog.close()
      if (returnTo.current?.isConnected) returnTo.current.focus({ preventScroll: true })
    }
  }, [])

  const found = useMemo(() => {
    const words = fold(text).split(/\s+/).filter(Boolean)
    return (list ?? []).filter((p) => {
      if (mood && p.mood !== mood) return false
      if (!words.length) return true
      const names = p.mood && MOOD_NAMES[p.mood] ? MOOD_NAMES[p.mood].join(' ') : ''
      const dateText = displayDate(p.entry_date, language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
      const todayWord = p.entry_date === today ? 'сегодня today' : ''
      const parts = [p.preview ?? '', p.mood_note ?? '', names, dateText, p.entry_date, todayWord]
      const haystack = fold(parts.join(' '))
      return words.every((w) => haystack.includes(w))
    })
  }, [list, text, mood, language, today])

  const months = useMemo(() => {
    const out = []
    for (const p of found) {
      const key = p.entry_date.slice(0, 7)
      if (out.at(-1)?.key !== key) out.push({ key, pages: [] })
      out.at(-1).pages.push(p)
    }
    return out
  }, [found])

  const loading = list == null && !error
  const empty = !error && Array.isArray(list) && list.length === 0
  const noMatch = Boolean(list?.length) && !found.length

  const handleDateChange = (e) => {
    // Ignore partial dates while typing digits on the keyboard.
    if (e.target.validity.valid && e.target.value && e.nativeEvent.inputType !== 'insertText') {
      onPick(e.target.value)
    }
  }

  const handleDateKeyDown = (e) => {
    if (e.key === 'Enter' && e.currentTarget.validity.valid && e.currentTarget.value) {
      e.preventDefault()
      onPick(e.currentTarget.value)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="diary-pages"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        startedInside.current = e.target !== dialogRef.current
      }}
      onClick={(e) => {
        const inside = startedInside.current
        startedInside.current = false
        if (!inside && e.target === dialogRef.current) onClose()
      }}
    >
      <div className="diary-pages-shell">
        <header className="diary-pages-head">
          <h2 id={titleId}>{t('Мои страницы', 'My pages')}</h2>
          <button
            type="button"
            className="diary-pages-close"
            aria-label={t('Закрыть', 'Close')}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>

        <div className="diary-pages-find">
          <div className="diary-pages-field diary-pages-search">
            <label htmlFor={searchId}>{t('Найти страницу', 'Find a page')}</label>
            <input
              id={searchId}
              ref={searchRef}
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('слово, дата, настроение', 'a word, a date, a mood')}
            />
          </div>

          <div className="diary-pages-row">
            <div className="diary-pages-field diary-pages-date">
              <label htmlFor={dateId}>{t('Открыть дату', 'Open a date')}</label>
              <input
                id={dateId}
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                defaultValue={day || ''}
                onChange={handleDateChange}
                onKeyDown={handleDateKeyDown}
              />
            </div>

            <div className="diary-pages-field diary-pages-moods-wrap">
              <span className="diary-pages-label">{t('Настроение', 'Mood')}</span>
              <div className="diary-pages-moods" role="group" aria-label={t('Настроение', 'Mood')}>
                {MOODS.map((m) => {
                  const label = t(...MOOD_NAMES[m])
                  return (
                    <button
                      key={m}
                      type="button"
                      className="diary-pages-mood"
                      aria-pressed={mood === m}
                      title={label}
                      aria-label={label}
                      onClick={() => setMood((cur) => (cur === m ? null : m))}
                    >
                      <Face mood={m} />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="diary-pages-body" aria-busy={loading || undefined}>
          {loading && (
            <p className="diary-pages-state" role="status">
              <span className="diary-pages-spin" aria-hidden="true" />
              <span>{t('Загрузка страниц…', 'Loading pages…')}</span>
            </p>
          )}

          {Boolean(error) && (
            <div role="alert" className="diary-pages-state diary-pages-error">
              <p>
                {t(
                  'Не удалось загрузить страницы. Проверьте подключение.',
                  'Could not load the pages. Check your connection.',
                )}
              </p>
              {onRetry && (
                <button type="button" className="diary-pages-retry" onClick={onRetry}>
                  <RetryIcon />
                  <span>{t('Повторить', 'Retry')}</span>
                </button>
              )}
            </div>
          )}

          {empty && <p className="diary-pages-state">{t('Записей пока нет', 'No pages yet')}</p>}

          {noMatch && (
            <p className="diary-pages-state">{t('Такой страницы нет', 'No such page')}</p>
          )}

          {months.map(({ key, pages }) => (
            <section key={key} className="diary-pages-month">
              <h3>
                <span>{monthLabel(key, language)}</span>
                <small>
                  {count(pages.length, t, ['страница', 'страницы', 'страниц'], ['page', 'pages'])}
                </small>
              </h3>
              <ul className="diary-pages-list">
                {pages.map((p) => {
                  const hasMood = Boolean(p.mood && MOOD_NAMES[p.mood])
                  const note = p.mood_note?.trim()
                  const moodWords = note || (hasMood ? t(...MOOD_NAMES[p.mood]).toLowerCase() : '')
                  const dayTitle =
                    p.entry_date === today
                      ? t('Сегодня', 'Today')
                      : cap(weekdayOf(p.entry_date, language))
                  return (
                    <li key={p.entry_date}>
                      <button
                        type="button"
                        className="diary-pages-item"
                        onClick={() => onPick(p.entry_date)}
                        aria-current={p.entry_date === day ? 'date' : undefined}
                      >
                        <b className="diary-pages-day">{Number(p.entry_date.slice(8))}</b>
                        <span className="diary-pages-info">
                          <span className="diary-pages-meta">
                            {dayTitle}
                            {moodWords && `, ${moodWords}`}
                          </span>
                          <span
                            className="diary-pages-preview"
                            data-empty={!p.preview ? '' : undefined}
                          >
                            {p.preview || t('Пустая страница', 'An empty page')}
                          </span>
                        </span>
                        {hasMood && (
                          <span className="diary-pages-face" aria-hidden="true">
                            <Face mood={p.mood} />
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  )
}
