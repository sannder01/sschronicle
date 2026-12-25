'use client'
import { useState } from 'react'

export default function Consent({ params, app, host, user }) {
  const [busy, setBusy] = useState(false),
    [computer, setComputer] = useState(false),
    [error, setError] = useState('')
  async function answer(allow) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ params, allow, computer }),
      })
      const body = await res.json()
      if (!res.ok || !body.redirect) throw new Error(body.error || 'failed')
      window.location.assign(body.redirect)
    } catch {
      setError('Не получилось. Обновите страницу и попробуйте ещё раз')
      setBusy(false)
    }
  }
  return (
    <section className="consent-card" aria-labelledby="consent-title">
      <div className="consent-logo" aria-hidden="true">
        C
      </div>
      <h1 id="consent-title">
        <span>{app}</span> просит доступ к Chronicle
      </h1>
      <p className="consent-user">
        Аккаунт: <b>{user.name || user.email}</b>
        {user.name && user.email ? <small>{user.email}</small> : null}
      </p>
      <ul className="consent-list">
        <li>Читать всё: задачи, заметки, дневник, учёбу, «Мозг» и выгрузку данных</li>
        <li>Создавать, изменять и удалять записи во всех разделах</li>
        <li>Не сможет создавать ключи, завершать сеансы и удалить аккаунт</li>
      </ul>
      <label className="consent-check">
        <input
          type="checkbox"
          checked={computer}
          onChange={(event) => setComputer(event.target.checked)}
        />
        <span>
          Разрешить менять CLAUDE.md и «Мозг»
          <small>
            По этим файлам работают ИИ-агенты на ваших компьютерах. Включайте только для своего
            помощника.
          </small>
        </span>
      </label>
      <p className="muted consent-note">
        Название приложение придумало себе само, поэтому проверьте адрес: доступ получит{' '}
        <b>{host}</b>. Если вы не начинали подключение, нажмите «Отказать». Отключить доступ можно в
        любой момент: Профиль → «ИИ-приложения».
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="consent-actions">
        <button type="button" className="button" disabled={busy} onClick={() => answer(false)}>
          Отказать
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => answer(true)}
        >
          Разрешить
        </button>
      </div>
    </section>
  )
}
