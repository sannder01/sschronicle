'use client'
// "Office": which AI agents work right now, as a small pixel office and as a list.
import { useMemo, useState } from 'react'
import { useApp } from '../AppContext'
import { AppLogo } from '../brain/apps'
import { ErrorState, LoadingState } from '../ui'
import OfficeDevices from './OfficeDevices'
import OfficeView from './OfficeView'
import { useOffice } from './useOffice'
import { doing, lasting, withNames } from './words'
import './office.css'

export default function OfficePage() {
  const { t, language } = useApp(),
    { data, error, load } = useOffice(),
    [selected, setSelected] = useState(null)
  const agents = useMemo(() => withNames(data?.agents ?? [], t), [data, t])
  const count = (state) => agents.filter((agent) => agent.state === state).length

  return (
    <div className="office">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('ИИ-агенты', 'AI agents')}</p>
          <h1>{t('Офис', 'Office')}</h1>
          <p className="page-subtitle">
            {agents.length
              ? [
                  [t('работают', 'working'), count('working')],
                  [t('ждут', 'waiting'), count('waiting')],
                  [t('отдыхают', 'resting'), count('idle')],
                ]
                  .filter(([, n]) => n)
                  .map(([word, n]) => `${word}: ${n}`)
                  .join(' · ')
              : t('Кто из ИИ сейчас работает', 'Which AI is working now')}
          </p>
        </div>
      </header>
      {error && !data ? (
        <ErrorState error={error} onRetry={load} t={t} />
      ) : !data ? (
        <LoadingState variant="cards" />
      ) : (
        <>
          <OfficeView agents={agents} selected={selected} onSelect={setSelected} />
          <div className="office-below">
            <section className="panel glass office-people" aria-labelledby="office-people-title">
              <header>
                <h2 id="office-people-title">{t('Сейчас в офисе', 'In the office now')}</h2>
                {error && <small role="status">{t('нет связи', 'offline')}</small>}
              </header>
              {agents.length ? (
                <ul>
                  {agents.map((agent) => (
                    <li key={agent.id}>
                      <button
                        type="button"
                        aria-pressed={selected === agent.id}
                        onClick={() => setSelected(selected === agent.id ? null : agent.id)}
                      >
                        <span className="office-logo" data-state={agent.state}>
                          <AppLogo app={agent.ai} size={18} />
                        </span>
                        <span>
                          <strong>{agent.name}</strong>
                          <small>{agent.device}</small>
                        </span>
                        <span className="office-doing">
                          {doing(agent, t)}
                          <small>{lasting(agent.since, language)}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  {data.devices.length
                    ? t('Пока никого, только кошка.', 'Nobody yet, only the cat.')
                    : t(
                        'Пока только кошка. Подключите устройство, чтобы увидеть своих агентов.',
                        'Only the cat so far. Connect a device to see your agents.',
                      )}
                </p>
              )}
            </section>
            <OfficeDevices devices={data.devices} reload={load} />
          </div>
        </>
      )}
    </div>
  )
}
