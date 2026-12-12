'use client'
// Profile → notifications on this device (web push): morning digest and deadline reminders.
// On iPhone, web push only works from the app added to the Home Screen (iOS 16.4+).
import { useCallback, useEffect, useState } from 'react'
import { Button, Input } from './ui'
import { api } from '@/lib/client'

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

export default function NotificationsPanel({ t }) {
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
          {here ? (
            <>
              <Button disabled={busy} onClick={() => send('digest')}>
                {t('Прислать сводку сейчас', 'Send the summary now')}
              </Button>
              <Button disabled={busy} onClick={disable}>
                {t('Выключить здесь', 'Turn off here')}
              </Button>
            </>
          ) : (
            <Button variant="primary" disabled={busy} onClick={enable}>
              {t('Включить уведомления', 'Turn on notifications')}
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
          <label className="setting-row">
            <span>{t('За сутки до срока задачи', 'A day before a deadline')}</span>
            <input
              type="checkbox"
              checked={prefs.deadline_1d}
              onChange={(e) => pref({ deadline_1d: e.target.checked })}
            />
          </label>
          <label className="setting-row">
            <span>{t('За час до срока задачи', 'An hour before a deadline')}</span>
            <input
              type="checkbox"
              checked={prefs.deadline_1h}
              onChange={(e) => pref({ deadline_1h: e.target.checked })}
            />
          </label>
          <p className="muted push-devices">
            {t('Устройства', 'Devices')}: {state.devices.map((d) => d.device || '—').join(', ')}
          </p>
        </>
      )}
    </section>
  )
}
