'use client'
// /app/learning/exams/[id]: today's review, the cards, and making new ones.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useApp } from '@/components/AppContext'
import { Button, Dialog, ErrorState, LoadingState, Menu } from '@/components/ui'
import Icon from '@/components/Icon'
import { displayDate } from '@/lib/dates'
import { isKnown } from '@/lib/review'
import { learningApi, errorText, ProgressBar } from '../shared'
import { useLearningTree } from '../LearningLayout'
import ExamForm from './ExamForm'
import GenerateCards from './GenerateCards'
import ReviewSession from './ReviewSession'
import { cardsText, daysLeftText } from './text'
import './exams.css'

function CardForm({ card, onSave, onClose }) {
  const { t } = useApp()
  const [question, setQuestion] = useState(card?.question || ''),
    [answer, setAnswer] = useState(card?.answer || ''),
    [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const ok = await onSave({ question, answer })
    setBusy(false)
    // several cards in a row: the form clears and stays
    if (ok && !card) {
      setQuestion('')
      setAnswer('')
      event.target.querySelector?.('textarea')?.focus()
    }
  }
  return (
    <form className="card-form" onSubmit={submit}>
      <textarea
        className="input"
        rows={2}
        required
        maxLength={500}
        autoFocus={Boolean(card)}
        value={question}
        aria-label={t('Вопрос', 'Question')}
        placeholder={t('Вопрос', 'Question')}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <textarea
        className="input"
        rows={2}
        required
        maxLength={2000}
        value={answer}
        aria-label={t('Ответ', 'Answer')}
        placeholder={t('Ответ', 'Answer')}
        onChange={(event) => setAnswer(event.target.value)}
      />
      <div className="row">
        <Button type="submit" disabled={busy || !question.trim() || !answer.trim()}>
          {card ? t('Сохранить', 'Save') : t('Добавить карточку', 'Add card')}
        </Button>
        {onClose && (
          <Button variant="ghost" onClick={onClose}>
            {t('Отмена', 'Cancel')}
          </Button>
        )}
      </div>
    </form>
  )
}

export default function ExamPage({ id }) {
  const { t, language, notify } = useApp(),
    tree = useLearningTree(),
    router = useRouter()
  const [exam, setExam] = useState(null),
    [error, setError] = useState(null),
    [mode, setMode] = useState(null), // 'review' | 'edit' | 'generate' | 'delete'
    [editing, setEditing] = useState(null)
  const load = useCallback(async () => {
    try {
      setExam(await learningApi.exam(id))
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])
  async function act(work, fallback) {
    try {
      await work()
      await load()
      return true
    } catch (err) {
      notify(errorText(err, t, fallback), 'error')
      return false
    }
  }

  if (error && !exam) return <ErrorState error={error} onRetry={load} t={t} />
  if (!exam) return <LoadingState />
  const map = tree?.tree?.maps?.find((item) => item.id === exam.map_id),
    over = exam.days_left !== null && exam.days_left < 0

  return (
    <div className="page lm-page exam-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <Link href="/app/learning">{t('Обучение', 'Learning')}</Link>
            {map && (
              <>
                {' / '}
                <Link href={'/app/learning/' + map.id}>{map.title}</Link>
              </>
            )}
          </p>
          <h1>{exam.title}</h1>
          <p className="page-subtitle">
            {exam.exam_date
              ? `${displayDate(exam.exam_date, language, { month: 'long', weekday: 'long' })}, ${daysLeftText(exam.days_left, t)}`
              : t('Дата не указана', 'No date set')}
          </p>
        </div>
        <Menu
          label={`${t('Действия', 'Actions')}: ${exam.title}`}
          items={[
            { label: t('Изменить', 'Edit'), icon: 'edit', onClick: () => setMode('edit') },
            {
              label: t('Удалить', 'Delete'),
              icon: 'trash',
              danger: true,
              onClick: () => setMode('delete'),
            },
          ]}
        />
      </header>

      {mode === 'review' ? (
        <ReviewSession
          exam={exam}
          onDone={() => {
            setMode(null)
            load()
          }}
        />
      ) : (
        <>
          <section className="panel exam-today">
            <div>
              <h2>
                {!exam.cards
                  ? t('Карточек пока нет', 'No cards yet')
                  : over
                    ? t('Экзамен прошёл', 'The exam is over')
                    : exam.due
                      ? t(
                          `Сегодня ${cardsText(exam.due, t)}`,
                          `${cardsText(exam.due, t)} for today`,
                        )
                      : t('На сегодня всё повторено', 'Nothing left for today')}
              </h2>
              {exam.cards > 0 && (
                <>
                  <p className="muted">
                    {t('Выучено', 'Learned')} {exam.known} {t('из', 'of')} {exam.cards}
                  </p>
                  <ProgressBar
                    value={(100 * exam.known) / exam.cards}
                    label={t('Выучено карточек', 'Cards learned')}
                    small
                  />
                </>
              )}
            </div>
            {exam.due > 0 && (
              <Button variant="primary" onClick={() => setMode('review')}>
                <Icon name="play" size={16} />
                {t('Начать повторение', 'Start the review')}
              </Button>
            )}
          </section>

          <section className="exam-cards" aria-label={t('Карточки', 'Cards')}>
            <div className="lm-docs-head">
              <h2>{t('Карточки', 'Cards')}</h2>
              <Button onClick={() => setMode('generate')}>
                <Icon name="cards" size={16} />
                {t('Из документа', 'From a document')}
              </Button>
            </div>
            <CardForm
              onSave={(card) =>
                act(
                  async () => {
                    const { added } = await learningApi.addCards(exam.id, { cards: [card] })
                    if (!added)
                      notify(t('Такой вопрос уже есть', 'This question is already there'), 'error')
                  },
                  t('Не удалось добавить карточку', 'Could not add the card'),
                )
              }
            />
            {exam.list.length > 0 && (
              <ul className="panel card-list">
                {[...exam.list].reverse().map((card) => (
                  <li key={card.id}>
                    {editing === card.id ? (
                      <CardForm
                        card={card}
                        onClose={() => setEditing(null)}
                        onSave={async (body) => {
                          const ok = await act(
                            () => learningApi.updateCard(card.id, body),
                            t('Не удалось сохранить карточку', 'Could not save the card'),
                          )
                          if (ok) setEditing(null)
                          return ok
                        }}
                      />
                    ) : (
                      <>
                        <div className="card-text">
                          <strong>{card.question}</strong>
                          <span className="muted">{card.answer}</span>
                        </div>
                        <span className="card-state">
                          {isKnown(card)
                            ? t('выучена', 'learned')
                            : card.due_on
                              ? t('учу', 'learning')
                              : t('новая', 'new')}
                        </span>
                        <Menu
                          label={`${t('Действия', 'Actions')}: ${card.question}`}
                          items={[
                            {
                              label: t('Изменить', 'Edit'),
                              icon: 'edit',
                              onClick: () => setEditing(card.id),
                            },
                            {
                              label: t('Удалить', 'Delete'),
                              icon: 'trash',
                              danger: true,
                              onClick: () =>
                                act(
                                  () => learningApi.deleteCard(card.id),
                                  t('Не удалось удалить карточку', 'Could not delete the card'),
                                ),
                            },
                          ]}
                        />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {mode === 'edit' && (
        <ExamForm
          exam={exam}
          maps={(tree?.tree?.maps || []).filter((item) => !item.archived_at)}
          onClose={() => setMode(null)}
          onSaved={load}
        />
      )}
      {mode === 'generate' && (
        <GenerateCards
          exam={exam}
          docs={tree?.tree?.docs || []}
          onClose={() => setMode(null)}
          onAdded={load}
        />
      )}
      <Dialog
        open={mode === 'delete'}
        title={t('Удалить экзамен?', 'Delete the exam?')}
        onClose={() => setMode(null)}
      >
        <p>
          {t(
            'Вместе с ним удалятся все карточки и история повторений',
            'All of its cards and review history go with it',
          )}
        </p>
        <div className="row exam-form-actions">
          <Button onClick={() => setMode(null)}>{t('Отмена', 'Cancel')}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await learningApi.deleteExam(exam.id)
                router.push('/app/learning')
              } catch (err) {
                notify(
                  errorText(err, t, t('Не удалось удалить экзамен', 'Could not delete the exam')),
                  'error',
                )
              }
            }}
          >
            {t('Удалить', 'Delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
