'use client'
// The golem workshop: AI agents live in stone alcoves as working, resting, or waiting golems.
// Uses live data from /api/office without any old office sprites.
import { useState } from 'react'
import { useData } from '../../data/store'
import { count } from '../../data/words'
import { Flames, Hot, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Button, Field, Icon, Line, Paper, Prop, Sheet } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './office.css'

const SHOTS = {
  workshop: {
    focus: 0.96,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [640, 1344, 2048] },
  },
}
// 5 painted stone alcoves in office_workshop
const ALCOVES = [
  [633, 1140],
  [1010, 1140],
  [1344, 1140],
  [1685, 1140],
  [2054, 1140],
]
const MATERIAL = { claude: 'stone', gemini: 'iron', codex: 'clay' }
const POSE = { working: 'work', waiting: 'hand', resting: 'rest' }

function golemProp(agent) {
  const mat = MATERIAL[agent.ai] ?? 'stone'
  const pose = POSE[agent.state] ?? 'stand'
  return `${mat}-${pose}`
}

export default function Office() {
  useBed('forge')
  return (
    <Room shots={SHOTS} light={[0.5, 0.45]} className="forge">
      <Plate name="office_workshop">
        <Motes kind="embers" box={[300, 160, 2380, 1400]} near={[0.85, 1.3]} power={0.48} />
        <Flames list={[{ at: [360, 820], size: [32, 68], near: 1.0 }, { at: [2320, 820], size: [32, 68], near: 1.0 }]} heat={0.9} tint="fire" halo={2.2} />
        <Light at={[1344, 720]} kind="fire" color={[1, 0.65, 0.3]} reach={1450} power={0.45} />
        <Workshop />
      </Plate>
    </Room>
  )
}

function Workshop() {
  const { t, api, say, ask } = useWorld()
  const { data, load } = useData('/api/office', { stale: 8000, every: 12000 })
  const [selected, setSelected] = useState(null)
  const [devicesOpen, setDevicesOpen] = useState(false)
  const [freshKey, setFreshKey] = useState(null)

  const agents = data?.agents ?? []
  const devices = data?.devices ?? []
  const stateLabel = (st) =>
    st === 'working' ? t('Работает', 'Working') : st === 'waiting' ? t('Ждёт ответа', 'Waiting for you') : t('Отдыхает', 'Resting')

  return (
    <>
      <Spot at={[1344, 175]} near={0.9} className="forge-banner">
        <h1>{t('Мастерская големов', 'Golem workshop')}</h1>
        <p>
          {agents.length
            ? `${count(agents.length, t, ['голем в строю', 'голема в строю', 'големов в строю'], ['golem active', 'golems active'])} · ${count(devices.length, t, ['мастерская', 'мастерские', 'мастерских'], ['device', 'devices'])}`
            : t('Подключите устройство, чтобы големы появились в нишах', 'Connect a device to summon golems into the alcoves')}
        </p>
      </Spot>

      {/* Living golems in the 5 stone alcoves */}
      {agents.slice(0, 5).map((agent, i) => {
        const [x, y] = ALCOVES[i]
        return (
          <Spot
            key={`${agent.device}-${agent.id}`}
            as="button"
            at={[x, y]}
            size={[250, 390]}
            origin={[0.5, 0.96]}
            near={1.08}
            className="golem"
            data-state={agent.state}
            onClick={() => {
              sound.play('stone')
              setSelected(agent)
            }}
          >
            <Prop name={golemProp(agent)} className="golem-art" />
            <span className="golem-plaque">
              <b>{agent.ai.toUpperCase()} · {stateLabel(agent.state)}</b>
              <small>{agent.action || agent.device}</small>
            </span>
          </Spot>
        )
      })}

      {/* Floor tools: device keys and live refresh */}
      <Spot at={[1344, 1365]} near={1.26} className="forge-bar">
        <Button tone="wax" icon="key" onClick={() => setDevicesOpen(true)}>
          {t(`Устройства (${devices.length})`, `Devices (${devices.length})`)}
        </Button>
        <Button tone="wood" icon="refresh" onClick={() => { sound.play('stone'); load() }}>
          {t('Проверить мастерскую', 'Refresh')}
        </Button>
      </Spot>

      {selected && (
        <Sheet title={`${selected.ai.toUpperCase()} · ${selected.device}`} closeLabel={t('Закрыть', 'Close')} kind={2} onClose={() => setSelected(null)}>
          <div className="forge-detail">
            <Prop name={golemProp(selected)} className="forge-detail-art" />
            <div className="sheet-form">
              <p>
                <strong>{t('Состояние:', 'Status:')}</strong> {stateLabel(selected.state)}
              </p>
              <p>
                <strong>{t('Занятие:', 'Action:')}</strong> {selected.action || t('Тишина в мастерской', 'Quiet in the workshop')}
              </p>
              <p>
                <strong>{t('Устройство:', 'Device:')}</strong> {selected.device}
              </p>
              {selected.since && (
                <p>
                  <strong>{t('С времени:', 'Since:')}</strong> {selected.since.slice(0, 19).replace('T', ' ')}
                </p>
              )}
            </div>
          </div>
        </Sheet>
      )}

      {devicesOpen && (
        <DevicesSheet
          devices={devices}
          freshKey={freshKey}
          onCreate={async (name) => {
            const res = await api('/api/office/devices', { method: 'POST', body: { name } })
            setFreshKey(res)
            sound.play('chime')
            load()
          }}
          onRemove={async (d) => {
            const yes = await ask({ title: t('Отключить устройство?', 'Disconnect device?'), text: d.name, yes: t('Отключить', 'Disconnect'), no: t('Оставить', 'Keep'), danger: true })
            if (!yes) return
            await api(`/api/office/devices?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' })
            say(t('Устройство отключено', 'Device removed'))
            load()
          }}
          onClose={() => {
            setDevicesOpen(false)
            setFreshKey(null)
          }}
        />
      )}
    </>
  )
}

function DevicesSheet({ devices, freshKey, onCreate, onRemove, onClose }) {
  const { t, say } = useWorld()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await onCreate(name.trim())
      setName('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('Ключи мастерской (устройства)', 'Workshop device keys')} closeLabel={t('Закрыть', 'Close')} kind={3} size="l" onClose={onClose}>
      <div className="sheet-form">
        {freshKey && (
          <Paper kind={1} className="forge-key-box">
            <strong>{t('Новый ключ (показывается один раз):', 'New device key (shown once):')}</strong>
            <code className="selectable">{freshKey.key}</code>
            <Button
              tone="wax"
              icon="copy"
              onClick={() => {
                navigator.clipboard?.writeText(freshKey.key).catch(() => {})
                say(t('Ключ скопирован', 'Key copied'))
              }}
            >
              {t('Скопировать ключ', 'Copy key')}
            </Button>
          </Paper>
        )}
        <ul className="forge-devices">
          {devices.map((d) => (
            <li key={d.id}>
              <Icon name="computer" />
              <div>
                <b>{d.name}</b>
                <small>{d.last_seen_at ? t(`На связи: ${d.last_seen_at.slice(0, 16).replace('T', ' ')}`, `Last seen: ${d.last_seen_at.slice(0, 16).replace('T', ' ')}`) : t('Ещё не присылало статусы', 'No reports yet')}</small>
              </div>
              <Button tone="quiet" icon="trash" label={t('Отключить', 'Remove')} onClick={() => onRemove(d)} />
            </li>
          ))}
          {!devices.length && <li>{t('Пока нет подключённых устройств.', 'No devices connected yet.')}</li>}
        </ul>
        <form onSubmit={submit} className="row">
          <Field label={t('Новое устройство', 'New device')}>
            <Line value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Например: Рабочий ПК', 'For example: Desktop PC')} maxLength={60} />
          </Field>
          <Button tone="wax" type="submit" busy={busy} disabled={!name.trim()}>
            {t('Выковать ключ', 'Create key')}
          </Button>
        </form>
      </div>
    </Sheet>
  )
}
