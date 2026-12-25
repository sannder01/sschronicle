'use client'
// Connected devices: every computer (or the cloud) has its own key that can only send statuses.
import { useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { ago } from '../brain/BrainHub'
import { Button, Input } from '../ui'

const SCRIPT = '/office/office-sync.mjs'
const PLUGIN = '/office/chronicle-office.zip'

export default function OfficeDevices({ devices, reload }) {
  const { t, language, notify } = useApp(),
    [form, setForm] = useState(false),
    [name, setName] = useState(''),
    [made, setMade] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [asking, setAsking] = useState(null)

  async function add(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      setMade(await api('/api/office/devices', { method: 'POST', body: { name } }))
      setForm(false)
      setName('')
      await reload()
    } catch (cause) {
      setError(
        cause.code === 'LIMIT_REACHED'
          ? t('Уже десять устройств. Отключите ненужные.', 'Ten devices already. Disconnect some.')
          : t(
              'Не получилось создать ключ. Попробуйте ещё раз.',
              'Could not create a key. Try again.',
            ),
      )
    } finally {
      setBusy(false)
    }
  }
  async function remove(id) {
    setBusy(true)
    try {
      await api('/api/office/devices?id=' + encodeURIComponent(id), { method: 'DELETE' })
      if (made?.id === id) setMade(null)
      setAsking(null)
      await reload()
    } catch {
      notify(t('Не получилось отключить', 'Could not disconnect'), 'error')
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(made.key)
      notify(t('Ключ скопирован', 'Key copied'))
    } catch {
      notify(t('Выделите ключ и скопируйте вручную', 'Select the key and copy it'), 'error')
    }
  }

  return (
    <section className="panel glass office-devices" aria-labelledby="office-devices-title">
      <header>
        <h2 id="office-devices-title">{t('Устройства', 'Devices')}</h2>
        {!form && (
          <Button
            onClick={() => {
              setForm(true)
              setMade(null)
            }}
          >
            {t('Подключить', 'Connect')}
          </Button>
        )}
      </header>
      {form && (
        <form onSubmit={add} className="office-form">
          <label htmlFor="office-device-name">{t('Название устройства', 'Device name')}</label>
          <div>
            <Input
              id="office-device-name"
              value={name}
              maxLength={40}
              autoFocus
              required
              placeholder={t('Компьютер или Облако', 'Computer or Cloud')}
              onChange={(event) => setName(event.target.value)}
            />
            <Button variant="primary" type="submit" disabled={busy || !name.trim()}>
              {t('Создать ключ', 'Create a key')}
            </Button>
            <Button type="button" onClick={() => setForm(false)}>
              {t('Отмена', 'Cancel')}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {made && (
        <div className="office-key">
          <p>
            {t(
              'Ключ показывается один раз. Он умеет только присылать статусы и действует год.',
              'The key is shown once. It can only send statuses and works for a year.',
            )}
          </p>
          <div>
            <Input
              readOnly
              value={made.key}
              aria-label={t('Ключ', 'Key')}
              onFocus={(event) => event.target.select()}
            />
            <Button variant="primary" onClick={copy}>
              {t('Скопировать', 'Copy')}
            </Button>
            <Button onClick={() => setMade(null)}>{t('Готово', 'Done')}</Button>
          </div>
          <Steps t={t} />
        </div>
      )}
      {devices.length ? (
        <ul>
          {devices.map((device) => (
            <li key={device.id}>
              <Icon name="laptop" size={20} />
              <span>
                <strong>{device.name}</strong>
                <small>
                  {device.last_seen_at
                    ? t('Статус: ', 'Status: ') + ago(device.last_seen_at, language)
                    : t('Ещё не присылало статусы', 'No statuses yet')}
                </small>
              </span>
              {asking === device.id ? (
                <span className="office-ask">
                  <Button variant="danger" disabled={busy} onClick={() => remove(device.id)}>
                    {t('Точно отключить', 'Yes, disconnect')}
                  </Button>
                  <Button onClick={() => setAsking(null)}>{t('Отмена', 'Cancel')}</Button>
                </span>
              ) : (
                <Button onClick={() => setAsking(device.id)}>{t('Отключить', 'Disconnect')}</Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !form &&
        !made && (
          <p className="muted">
            {t(
              'Подключите компьютер или облако, и агенты появятся в офисе. На сайт приходят только состояние и тип действия: ни текстов, ни названий, ни путей.',
              'Connect a computer or the cloud and the agents will appear. Only the state and the kind of action are sent: no texts, names or paths.',
            )}
          </p>
        )
      )}
    </section>
  )
}

function Steps({ t }) {
  return (
    <div className="office-steps">
      <div>
        <strong>{t('Компьютер', 'Computer')}</strong>
        <ol>
          <li>
            {t('Скачайте ', 'Download ')}
            <a href={SCRIPT} download>
              office-sync.mjs
            </a>
          </li>
          <li>
            {t('Запустите рядом с офисом: ', 'Run it while the office is open: ')}
            <code>node office-sync.mjs</code>
          </li>
          <li>{t('Вставьте ключ, когда программа спросит', 'Paste the key when it asks')}</li>
        </ol>
      </div>
      <div>
        <strong>{t('Облако Claude', 'Claude cloud')}</strong>
        <ol>
          <li>
            {t(
              'В настройках облачной среды откройте Network secrets и нажмите Add secret. Адрес: ',
              'In the cloud environment settings open Network secrets and press Add secret. Website: ',
            )}
            <code>schronicle.vercel.app</code>
            {t(', тип Bearer, в Value вставьте ключ', ', type Bearer, paste the key into Value')}
          </li>
          <li>
            {t('Скачайте плагин ', 'Download the plugin ')}
            <a href={PLUGIN} download>
              chronicle-office.zip
            </a>
          </li>
          <li>
            {t('Загрузите его на странице ', 'Upload it on the ')}
            <a href="https://claude.ai/customize/plugins" target="_blank" rel="noreferrer">
              {t('плагинов Claude', 'Claude plugins page')}
            </a>
            {t(': Add, затем Upload plugin', ': Add, then Upload plugin')}
          </li>
        </ol>
      </div>
    </div>
  )
}
