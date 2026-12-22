'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/components/AppContext'
import { Button } from '@/components/ui'
import { schedule } from '@/lib/review'
import { daysBetween } from '@/lib/dates'
import { learningApi, errorText } from '../shared'
import { cardsText, daysText } from './text'

const GRADES = [
  ['again', 'Не помню', 'Again'],
  ['hard', 'С трудом', 'Hard'],
  ['good', 'Помню', 'Good'],
  ['easy', 'Легко', 'Easy'],
]

/**
 * One pass through today's cards: the question, then the answer, then how well it was
 * remembered. A forgotten card comes back at the end of the same pass.
 */
export default function ReviewSession({ exam, onDone }) {
  const { t, notify } = useApp()
  const [queue, setQueue] = useState(() =>
      exam.queue.map((id) => exam.list.find((card) => card.id === id)).filter(Boolean),
    ),
    [shown, setShown] = useState(false),
    [answered, setAnswered] = useState(0),
    [busy, setBusy] = useState(false)
  const main = useRef(null)
  const card = queue[0]

  const grade = useCallback(
    async (value) => {
      if (!card || busy) return
      setBusy(true)
      try {
        const next = await learningApi.reviewCard(card.id, value)
        setQueue(([, ...rest]) => (value === 'again' ? [...rest, next] : rest))
        if (value !== 'again') setAnswered((count) => count + 1)
        setShown(false)
      } catch (err) {
        notify(
          errorText(err, t, t('Не удалось сохранить ответ', 'Could not save the answer')),
          'error',
        )
      } finally {
        setBusy(false)
      }
    },
    [card, busy, notify, t],
  )
  // Space shows the answer, 1-4 grade it
  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target.closest?.('input, textarea, select, [contenteditable], [role="dialog"]'))
        return
      if (!shown && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        setShown(true)
      } else if (shown && GRADES[Number(event.key) - 1]) {
        event.preventDefault()
        grade(GRADES[Number(event.key) - 1][0])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, grade])
  useEffect(() => {
    main.current?.focus({ preventScroll: true })
  }, [card?.id])

  if (!card)
    return (
      <section className="panel exam-review is-finished">
        <h2>{t('На сегодня всё', 'Done for today')}</h2>
        <p className="muted">
          {t('Повторено', 'Reviewed')}: {cardsText(answered, t)}
        </p>
        <Button variant="primary" onClick={onDone}>
          {t('К экзамену', 'Back to the exam')}
        </Button>
      </section>
    )
  const total = answered + queue.length
  const comesBack = (value) => {
    if (value === 'again') return t('ещё раз сейчас', 'again now')
    const { due_on } = schedule(card, value, exam.today, exam.exam_date)
    return t(
      `через ${daysText(daysBetween(exam.today, due_on), t)}`,
      `in ${daysText(daysBetween(exam.today, due_on), t)}`,
    )
  }
  return (
    <section
      className="panel exam-review"
      ref={main}
      tabIndex={-1}
      aria-label={t('Повторение', 'Review')}
    >
      <div className="review-top">
        <span className="muted">
          {answered} / {total}
        </span>
        <button type="button" className="exam-link" onClick={onDone}>
          {t('Закончить', 'Stop')}
        </button>
      </div>
      <div className="review-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${total ? answered / total : 0})` }} />
      </div>
      <div className="review-card" key={card.id + '-' + card.lapses + '-' + queue.length}>
        <p className="review-question">{card.question}</p>
        {shown && <p className="review-answer">{card.answer}</p>}
      </div>
      {shown ? (
        <div className="review-grades">
          {GRADES.map(([value, ru, en], index) => (
            <button
              key={value}
              type="button"
              className="review-grade"
              disabled={busy}
              onClick={() => grade(value)}
            >
              <b>{t(ru, en)}</b>
              <small>{comesBack(value)}</small>
              <kbd aria-hidden="true">{index + 1}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <Button variant="primary" className="review-show" onClick={() => setShown(true)}>
          {t('Показать ответ', 'Show the answer')}
        </Button>
      )}
    </section>
  )
}
