'use client'
import { useMemo, useState } from 'react'
import { useApp } from '@/components/AppContext'
import { Button, Dialog, Select } from '@/components/ui'
import { learningApi, errorText } from '../shared'
import { cardsText } from './text'

/** Cards from a document: the AI suggests, the user ticks what to keep. */
export default function GenerateCards({ exam, docs, onClose, onAdded }) {
  const { t, notify } = useApp()
  // the documents of the exam's own map come first
  const ordered = useMemo(
    () =>
      [...docs].sort((a, b) => Number(b.map_id === exam.map_id) - Number(a.map_id === exam.map_id)),
    [docs, exam.map_id],
  )
  const [docId, setDocId] = useState(ordered[0]?.id ?? ''),
    [result, setResult] = useState(null),
    [off, setOff] = useState(() => new Set()),
    [busy, setBusy] = useState(null),
    [error, setError] = useState(null)
  const failed = (err, fallback) =>
    setError(
      err?.code === 'DOC_EMPTY'
        ? t('В этом документе слишком мало текста', 'This document has too little text')
        : errorText(err, t, fallback),
    )
  async function generate(part) {
    setBusy('generate')
    setError(null)
    try {
      setResult(await learningApi.generateCards(exam.id, { doc_id: Number(docId), part }))
      setOff(new Set())
    } catch (err) {
      failed(err, t('Не удалось составить карточки', 'Could not make the cards'))
    } finally {
      setBusy(null)
    }
  }
  const kept = (result?.cards || []).filter((_, index) => !off.has(index)),
    more = result && result.part + 1 < result.parts
  async function save() {
    setBusy('save')
    setError(null)
    try {
      const { added } = await learningApi.addCards(exam.id, {
        doc_id: Number(docId),
        cards: kept,
      })
      notify(t(`Добавлено: ${cardsText(added, t)}`, `Added ${cardsText(added, t)}`))
      onAdded()
      if (more) await generate(result.part + 1)
      else onClose()
    } catch (err) {
      failed(err, t('Не удалось сохранить карточки', 'Could not save the cards'))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Dialog
      open
      title={t('Карточки из документа', 'Cards from a document')}
      onClose={busy ? undefined : onClose}
      className="generate-dialog"
    >
      <div className="stack">
        {!ordered.length ? (
          <p className="muted">
            {t(
              'Документов пока нет. Добавьте конспект в «Обучении» или импортируйте его из Word',
              'There are no documents yet. Add notes in Learning or import them from Word',
            )}
          </p>
        ) : (
          <>
            <label className="field">
              {t('Документ', 'Document')}
              <Select
                value={docId}
                disabled={Boolean(busy)}
                onChange={(value) => {
                  setDocId(value)
                  setResult(null)
                  setError(null)
                }}
                options={ordered.map((doc) => ({
                  value: doc.id,
                  label: doc.title || t('Без названия', 'Untitled'),
                }))}
              />
            </label>
            {!result && (
              <p className="muted">
                {t(
                  'AI прочитает текст и предложит вопросы с ответами, а вы выберете нужные. Длинный документ идёт по частям',
                  'AI reads the text and suggests questions with answers, and you pick the ones to keep. A long document goes in parts',
                )}
              </p>
            )}
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {result && (
          <>
            {result.parts > 1 && (
              <p className="muted">
                {t('Часть', 'Part')} {result.part + 1} {t('из', 'of')} {result.parts}
              </p>
            )}
            <ul className="generate-list">
              {result.cards.map((card, index) => (
                <li key={index}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!off.has(index)}
                      disabled={Boolean(busy)}
                      onChange={() =>
                        setOff((prev) => {
                          const next = new Set(prev)
                          if (!next.delete(index)) next.add(index)
                          return next
                        })
                      }
                    />
                    <span>
                      <strong>{card.question}</strong>
                      <span className="muted">{card.answer}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {ordered.length > 0 && (
          <div className="row exam-form-actions">
            {result ? (
              <>
                {more && (
                  <Button disabled={Boolean(busy)} onClick={() => generate(result.part + 1)}>
                    {t('Пропустить часть', 'Skip this part')}
                  </Button>
                )}
                <Button variant="primary" disabled={Boolean(busy) || !kept.length} onClick={save}>
                  {busy === 'save'
                    ? t('Сохранение…', 'Saving…')
                    : busy
                      ? t('Читаю текст…', 'Reading the text…')
                      : t(`Добавить ${kept.length}`, `Add ${kept.length}`)}
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                disabled={Boolean(busy) || !docId}
                onClick={() => generate(0)}
              >
                {busy
                  ? t('Читаю текст…', 'Reading the text…')
                  : t('Составить карточки', 'Make the cards')}
              </Button>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
