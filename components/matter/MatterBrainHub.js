'use client'
// "Brain" in cubes: every AI is a part of it, computers stand on the other side. An AI is a way
// into the office, to its desk.
import Link from 'next/link'
import { useApp } from '../AppContext'
import { APP_BY_KEY, AppLogo } from '../brain/apps'
import { ago } from '../brain/BrainHub'
import Icon from '../Icon'
import { highlight, Stage, useMatterData } from './store'

/** The office knows fewer AIs by name than the team does. */
export const officeLink = (app) =>
  `/app/office?ai=${['claude', 'codex', 'gemini'].includes(app) ? app : 'other'}`

export default function MatterBrainHub({ data }) {
  const { t, language } = useApp(),
    apps = (data?.apps || []).filter((item) => item.app !== 'human').slice(0, 5)
  // a computer appears once even when several AIs sync from it
  const devices = [
    ...new Map((data?.devices || []).map((device) => [device.name, device]).reverse()).values(),
  ].sort((a, b) => new Date(b.last_sync) - new Date(a.last_sync))
  useMatterData('brain', data && { agents: apps.map((item) => ({ on: item.enabled })) })
  return (
    <div className="matter-brain">
      <ul className="matter-brain-devices" aria-label={t('Устройства', 'Devices')}>
        {devices.map((device) => (
          <li key={device.name}>
            <Icon name="laptop" size={20} />
            <strong>{device.name}</strong>
            <small>{ago(device.last_sync, language)}</small>
          </li>
        ))}
        {data && !devices.length && (
          <li className="is-off">
            <Icon name="laptop" size={20} />
            <strong>{t('Нет устройств', 'No devices')}</strong>
            <small>{t('ждём первый вход', 'waiting for a sync')}</small>
          </li>
        )}
      </ul>
      <Stage className="brain-stage" />
      <ul className="matter-brain-apps" aria-label={t('ИИ', 'AIs')}>
        {apps.map((item, i) => (
          <li key={item.app} className={item.enabled ? '' : 'is-off'}>
            <Link
              href={officeLink(item.app)}
              onPointerEnter={() => highlight(i + 1)}
              onPointerLeave={() => highlight(0)}
              onFocus={() => highlight(i + 1)}
              onBlur={() => highlight(0)}
            >
              <AppLogo app={item.app} size={20} />
              <strong>{t(...APP_BY_KEY[item.app].name)}</strong>
              <small>
                {item.enabled ? t('работает', 'active') : t('на паузе', 'paused')}
                <span className="sr-only">{t(', открыть в офисе', ', open in the office')}</span>
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
