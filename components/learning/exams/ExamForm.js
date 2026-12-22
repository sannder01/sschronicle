'use client'
import { useState } from 'react'
import { useApp } from '@/components/AppContext'
import { Button, Dialog, Input, Select } from '@/components/ui'
import { learningApi, errorText } from '../shared'

/** Creates an exam, or edits the one passed in. */
export default function ExamForm({ exam, maps = [], onClose, onSaved }) {
  const { t } = useApp()
  const [draft, setDraft] = useState({
      title: exam?.title || '',
      exam_date: exam?.exam_date || '',
      map_id: exam?.map_id || '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null)
  const change = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }))
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const body = {
      title: draft.title,
      exam_date: draft.exam_date || null,
      map_id: draft.map_id ? Number(draft.map_id) : null,
    }
    try {
      onSaved(
        exam ? await learningApi.updateExam(exam.id, body) : await learningApi.createExam(body),
      )
      onClose()
    } catch (err) {
      setError(errorText(err, t, t('Не удалось сохранить экзамен', 'Could not save the exam')))
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      title={exam ? t('Изменить экзамен', 'Edit exam') : t('Новый экзамен', 'New exam')}
      onClose={busy ? undefined : onClose}
    >
      <form className="stack" onSubmit={submit}>
        <label className="field">
          {t('Предмет', 'Subject')}
          <Input
            autoFocus
            required
            maxLength={160}
            value={draft.title}
            placeholder={t('Например, Calculus 2', 'For example, Calculus 2')}
            onChange={(event) => change('title', event.target.value)}
          />
        </label>
        <label className="field">
          {t('Дата экзамена', 'Exam date')}
          <Input
            type="date"
            value={draft.exam_date}
            onChange={(event) => change('exam_date', event.target.value)}
          />
        </label>
        {maps.length > 0 && (
          <label className="field">
            {t('Карта обучения', 'Learning map')}
            <Select
              value={draft.map_id}
              onChange={(value) => change('map_id', value)}
              options={[
                { value: '', label: t('Не связывать', 'None') },
                ...maps.map((map) => ({ value: map.id, label: map.title })),
              ]}
            />
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="row exam-form-actions">
          <Button disabled={busy} onClick={onClose}>
            {t('Отмена', 'Cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={busy || !draft.title.trim()}>
            {busy ? t('Сохранение…', 'Saving…') : t('Сохранить', 'Save')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
