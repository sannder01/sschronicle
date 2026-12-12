'use client'
// Calendar → "Import from LMS": subscribe to an LMS calendar link (Moodle: Calendar → Export
// calendar → Get calendar URL) or upload an .ics file. Events become tasks with a deadline.
import { useEffect, useRef, useState } from 'react'
import { useApp } from './AppContext'
import { Button, Dialog, Input } from './ui'
import Icon from './Icon'
import { api } from '@/lib/client'

function errorText(err, t) {
  switch (err?.code) {
    case 'BAD_URL':
      return t('Нужна ссылка, начинающаяся с https://', 'The link must start with https://')
    case 'NOT_ICAL':
      return t(
        'По ссылке не календарь. В LMS скопируйте именно «URL календаря» (iCal).',
        'That is not a calendar. Copy the calendar (iCal) URL from your LMS.',
      )
    case 'FEED_UNREACHABLE':
    case 'FEED_HTTP':
      return t(
        'LMS не ответила. Проверьте ссылку или загрузите файл .ics.',
        'The LMS did not answer. Check the link or upload an .ics file.',
      )
    case 'FEED_TOO_LARGE':
      return t('Календарь слишком большой.', 'The calendar is too large.')
    case 'LIMIT_REACHED':
      return t('Можно подключить до 5 календарей.', 'Up to 5 calendars.')
    default:
      return t('Не получилось импортировать.', 'Could not import.')
  }
}

function result(r, t) {
  if (r.deleted !== undefined)
    return t(
      `Удалено задач: ${r.deleted}.` +
        (r.kept_xp ? ` XP за выполненные (${r.kept_xp}) остался у вас.` : ''),
      `Tasks deleted: ${r.deleted}.` +
        (r.kept_xp ? ` XP for completed ones (${r.kept_xp}) is kept.` : ''),
    )
  return t(
    `Новых задач: ${r.created}, обновлено: ${r.updated}.`,
    `New tasks: ${r.created}, updated: ${r.updated}.`,
  )
}

export default function CalendarFeeds({ open, onClose, onImported }) {
  const { t, language } = useApp()
  const [feeds, setFeeds] = useState([]),
    [url, setUrl] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(null),
    [armed, setArmed] = useState(null), // 'all' or a feed id: the second click deletes
    file = useRef(null)

  useEffect(() => {
    if (open)
      api('/api/calendar-feeds')
        .then(setFeeds)
        .catch(() => setFeeds([]))
    else setMessage(null)
  }, [open])

  async function run(work) {
    setBusy(true)
    setMessage(null)
    try {
      const r = await work()
      if (r) setMessage({ text: result(r, t) })
      onImported?.()
    } catch (err) {
      setMessage({ text: errorText(err, t), error: true })
    } finally {
      setBusy(false)
    }
  }

  const add = (e) => {
    e.preventDefault()
    run(async () => {
      const r = await api('/api/calendar-feeds', { method: 'POST', body: { url: url.trim() } })
      setFeeds((list) => [...list, r.feed])
      setUrl('')
      return r
    })
  }
  const sync = (feed) =>
    run(async () => {
      const r = await api('/api/calendar-feeds/' + feed.id, { method: 'POST' })
      setFeeds((list) => list.map((f) => (f.id === feed.id ? r.feed : f)))
      return r
    })
  const remove = (feed) => {
    if (armed !== feed.id) return setArmed(feed.id)
    setArmed(null)
    run(async () => {
      const r = await api('/api/calendar-feeds/' + feed.id, { method: 'DELETE' })
      setFeeds((list) => list.filter((f) => f.id !== feed.id))
      return r
    })
  }
  const removeAll = () => {
    if (armed !== 'all') return setArmed('all')
    setArmed(null)
    run(() => api('/api/calendar-feeds/import', { method: 'DELETE' }))
  }
  const upload = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    run(async () => {
      if (f.size > 3 * 1024 * 1024) throw { code: 'FEED_TOO_LARGE' }
      return api('/api/calendar-feeds/import', { method: 'POST', body: { ics: await f.text() } })
    })
  }

  const when = (d) =>
    d
      ? new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ru-RU', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(d))
      : '—'

  return (
    <Dialog
      open={open}
      title={t('Импорт из LMS', 'Import from LMS')}
      onClose={() => !busy && onClose()}
    >
      <div className="stack feeds">
        <p className="muted feeds-help">
          {t(
            'Дедлайны из LMS станут задачами со сроком: появятся в календаре, в утренней сводке и в напоминаниях. Календарь по ссылке обновляется сам каждые 3 часа.',
            'LMS deadlines become tasks with a due date: in the calendar, the morning summary and reminders. A linked calendar refreshes itself every 3 hours.',
          )}
        </p>
        <details className="feeds-how">
          <summary>{t('Где взять ссылку в Moodle', 'Where to find the link in Moodle')}</summary>
          <ol>
            <li>{t('Откройте «Календарь» в LMS', 'Open Calendar in the LMS')}</li>
            <li>
              {t('Внизу «Экспорт календаря» (Export calendar)', 'At the bottom: Export calendar')}
            </li>
            <li>
              {t(
                'Выберите «Все события» и период «Недавние и будущие»',
                'Choose All events and Recent and next 60 days',
              )}
            </li>
            <li>
              {t(
                'Нажмите «Получить URL календаря» и скопируйте ссылку сюда',
                'Press Get calendar URL and paste the link here',
              )}
            </li>
          </ol>
        </details>

        <form className="feeds-add" onSubmit={add}>
          <Input
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://lms…/calendar/export_execute.php?…"
            aria-label={t('Ссылка на календарь', 'Calendar link')}
          />
          <Button type="submit" variant="primary" disabled={busy || !url.trim()}>
            {t('Подключить', 'Connect')}
          </Button>
        </form>

        <div className="feeds-or">
          <span>{t('или', 'or')}</span>
        </div>
        <Button disabled={busy} onClick={() => file.current?.click()}>
          <Icon name="download" size={16} />
          {t('Загрузить файл .ics', 'Upload an .ics file')}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".ics,text/calendar"
          hidden
          onChange={upload}
          aria-label={t('Файл календаря', 'Calendar file')}
        />

        {message && (
          <p
            className={message.error ? 'form-error' : 'feeds-ok'}
            role={message.error ? 'alert' : 'status'}
          >
            {message.text}
          </p>
        )}

        {feeds.length > 0 && (
          <ul
            className="feeds-list"
            aria-label={t('Подключённые календари', 'Connected calendars')}
          >
            {feeds.map((f) => (
              <li key={f.id}>
                <span className="feeds-name">
                  <strong>{f.host || f.name}</strong>
                  <small>
                    {f.last_error
                      ? t('Ошибка при обновлении', 'Last refresh failed')
                      : t('Обновлён', 'Refreshed') + ' ' + when(f.last_synced_at)}
                  </small>
                </span>
                <Button variant="ghost" disabled={busy} onClick={() => sync(f)}>
                  {t('Обновить', 'Refresh')}
                </Button>
                {armed === f.id ? (
                  <Button variant="danger" disabled={busy} onClick={() => remove(f)}>
                    {t('Удалить с задачами', 'Delete with tasks')}
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => remove(f)}
                    aria-label={t('Отключить', 'Disconnect') + ' ' + (f.host || f.name)}
                  >
                    <Icon name="close" size={16} />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {feeds.length > 0 && armed !== null && armed !== 'all' && (
          <p className="feeds-hint">
            {t(
              'Ссылка отключится, а задачи из неё удалятся. XP за уже выполненные останется.',
              'The link is removed together with its tasks. XP for completed ones is kept.',
            )}
          </p>
        )}
        <div className="feeds-danger">
          <Button
            variant={armed === 'all' ? 'danger' : 'ghost'}
            disabled={busy}
            onClick={removeAll}
          >
            <Icon name="trash" size={16} />
            {armed === 'all'
              ? t('Точно удалить все задачи из LMS?', 'Really delete all LMS tasks?')
              : t('Удалить все задачи из LMS', 'Delete all LMS tasks')}
          </Button>
          {armed === 'all' && (
            <Button variant="ghost" onClick={() => setArmed(null)}>
              {t('Отмена', 'Cancel')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}
