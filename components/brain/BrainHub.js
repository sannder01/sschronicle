'use client'
// The picture at the top: computers on the left, the shared memory in the middle, AIs on the
// right. It shows real state: a beam runs only where something is connected and active.
import { useRef } from 'react'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { useMotionOff } from '../motion'
import AnimatedBeam from '../vendor/magicui/AnimatedBeam'
import { APP_BY_KEY, AppLogo } from './apps'

const MAX = 3

export function ago(value, language) {
  const minutes = Math.round((Date.now() - new Date(value)) / 60000)
  const format = new Intl.RelativeTimeFormat(language === 'en' ? 'en' : 'ru', {
    numeric: 'auto',
    style: 'short',
  })
  if (minutes < 1) return language === 'en' ? 'just now' : 'только что'
  if (minutes < 60) return format.format(-minutes, 'minute')
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), 'hour')
  return format.format(-Math.round(minutes / 1440), 'day')
}

export default function BrainHub({ data }) {
  const { t, language } = useApp(),
    still = useMotionOff(),
    box = useRef(null),
    brain = useRef(null)
  // a computer appears once even when several AIs sync from it
  const devices = [...new Map(data.devices.map((d) => [d.name, d]).reverse()).values()]
    .sort((a, b) => new Date(b.last_sync) - new Date(a.last_sync))
    .slice(0, MAX)
  const apps = data.apps.filter((item) => item.app !== 'human').slice(0, 4)
  const curve = (index, count) => (count < 2 ? 0 : (index - (count - 1) / 2) * -26)
  return (
    <div className="brain-hub" ref={box}>
      <ul aria-label={t('Устройства', 'Devices')}>
        {devices.map((device, index) => (
          <HubItem
            key={device.name}
            box={box}
            brain={brain}
            curvature={curve(index, devices.length)}
            delay={index * 0.7}
            still={still}
            color="#8ea2ff"
            name={device.name}
            note={ago(device.last_sync, language)}
          >
            <Icon name="laptop" size={20} />
          </HubItem>
        ))}
        {!devices.length && (
          <HubItem
            box={box}
            brain={brain}
            still
            dashed
            name={t('Нет устройств', 'No devices')}
            note={t('ждём первый вход', 'waiting for a sync')}
          >
            <Icon name="laptop" size={20} />
          </HubItem>
        )}
      </ul>
      <div className="hub-core" ref={brain}>
        <Icon name="brain" size={38} />
      </div>
      <ul className="hub-right" aria-label={t('ИИ', 'AIs')}>
        {apps.map((item, index) => (
          <HubItem
            key={item.app}
            box={box}
            brain={brain}
            reverse
            curvature={curve(index, apps.length)}
            delay={0.4 + index * 0.6}
            still={still || !item.enabled}
            dashed={!item.enabled}
            color={APP_BY_KEY[item.app].color}
            name={t(...APP_BY_KEY[item.app].name)}
            note={item.enabled ? t('работает', 'active') : t('на паузе', 'paused')}
          >
            <AppLogo app={item.app} size={20} />
          </HubItem>
        ))}
      </ul>
    </div>
  )
}

function HubItem({ box, brain, name, note, color, dashed = false, children, ...beam }) {
  const tile = useRef(null)
  return (
    <li className={dashed ? 'is-off' : ''}>
      <span className="hub-tile" ref={tile}>
        {children}
      </span>
      <span className="hub-text">
        <strong>{name}</strong>
        <span>{note}</span>
      </span>
      <AnimatedBeam
        containerRef={box}
        fromRef={tile}
        toRef={brain}
        pathColor="var(--text)"
        pathOpacity={dashed ? 0.3 : 0.12}
        dashed={dashed}
        gradientStartColor={color}
        gradientStopColor={color}
        duration={3.4}
        repeatDelay={0.5}
        {...beam}
      />
    </li>
  )
}
