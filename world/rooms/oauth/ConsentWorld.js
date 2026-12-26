'use client'
// OAuth approval scroll in the new world: preserves every security invariant of parity 4.13 verbatim.
// Plain text app name, host & account always visible, diary/me closed & computer off by default,
// explicit click only (no Enter default, no timers), Decline equally prominent to Allow.
import { useState } from 'react'
import { DEFAULT_SECTIONS, PERSONAL, SECTION_NAMES, SECTIONS } from '@/lib/sections.mjs'
import { Paper, Tick } from '../../ui/things'
import '../../ui/world.css'
import '../../ui/things.css'
import './consent.css'

export default function ConsentWorld({ params, app, host, user }) {
  const [busy, setBusy] = useState(false)
  const [computer, setComputer] = useState(false)
  const [sections, setSections] = useState(DEFAULT_SECTIONS)
  const [error, setError] = useState('')

  const toggle = (name, on) => {
    setSections((old) => {
      const next = old.filter((one) => one !== name && (on || name !== 'brain' || one !== 'me'))
      if (on) next.push(name, ...(name === 'me' && !next.includes('brain') ? ['brain'] : []))
      return SECTIONS.filter((one) => next.includes(one))
    })
  }

  async function answer(allow) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ params, allow, computer, sections }),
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
    <main className="contract-bg">
      <Paper as="section" kind={1} className="contract-scroll" aria-labelledby="consent-title">
        <div className="contract-crest" aria-hidden="true">
          C
        </div>
        <h1 id="consent-title">
          <span>{app}</span> просит доступ к Chronicle
        </h1>
        <p className="contract-user">
          Аккаунт: <b>{user.name || user.email}</b>
          {user.name && user.email ? <small>{user.email}</small> : null}
        </p>

        <fieldset className="contract-sections">
          <legend>Что приложение сможет читать, менять и удалять</legend>
          <div className="contract-grid">
            {SECTIONS.map((name) => (
              <Tick key={name} checked={sections.includes(name)} onChange={(on) => toggle(name, on)}>
                {SECTION_NAMES[name][0]}
                {PERSONAL.includes(name) && <small>личное</small>}
              </Tick>
            ))}
          </div>
        </fieldset>

        <p className="contract-note">
          Дневник и личная папка закрыты, пока вы сами их не откроете. Создавать ключи, завершать
          сеансы и удалить аккаунт приложение не сможет.
        </p>

        <div className="contract-computer">
          <Tick checked={computer} onChange={setComputer}>
            Разрешить менять CLAUDE.md и «Мозг»
            <small>
              По этим файлам работают ИИ-агенты на ваших компьютерах. Включайте только для своего
              помощника.
            </small>
          </Tick>
        </div>

        <p className="contract-note">
          Название приложение придумало себе само, поэтому проверьте адрес: доступ получит{' '}
          <b>{host}</b>. Если вы не начинали подключение, нажмите «Отказать». Отключить доступ можно
          в любой момент: Кабинет → «ИИ-приложения».
        </p>

        {error && (
          <p className="contract-error" role="alert">
            {error}
          </p>
        )}

        <div className="contract-actions">
          <button type="button" className="contract-btn contract-deny" disabled={busy} onClick={() => answer(false)}>
            Отказать
          </button>
          <button type="button" className="contract-btn contract-allow" disabled={busy || !sections.length} onClick={() => answer(true)}>
            Разрешить
          </button>
        </div>
      </Paper>
    </main>
  )
}
