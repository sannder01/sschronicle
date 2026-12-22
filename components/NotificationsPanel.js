'use client'
// Profile → notifications on this device (web push): morning digest and deadline reminders.
// On iPhone, web push only works from the app added to the Home Screen (iOS 16.4+).
import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { Button, Input, Select } from './ui'
import { useApp } from './AppContext'
import { api } from '@/lib/client'
// the bell brings the motion library with it: the plain style shows an ordinary button instead
const BellToggle = dynamic(() => import('./vendor/react-bits/BellToggle'))

function keyBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
function deviceName() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Mac OS X/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Browser'
}

const UNITS = { min: 1, h: 60, d: 1440 }
const MAX_REMINDERS = 10

/** "At the deadline" / "1 d 2 h before": how a reminder reads in the list. */
export function reminderLabel(minutes, t) {
  if (!minutes) return t('В момент срока', 'At the deadline')
  const d = Math.floor(minutes / 1440),
    h = Math.floor((minutes % 1440) / 60),
    m = minutes % 60
  const parts = []
  if (d) parts.push(d + t(' дн', ' d'))
  if (h) parts.push(h + t(' ч', ' h'))
  if (m) parts.push(m + t(' мин', ' min'))
  return t('За ' + parts.join(' '), parts.join(' ') + ' before')
}

const PRESETS = [0, 15, 60, 1440]

function Reminders({ t, value, onChange }) {
  const [adding, setAdding] = useState(false),
    [amount, setAmount] = useState('30'),
    [unit, setUnit] = useState('min')
  const list = [...value].sort((a, b) => b - a)
  const set = (next) => onChange([...new Set(next)].sort((a, b) => b - a))
  const add = (m) => {
    set([...list, m])
    setAdding(false)
  }
  const minutes = Math.round(Number(amount) * UNITS[unit])
  const valid = amount !== '' && Number.isFinite(minutes) && minutes > 0 && minutes <= 7 * 1440
  const full = list.length >= MAX_REMINDERS
  const presets = PRESETS.filter((m) => !list.includes(m))
  return (
    <div className="reminders">
      <div className="setting-row reminders-head">
        <span>{t('Напоминания о сроке задачи', 'Task deadline reminders')}</span>
      </div>
      {list.length ? (
        <ul className="reminder-list">
          {list.map((m) => (
            <li key={m} className="reminder-chip">
              <span>{reminderLabel(m, t)}</span>
              <button
                type="button"
                aria-label={t('Убрать: ', 'Remove: ') + reminderLabel(m, t)}
                onClick={() => set(list.filter((x) => x !== m))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('Напоминаний нет.', 'No reminders.')}</p>
      )}
      {!adding ? (
        !full && (
          <Button onClick={() => setAdding(true)}>
            {t('+ Добавить напоминание', '+ Add a reminder')}
          </Button>
        )
      ) : (
        <div className="reminder-form">
          {presets.length > 0 && (
            <div className="reminder-presets">
              {presets.map((m) => (
                <Button key={m} onClick={() => add(m)}>
                  {reminderLabel(m, t)}
                </Button>
              ))}
            </div>
          )}
          <div className="reminder-custom">
            <span>{t('Своё: за', 'Custom:')}</span>
            <Input
              type="number"
              inputMode="numeric"
              min="1"
              className="reminder-amount"
              aria-label={t('Сколько', 'Amount')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Select
              className="reminder-unit"
              aria-label={t('Единица', 'Unit')}
              value={unit}
              onChange={(u) => setUnit(String(u))}
              options={[
                { value: 'min', label: t('минут', 'minutes') },
                { value: 'h', label: t('часов', 'hours') },
                { value: 'd', label: t('дней', 'days') },
              ]}
            />
          </div>
          <div className="reminder-actions">
            <Button
              variant="primary"
              disabled={!valid || list.includes(minutes)}
              onClick={() => add(minutes)}
            >
              {t('Добавить', 'Add')}
            </Button>
            <Button onClick={() => setAdding(false)}>{t('Отмена', 'Cancel')}</Button>
          </div>
          {amount !== '' && !valid && (
            <p className="form-error">{t('От 1 минуты до 7 дней.', 'From 1 minute to 7 days.')}</p>
          )}
        </div>
      )}
    </div>
  )
}

export default function NotificationsPanel({ t }) {
  const { style } = useApp()
  const [state, setState] = useState(null),
    [support, setSupport] = useState(null), // 'ok' | 'ios-install' | 'none'
    [here, setHere] = useState(false), // this device is subscribed
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(null)

  const load = useCallback(async () => {
    try {
      setState(await api('/api/push'))
    } catch {
      setState({ configured: false, devices: [], prefs: {} })
    }
  }, [])

  useEffect(() => {
    load()
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
      setSupport('ok')
      navigator.serviceWorker
        .getRegistration('/')
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => setHere(Boolean(sub)))
        .catch(() => {})
    } else setSupport(ios && !standalone ? 'ios-install' : 'none')
  }, [load])

  const say = (text, error = false) => setMessage({ text, error })

  async function enable() {
    setBusy(true)
    setMessage(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        say(
          t(
            'Уведомления запрещены. Разрешите их в настройках телефона для Chronicle.',
            'Notifications are blocked. Allow them for Chronicle in the device settings.',
          ),
          true,
        )
        return
      }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub)
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(state.public_key),
        })
      setState(
        await api('/api/push', {
          method: 'POST',
          body: { subscription: sub.toJSON(), device: deviceName() },
        }),
      )
      setHere(true)
      say(
        t(
          'Готово! Уведомления включены на этом устройстве.',
          'Done! Notifications are on for this device.',
        ),
      )
    } catch {
      say(t('Не получилось включить уведомления.', 'Could not turn notifications on.'), true)
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setMessage(null)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        setState(await api('/api/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }))
        await sub.unsubscribe()
      }
      setHere(false)
    } catch {
      say(t('Не получилось выключить.', 'Could not turn them off.'), true)
    } finally {
      setBusy(false)
    }
  }

  async function send(kind) {
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/push/test', { method: 'POST', body: { kind } })
      say(t('Отправлено — посмотрите на телефон.', 'Sent — check your phone.'))
    } catch {
      say(
        t('Ни одно устройство не приняло уведомление.', 'No device accepted the notification.'),
        true,
      )
    } finally {
      setBusy(false)
    }
  }

  async function pref(body) {
    setState((s) => ({ ...s, prefs: { ...s.prefs, ...body } }))
    try {
      setState(await api('/api/push', { method: 'PATCH', body }))
    } catch {
      say(t('Не удалось сохранить настройку.', 'Could not save the setting.'), true)
      load()
    }
  }

  if (!state) return null
  const prefs = state.prefs || {}
  const any = state.devices?.length > 0

  return (
    <section className="panel glass settings-panel" aria-labelledby="push-title">
      <h2 id="push-title">{t('Уведомления на телефон', 'Phone notifications')}</h2>
      <span className={`status-badge ${here ? 'connected' : ''}`}>
        {here
          ? t('Включены на этом устройстве', 'On for this device')
          : t('Выключены на этом устройстве', 'Off for this device')}
      </span>
      <p>
        {t(
          'Утром — пары и планы на день, а ещё напоминания о сроках задач. Приходят как обычные уведомления, без Telegram.',
          'A morning summary of classes and plans, plus task deadline reminders. They arrive as normal notifications, no Telegram.',
        )}
      </p>

      {!state.configured ? (
        <p className="muted">
          {t(
            'На сервере ещё не заданы ключи уведомлений (VAPID).',
            'Notification keys (VAPID) are not set on the server yet.',
          )}
        </p>
      ) : support === 'ios-install' ? (
        <div className="push-steps">
          <strong>{t('На iPhone нужно один раз:', 'On iPhone, once:')}</strong>
          <ol>
            <li>{t('Откройте сайт в Safari', 'Open the site in Safari')}</li>
            <li>
              {t('Нажмите «Поделиться» ', 'Tap Share ')}
              <span aria-hidden="true">⎋</span>
              {t(' → «На экран Домой»', ' → Add to Home Screen')}
            </li>
            <li>
              {t(
                'Откройте Chronicle с экрана Домой и вернитесь сюда, в Профиль',
                'Open Chronicle from the Home Screen and come back to Profile',
              )}
            </li>
          </ol>
        </div>
      ) : support === 'none' ? (
        <p className="muted">
          {t(
            'Этот браузер не умеет показывать уведомления от сайтов.',
            'This browser cannot show notifications from websites.',
          )}
        </p>
      ) : (
        <div className="settings-actions">
          {style === 'plain' ? (
            <Button
              variant={here ? 'secondary' : 'primary'}
              disabled={busy}
              onClick={() => (here ? disable() : enable())}
            >
              {here
                ? t('Выключить уведомления здесь', 'Turn notifications off here')
                : t('Включить уведомления', 'Turn on notifications')}
            </Button>
          ) : (
            <BellToggle
              className="push-bell"
              pressed={here}
              disabled={busy}
              onChange={(on) => (on ? enable() : disable())}
              offLabel={t('Включить уведомления', 'Turn on notifications')}
              onLabel={t('Уведомления включены', 'Notifications are on')}
              label={
                here
                  ? t('Выключить уведомления здесь', 'Turn notifications off here')
                  : t('Включить уведомления', 'Turn on notifications')
              }
              color="var(--text)"
              background="color-mix(in srgb, var(--text) 7%, var(--surface))"
              onColor="var(--on-accent)"
              onBackground="var(--accent)"
            />
          )}
          {here && (
            <Button disabled={busy} onClick={() => send('digest')}>
              {t('Прислать сводку сейчас', 'Send the summary now')}
            </Button>
          )}
        </div>
      )}

      {message && (
        <p
          className={message.error ? 'form-error' : 'muted'}
          role={message.error ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}

      {any && (
        <>
          <label className="setting-row">
            <span>{t('Утренняя сводка', 'Morning summary')}</span>
            <input
              type="checkbox"
              checked={prefs.digest_enabled}
              onChange={(e) => pref({ digest_enabled: e.target.checked })}
            />
          </label>
          {prefs.digest_enabled && (
            <label className="setting-row">
              <span>{t('Во сколько', 'At')}</span>
              <Input
                type="time"
                className="push-time"
                value={prefs.digest_time || '07:30'}
                onChange={(e) => e.target.value && pref({ digest_time: e.target.value })}
              />
            </label>
          )}
          <Reminders
            t={t}
            value={prefs.reminders || []}
            onChange={(reminders) => pref({ reminders })}
          />
          <p className="muted push-devices">
            {t('Устройства', 'Devices')}: {state.devices.map((d) => d.device || '—').join(', ')}
          </p>
        </>
      )}
    </section>
  )
}
