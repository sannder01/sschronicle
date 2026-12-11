'use client'
// "How are my subjects going": a plain list the learner keeps by hand. Each line is a subject
// or goal, one of three states (fine / needs work / not fine) and an optional short note.
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useApp } from '@/components/AppContext'
import { learningApi } from './shared'

export const SUBJECT_STATES = [
  { value: 'ok', ru: 'Норм', en: 'Fine' },
  { value: 'improve', ru: 'Подтянуть', en: 'Needs work' },
  { value: 'bad', ru: 'Не норм', en: 'Not fine' },
]

function ago(date, language) {
  const s = (new Date(date).getTime() - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(language === 'en' ? 'en' : 'ru', { numeric: 'auto' })
  for (const [unit, size] of [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ])
    if (Math.abs(s) >= size) return rtf.format(Math.round(s / size), unit)
  return language === 'en' ? 'just now' : 'только что'
}

/** Text field that saves on blur or Enter, and goes back on Escape. */
function InlineField({ value, onSave, className, label, placeholder, max, required }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    const v = draft.trim()
    if (v === value || (required && !v)) return setDraft(value)
    onSave(v)
  }
  return (
    <input
      className={className}
      value={draft}
      maxLength={max}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          setTimeout(() => e.target.blur())
        }
      }}
    />
  )
}

export default function SubjectStates() {
  const { t, language, notify } = useApp()
  const [items, setItems] = useState(null),
    [title, setTitle] = useState(''),
    [adding, setAdding] = useState(false)
  const removing = useRef(new Map()) // id -> timer: deletion waits a few seconds for "Undo"

  const load = useCallback(async () => {
    try {
      setItems(await learningApi.subjects())
    } catch {
      setItems((v) => v || [])
      notify(t('Не удалось загрузить предметы', 'Could not load subjects'), 'error')
    }
  }, [notify, t])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    const pending = removing.current
    return () => {
      for (const [id, timer] of pending) {
        clearTimeout(timer)
        learningApi.deleteSubject(id).catch(() => {})
      }
    }
  }, [])

  const patch = async (item, body) => {
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, ...body } : x)))
    try {
      const saved = await learningApi.updateSubject(item.id, body)
      setItems((list) => list.map((x) => (x.id === item.id ? saved : x)))
    } catch {
      setItems((list) => list.map((x) => (x.id === item.id ? item : x)))
      notify(t('Не удалось сохранить', 'Could not save'), 'error')
    }
  }

  const add = async (e) => {
    e.preventDefault()
    const name = title.trim()
    if (!name || adding) return
    setAdding(true)
    try {
      const saved = await learningApi.createSubject({ title: name })
      setItems((list) => [...list, saved])
      setTitle('')
    } catch (err) {
      notify(
        err?.code === 'LIMIT_REACHED'
          ? t('Слишком много предметов', 'Too many subjects')
          : t('Не удалось добавить', 'Could not add'),
        'error',
      )
    } finally {
      setAdding(false)
    }
  }

  const remove = (item) => {
    const index = items.findIndex((x) => x.id === item.id)
    setItems((list) => list.filter((x) => x.id !== item.id))
    const timer = setTimeout(() => {
      removing.current.delete(item.id)
      learningApi.deleteSubject(item.id).catch(() => {
        setItems((list) => [...list.slice(0, index), item, ...list.slice(index)])
        notify(t('Не удалось удалить', 'Could not delete'), 'error')
      })
    }, 5000)
    removing.current.set(item.id, timer)
    toast(t(`«${item.title}» удалён`, `"${item.title}" removed`), {
      duration: 5000,
      action: {
        label: t('Вернуть', 'Undo'),
        onClick: () => {
          clearTimeout(removing.current.get(item.id))
          removing.current.delete(item.id)
          setItems((list) => {
            const next = [...list]
            next.splice(Math.min(index, next.length), 0, item)
            return next
          })
        },
      },
    })
  }

  const count = (state) => (items || []).filter((x) => x.state === state).length

  return (
    <section className="panel ls-panel" aria-labelledby="ls-title">
      <div className="ls-head">
        <h2 id="ls-title">{t('Как дела по предметам', 'How my subjects are going')}</h2>
        {items?.length > 0 && (
          <p className="ls-counts">
            {SUBJECT_STATES.map((s) => (
              <span key={s.value} className={`ls-count ${s.value}`}>
                <span className="ls-dot" aria-hidden="true" />
                {t(s.ru, s.en)} {count(s.value)}
              </span>
            ))}
          </p>
        )}
      </div>

      {items === null ? (
        <p className="muted ls-empty">{t('Загрузка…', 'Loading…')}</p>
      ) : (
        <>
          {items.length === 0 && (
            <p className="muted ls-empty">
              {t(
                'Запишите предметы или цели и отмечайте, как по ним дела: норм, подтянуть или не норм.',
                'Write down subjects or goals and mark how each is going: fine, needs work or not fine.',
              )}
            </p>
          )}
          <ul className="ls-list">
            {items.map((item) => (
              <li key={item.id} className={`ls-row ${item.state}`}>
                <span className="ls-bar" aria-hidden="true" />
                <div className="ls-main">
                  <InlineField
                    className="ls-name"
                    value={item.title}
                    max={120}
                    required
                    label={t('Предмет', 'Subject')}
                    onSave={(v) => patch(item, { title: v })}
                  />
                  <InlineField
                    className="ls-note"
                    value={item.note}
                    max={300}
                    label={t('Заметка', 'Note') + ': ' + item.title}
                    placeholder={t('+ заметка', '+ note')}
                    onSave={(v) => patch(item, { note: v })}
                  />
                </div>
                <div
                  className="ls-states"
                  role="radiogroup"
                  aria-label={t('Состояние', 'State') + ': ' + item.title}
                >
                  {SUBJECT_STATES.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      role="radio"
                      aria-checked={item.state === s.value}
                      className={`ls-state ${s.value}`}
                      onClick={() => item.state !== s.value && patch(item, { state: s.value })}
                    >
                      {t(s.ru, s.en)}
                    </button>
                  ))}
                </div>
                <span className="ls-when" title={new Date(item.updated_at).toLocaleString()}>
                  {ago(item.updated_at, language)}
                </span>
                <button
                  type="button"
                  className="ls-remove"
                  aria-label={t('Удалить', 'Delete') + ' ' + item.title}
                  onClick={() => remove(item)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <form className="ls-add" onSubmit={add}>
            <input
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t(
                'Предмет или цель, например «Calculus 2»',
                'Subject or goal, e.g. "Calculus 2"',
              )}
              aria-label={t('Новый предмет', 'New subject')}
            />
            <button type="submit" className="ls-add-btn" disabled={!title.trim() || adding}>
              {t('Добавить', 'Add')}
            </button>
          </form>
        </>
      )}
    </section>
  )
}
