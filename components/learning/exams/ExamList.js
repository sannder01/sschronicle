'use client'
// Exams on the Learning home page: how long is left, how much is known, what to review today.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useApp } from '@/components/AppContext'
import { Button } from '@/components/ui'
import Icon from '@/components/Icon'
import { displayDate } from '@/lib/dates'
import { learningApi, errorText, ProgressBar } from '../shared'
import ExamForm from './ExamForm'
import { daysLeftText } from './text'
import './exams.css'

export default function ExamList({ maps }) {
  const { t, language } = useApp(),
    router = useRouter()
  const [exams, setExams] = useState(null),
    [error, setError] = useState(null),
    [creating, setCreating] = useState(false)
  const load = useCallback(async () => {
    try {
      setExams(await learningApi.exams())
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  return (
    <section className="exams" aria-label={t('Экзамены', 'Exams')}>
      <div className="lm-docs-head">
        <h2>{t('Экзамены', 'Exams')}</h2>
        <Button variant="ghost" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} />
          {t('Добавить экзамен', 'Add an exam')}
        </Button>
      </div>
      {error ? (
        <p className="muted" role="alert">
          {errorText(error, t, t('Не удалось загрузить экзамены', 'Could not load the exams'))}{' '}
          <button type="button" className="exam-link" onClick={load}>
            {t('Повторить', 'Retry')}
          </button>
        </p>
      ) : exams && !exams.length ? (
        <p className="muted exams-empty">
          {t(
            'Укажите предмет и дату, добавьте карточки вопрос-ответ, и Chronicle разложит повторение по дням',
            'Set the subject and date, add question and answer cards, and Chronicle spreads the review over the days',
          )}
        </p>
      ) : (
        <div className="exam-grid">
          {(exams || []).map((exam) => {
            const over = exam.days_left !== null && exam.days_left < 0
            return (
              <Link
                key={exam.id}
                href={'/app/learning/exams/' + exam.id}
                className={`panel exam-card ${over ? 'is-over' : ''}`}
              >
                <strong>{exam.title}</strong>
                <span className="muted">
                  {exam.exam_date
                    ? `${displayDate(exam.exam_date, language, { month: 'long' })} · ${daysLeftText(exam.days_left, t)}`
                    : t('Без даты', 'No date')}
                </span>
                <ProgressBar
                  value={exam.cards ? (100 * exam.known) / exam.cards : 0}
                  label={t('Выучено карточек', 'Cards learned') + ': ' + exam.title}
                  small
                />
                <span className="exam-card-foot">
                  <span className="muted">
                    {exam.cards
                      ? `${exam.known}/${exam.cards} ${t('выучено', 'learned')}`
                      : t('Карточек нет', 'No cards')}
                  </span>
                  {!over && exam.due > 0 && (
                    <b>
                      {t('Сегодня', 'Today')}: {exam.due}
                    </b>
                  )}
                </span>
              </Link>
            )
          })}
        </div>
      )}
      {creating && (
        <ExamForm
          maps={maps}
          onClose={() => setCreating(false)}
          onSaved={(exam) => router.push('/app/learning/exams/' + exam.id)}
        />
      )}
    </section>
  )
}
