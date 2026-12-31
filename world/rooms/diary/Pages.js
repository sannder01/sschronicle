'use client'
// Every written page, the newest first: found by a word, by a mood, by a date.
import { useMemo, useState } from 'react'
import { displayDate } from '@/lib/dates'
import { MOODS } from '@/lib/diary/format.mjs'
import { useData } from '../../data/store'
import { count, fold } from '../../data/words'
import { useRouter } from '../../ui/router'
import { Button, Field, Line, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/context'
import { LIST } from './usePage'

export const weekdayOf = (day, lang) => displayDate(day, lang, { weekday: 'long', day: undefined, month: undefined })
export const MOOD_NAMES = { happy: ['Радостно', 'Happy'], calm: ['Спокойно', 'Calm'], inspired: ['Вдохновение', 'Inspired'], tired: ['Усталость', 'Tired'] }

export function Pages({ day, onClose }) {
  const { t, lang, today } = useWorld()
  const router = useRouter()
  const { data, error, load } = useData(LIST)
  const [text, setText] = useState('')
  const [mood, setMood] = useState(null)
  const found = useMemo(() => {
    const words = fold(text).split(/\s+/).filter(Boolean)
    return (data ?? []).filter((p) => {
      if (mood && p.mood !== mood) return false
      const all = fold(`${p.preview} ${p.mood_note ?? ''} ${p.mood ? MOOD_NAMES[p.mood].join(' ') : ''} ${displayDate(p.entry_date, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`)
      return words.every((w) => all.includes(w))
    })
  }, [data, text, mood, lang])
  const months = useMemo(() => {
    const out = []
    for (const p of found) {
      const key = p.entry_date.slice(0, 7)
      if (out.at(-1)?.key !== key) out.push({ key, pages: [] })
      out.at(-1).pages.push(p)
    }
    return out
  }, [found])
  return (
    <Sheet title={t('Мои страницы', 'My pages')} onClose={onClose} size="l" className="pages" closeLabel={t('Закрыть', 'Close')}>
      {(close) => {
        const go = (to) => {
          router.go(`/app/diary?day=${to}`)
          close()
        }
        return (
          <>
            <div className="pages-find">
              <Field label={t('Найти страницу', 'Find a page')}>
                <Line type="search" data-first value={text} onChange={(e) => setText(e.target.value)} placeholder={t('слово, дата, настроение', 'a word, a date, a mood')} />
              </Field>
              <Field label={t('Открыть дату', 'Open a date')}>
                <Line type="date" min="0001-01-01" max="9999-12-31" defaultValue={day} onChange={(e) => e.target.validity.valid && e.target.value && e.nativeEvent.inputType !== 'insertText' && go(e.target.value)} />
              </Field>
              <span className="pages-moods" role="group" aria-label={t('Настроение', 'Mood')}>
                {MOODS.map((m) => (
                  <button key={m} type="button" aria-pressed={mood === m} title={t(...MOOD_NAMES[m])} aria-label={t(...MOOD_NAMES[m])} onClick={() => setMood(mood === m ? null : m)}>
                    <Prop name={`mood-${m}`} />
                  </button>
                ))}
              </span>
            </div>
            {error && !data && (
              <p role="alert" className="pages-none">
                {t('Не удалось загрузить страницы. Проверьте подключение.', 'Could not load the pages. Check your connection.')} <Button icon="refresh" onClick={load}>{t('Повторить', 'Retry')}</Button>
              </p>
            )}
            {data?.length === 0 && <p className="pages-none">{t('Записей пока нет', 'No pages yet')}</p>}
            {!!data?.length && !found.length && <p className="pages-none">{t('Такой страницы нет', 'No such page')}</p>}
            {months.map(({ key, pages }) => (
              <section key={key}>
                <h3>
                  <span>{displayDate(`${key}-01`, lang, { month: 'long', year: 'numeric', day: undefined }).replace(' г.', '')}</span>
                  <small>{count(pages.length, t, ['страница', 'страницы', 'страниц'], ['page', 'pages'])}</small>
                </h3>
                <ul>
                  {pages.map((p) => (
                    <li key={p.entry_date}>
                      <button type="button" onClick={() => go(p.entry_date)} aria-current={p.entry_date === day ? 'date' : undefined}>
                        <b>{Number(p.entry_date.slice(8))}</b>
                        <span>
                          <small>
                            {p.entry_date === today ? t('Сегодня', 'Today') : weekdayOf(p.entry_date, lang)}
                            {(p.mood_note || p.mood) && `, ${p.mood_note || t(...MOOD_NAMES[p.mood]).toLowerCase()}`}
                          </small>
                          <em>{p.preview || t('Пустая страница', 'An empty page')}</em>
                        </span>
                        {p.mood && <Prop name={`mood-${p.mood}`} />}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )
      }}
    </Sheet>
  )
}
