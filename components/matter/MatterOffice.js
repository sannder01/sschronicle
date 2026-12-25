'use client'
// "Office" in cubes: the same statuses as in the pixel office, another picture and list.
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../AppContext'
import { AppLogo } from '../brain/apps'
import Icon from '../Icon'
import OfficeDevices from '../office/OfficeDevices'
import { useOffice } from '../office/useOffice'
import { doing, lasting, withNames } from '../office/words'
import { ErrorState, LoadingState } from '../ui'
import { OWN } from './looks'
import { byNeed, officeRoom } from './numbers'
import { highlight, Stage, useMatterData } from './store'
import '../office/office.css'

// who sits where is remembered while the app is open: people don't swap desks between visits
const seen = new Map()

export default function MatterOffice() {
  const { t, language } = useApp(),
    { data, error, load } = useOffice(),
    wanted = useSearchParams().get('ai'),
    [focus, setFocus] = useState(null),
    asked = useRef(null)
  const agents = useMemo(() => byNeed(withNames(data?.agents ?? [], t)), [data, t]),
    room = useMemo(() => data && officeRoom(data.agents, seen), [data]),
    number = (agent) => seen.get(agent.id)?.number || 0,
    looking = agents.find((agent) => agent.id === focus)
  useMatterData('office', room && { ...room, focus: looking ? number(looking) : null })
  useEffect(() => () => highlight(0), [])

  // came from "Brain": straight to the desk of that AI
  useEffect(() => {
    if (!data || !wanted || asked.current === wanted) return
    asked.current = wanted
    setFocus(agents.find((agent) => agent.ai === wanted)?.id ?? null)
  }, [data, wanted, agents])
  useEffect(() => {
    if (!focus) return
    const back = (event) => event.key === 'Escape' && !event.defaultPrevented && setFocus(null)
    addEventListener('keydown', back)
    return () => removeEventListener('keydown', back)
  }, [focus])

  const waiting = agents.filter((agent) => agent.state === 'waiting'),
    working = agents.filter((agent) => agent.state === 'working')
  const names = (list) => list.map((agent) => agent.name).join(', ')
  const headline = !data
    ? ' '
    : waiting.length
      ? t(`Ждёт вас: ${names(waiting)}`, `Waiting for you: ${names(waiting)}`)
      : working.length
        ? t(`За работой: ${names(working)}`, `At work: ${names(working)}`)
        : agents.length
          ? t('Все отдыхают', 'Everyone is resting')
          : t('Сейчас никого нет', 'Nobody is in')

  return (
    <div className="office matter-office">
      <Stage className="office-room" edge={looking ? 'soft' : undefined} />
      <header className="page-header">
        <div>
          <h1>{t('Офис', 'Office')}</h1>
          <p className={`office-now ${waiting.length ? 'is-calling' : ''}`} role="status">
            {headline}
          </p>
        </div>
        {looking && (
          <button type="button" className="m-button" onClick={() => setFocus(null)}>
            <Icon name="back" size={18} />
            {t('Вся комната', 'The whole room')}
          </button>
        )}
      </header>
      {error && !data ? (
        <ErrorState error={error} onRetry={load} t={t} />
      ) : !data ? (
        <LoadingState variant="cards" />
      ) : (
        <div className="office-below">
          <section className="office-team" aria-labelledby="office-team-title">
            <header>
              <h2 id="office-team-title">{t('Кто в офисе', 'Who is in')}</h2>
              {error && <small role="status">{t('нет связи', 'offline')}</small>}
            </header>
            {agents.length ? (
              <ul>
                {agents.map((agent) => {
                  const colour = (number(agent) - 1) % 8
                  return (
                    <li key={agent.id} data-state={agent.state}>
                      <button
                        type="button"
                        aria-pressed={focus === agent.id}
                        onClick={() => setFocus(focus === agent.id ? null : agent.id)}
                        onPointerEnter={() => highlight(number(agent))}
                        onPointerLeave={() => highlight(0)}
                        onFocus={() => highlight(number(agent))}
                        onBlur={() => highlight(0)}
                      >
                        <span
                          className="office-who"
                          style={{ '--own-l': OWN.l[colour], '--own-d': OWN.d[colour] }}
                        >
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
                  )
                })}
              </ul>
            ) : (
              <p className="muted">
                {data.devices.length
                  ? t('Пока все столы свободны.', 'Every desk is free for now.')
                  : t(
                      'Подключите устройство, и агенты появятся за столами.',
                      'Connect a device and agents will take their desks.',
                    )}
              </p>
            )}
          </section>
          <OfficeDevices devices={data.devices} reload={load} />
        </div>
      )}
    </div>
  )
}
