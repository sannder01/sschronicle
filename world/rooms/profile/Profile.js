'use client'
// The wizard's attic: the magic mirror reflects your account, the wooden chest holds
// every setting as a painted relic, and the old framed painting opens the classic version.
import { useEffect, useRef, useState } from 'react'
import { signOut } from 'next-auth/react'
import { clearPrivateCache } from '@/lib/client'
import { DEFAULT_SECTIONS, PERSONAL, SECTION_NAMES, SECTIONS } from '@/lib/sections.mjs'
import { useData, useStore } from '../../data/store'
import { Hot, Light, Motes, Plate, Room, Spot, useStage } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Button, Choice, Field, Icon, Line, Paper, Prop, Sheet, Tick } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './profile.css'

const SHOTS = {
  attic: {
    focus: 0.96,
    phone: { rect: [680, 0, 1334, 1512], fit: 'cover', look: true, frames: [680, 1344, 2020] },
  },
}
const AVATARS = [
  ['blue', '#3f7fb5'],
  ['green', '#4f8a5b'],
  ['purple', '#7a5aa6'],
  ['orange', '#c97a38'],
]

function agentPrompt(url, key) {
  const auth = key
    ? `Авторизация: заголовок Authorization: Bearer ${key}
Это мой личный ключ Chronicle. Используй его только в настройке этого MCP-сервера: не показывай его в ответах, не пиши в логи и не сохраняй в другие файлы.

- Claude Code: выполни
  claude mcp add --scope user --transport http chronicle ${url} --header "Authorization: Bearer ${key}"
- Codex CLI: добавь в ~/.codex/config.toml
  [mcp_servers.chronicle]
  url = "${url}"
  http_headers = { Authorization = "Bearer ${key}" }
- Другой агент: добавь MCP-сервер типа HTTP (Streamable HTTP) с этим адресом и заголовком.`
    : `Вход: OAuth (откроется страница Chronicle, я нажму «Разрешить»).

- Claude Code: выполни
  claude mcp add --scope user --transport http chronicle ${url}
  и попроси меня ввести /mcp → chronicle → Authenticate.
- Codex CLI: выполни
  codex mcp add chronicle --url ${url}
  codex mcp login chronicle
- Другой агент: добавь MCP-сервер типа HTTP (Streamable HTTP) с этим адресом и запусти вход OAuth.`
  return `Подключи мой Chronicle (задачи, заметки, папки) к себе как MCP-сервер.

Адрес: ${url}
${auth}

Определи, какой ты агент, и сделай подходящий вариант сам. Если нужен перезапуск, скажи мне. Потом проверь подключение инструментом get_connection и коротко скажи, что получилось.`
}

export default function Profile() {
  useBed('tower')
  return (
    <Room shots={SHOTS} light={[0.62, 0.45]} className="attic">
      <Plate name="profile_attic">
        <Motes kind="dust" box={[250, 140, 2440, 1380]} near={[0.85, 1.3]} power={0.46} />
        <Light at={[2030, 680]} kind="magic" color={[0.82, 0.9, 1]} reach={950} power={0.38} />
        <Light at={[690, 960]} kind="candle" color={[1, 0.72, 0.36]} reach={950} power={0.42} />
        <Attic />
      </Plate>
    </Room>
  )
}

function Attic() {
  const { t, demo, user, profile, settings, save, api, say } = useWorld()
  const stage = useStage()
  const [sheet, setSheet] = useState(null) // 'mirror' | 'world' | 'perf' | 'keys' | 'telegram' | 'ai' | 'backup'

  const openRelic = (key) => {
    sound.play('clasp')
    setSheet(key)
  }

  return (
    <>
      <Spot at={[1344, 145]} near={0.9} className="attic-banner">
        <h1>{t('Чердак мага', 'Wizard’s attic')}</h1>
        <p>{t('Зеркало хранит профиль, сундук - настройки, старая картина возвращает прежнюю версию', 'The mirror holds your profile, the chest holds settings, the old painting opens the classic site')}</p>
      </Spot>

      {/* Magic mirror: account identity */}
      <Hot
        label={t('Зеркало мага', 'Magic mirror')}
        hint={user?.name || t('Аккаунт и выход', 'Account & sign out')}
        rect={[1835, 245, 2224, 1152]}
        glow={[2030, 680]}
        color={[0.72, 0.88, 1]}
        ribbon="top"
        className="attic-mirror"
        onPress={() => openRelic('mirror')}
      >
        <div className="mirror-reflection">
          <span className="mirror-avatar" style={{ background: AVATARS.find(([k]) => k === user?.avatar_id)?.[1] ?? '#3f7fb5' }}>
            {(user?.name ?? 'C').slice(0, 1).toUpperCase()}
          </span>
          <b>{user?.name || t('Странник', 'Traveller')}</b>
          {profile?.stats && <small>{profile.stats.xp} XP</small>}
        </div>
      </Hot>

      {/* Chest relics arranged over the painted chest */}
      <Hot
        label={t('Язык и пояс', 'Language & zone')}
        hint={`${settings.language.toUpperCase()} · ${settings.timezone}`}
        at={[430, 990]}
        size={[150, 200]}
        near={1.14}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('world')}
      >
        <Prop name="globe" />
      </Hot>

      <Hot
        label={t('Движение и графика', 'Motion & graphics')}
        hint={t('Качество, FPS, анимации', 'Quality, FPS, animations')}
        at={[640, 1005]}
        size={[155, 175]}
        near={1.16}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('perf')}
      >
        <Prop name="clockwork" />
      </Hot>

      <Hot
        label={t('ИИ-приложения и ключи', 'AI apps & MCP keys')}
        hint={t('Подключить агентов и MCP', 'Connect agents & MCP')}
        at={[850, 995]}
        size={[160, 185]}
        near={1.16}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('keys')}
      >
        <Prop name="keys" />
      </Hot>

      <Hot
        label="Telegram"
        hint={profile?.telegram?.connected ? t('Подключён', 'Connected') : t('Напоминания в Telegram', 'Telegram reminders')}
        at={[510, 1215]}
        size={[185, 165]}
        near={1.22}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('telegram')}
      >
        <Prop name="letters" />
      </Hot>

      <Hot
        label={t('ИИ-помощник и цвета', 'AI provider & colours')}
        hint={t('Модель, ключ, тема', 'Model, key, theme')}
        at={[755, 1210]}
        size={[155, 220]}
        near={1.22}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('ai')}
      >
        <Prop name="lantern" />
      </Hot>

      <Hot
        label={t('Архив данных', 'Data backup')}
        hint={t('Скачать копию всех записей', 'Download JSON backup')}
        at={[1005, 1215]}
        size={[180, 185]}
        near={1.22}
        ribbon="top"
        className="attic-relic"
        onPress={() => openRelic('backup')}
      >
        <Prop name="satchel" />
      </Hot>

      {/* Old framed painting -> switch to Classic version */}
      <Hot
        label={t('Открыть старую версию', 'Open the old version')}
        hint={t('Переключиться на прежний интерфейс (выбор запомнится)', 'Switch to classic UI (choice remembered)')}
        at={[1420, 1140]}
        size={[260, 225]}
        near={1.18}
        ribbon="top"
        color={[1, 0.85, 0.5]}
        className="attic-relic attic-old"
        onPress={() => {
          sound.play('whoosh')
          if (demo) {
            window.location.assign('/app')
          } else {
            window.location.assign('/api/version?to=classic')
          }
        }}
      >
        <Prop name="old-painting" />
        <span className="attic-old-tag">{t('Открыть старую версию', 'Open old version')}</span>
      </Hot>

      {sheet === 'mirror' && <MirrorSheet user={user} demo={demo} save={save} onClose={() => setSheet(null)} />}
      {sheet === 'world' && <WorldSettingsSheet settings={settings} save={save} onClose={() => setSheet(null)} />}
      {sheet === 'perf' && <PerfSheet settings={settings} save={save} stage={stage} onClose={() => setSheet(null)} />}
      {sheet === 'keys' && <KeysSheet api={api} say={say} onClose={() => setSheet(null)} />}
      {sheet === 'telegram' && <TelegramSheet telegram={profile?.telegram} api={api} say={say} onClose={() => setSheet(null)} />}
      {sheet === 'ai' && <AiSheet settings={settings} save={save} api={api} say={say} onClose={() => setSheet(null)} />}
      {sheet === 'backup' && <BackupSheet api={api} say={say} onClose={() => setSheet(null)} />}
    </>
  )
}

function MirrorSheet({ user, demo, save, onClose }) {
  const { t, say } = useWorld()
  const [name, setName] = useState(user?.name ?? '')
  const [avatar, setAvatar] = useState(() => (AVATARS.some(([k]) => k === user?.avatar_id) ? user.avatar_id : 'blue'))
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      await save(null, { name: name.trim() || user?.name, avatar_id: avatar })
      say(t('Профиль обновлён', 'Profile updated'))
      onClose()
    } catch {
      // save() already shows a toast on failure
    } finally {
      setBusy(false)
    }
  }

  const logout = async () => {
    if (demo) return say(t('В демо-режиме выход не нужен', 'Sign-out is disabled in demo mode'))
    clearPrivateCache(user?.id)
    await signOut({ callbackUrl: '/auth' })
  }

  return (
    <Sheet
      title={t('Зеркало мага · Аккаунт', 'Magic mirror · Account')}
      closeLabel={t('Закрыть', 'Close')}
      kind={2}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      foot={
        <>
          <Button tone="danger" icon="exit" onClick={logout}>
            {t('Выйти из аккаунта', 'Sign out')}
          </Button>
          <Button tone="wax" type="submit" busy={busy}>
            {t('Сохранить', 'Save')}
          </Button>
        </>
      }
    >
      <div className="sheet-form">
        <Field label={t('Как к вам обращаться', 'Display name')}>
          <Line value={name} onChange={(e) => setName(e.target.value)} maxLength={80} data-first />
        </Field>
        {user?.email && <p className="guild-note">{t('Почта:', 'Email:')} {user.email}</p>}
        <Field label={t('Цвет печати', 'Avatar colour')} group>
          <Choice label={t('Аватар', 'Avatar')} value={avatar} onChange={setAvatar} bare options={AVATARS.map(([value, color]) => ({ value, label: value, color }))} />
        </Field>
      </div>
    </Sheet>
  )
}

function WorldSettingsSheet({ settings, save, onClose }) {
  const { t, say } = useWorld()
  const [language, setLanguage] = useState(settings.language)
  const [timezone, setTimezone] = useState(settings.timezone)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      await save({ language, timezone })
      say(t('Настройки сохранены', 'Settings saved'))
      onClose()
    } catch {
      // save() already shows an error toast
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('Язык и часовой пояс', 'Language & timezone')} closeLabel={t('Закрыть', 'Close')} kind={2} busy={busy} onClose={onClose} onSubmit={submit} foot={<Button tone="wax" type="submit" busy={busy}>{t('Сохранить', 'Save')}</Button>}>
      <div className="sheet-form">
        <Field label={t('Язык мира', 'Language')} group>
          <Choice
            label={t('Язык', 'Language')}
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'ru', label: 'Русский' },
              { value: 'en', label: 'English' },
            ]}
          />
        </Field>
        <Field label={t('Часовой пояс (IANA)', 'Timezone (IANA)')}>
          <Line value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Asia/Almaty" />
        </Field>
        <Button
          tone="quiet"
          onClick={() => setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')}
        >
          {t('Определить по устройству', 'Use device timezone')}
        </Button>
      </div>
    </Sheet>
  )
}

function PerfSheet({ settings, save, stage, onClose }) {
  const { t, say } = useWorld()
  const [animations, setAnimations] = useState(settings.animations !== false)
  const [dailyQuests, setDailyQuests] = useState(settings.daily_quests !== false)
  const [level, setLevel] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('chronicle-world-level')) || 'auto')
  const [fps, setFps] = useState(() => typeof localStorage !== 'undefined' && localStorage.getItem('chronicle-world-fps') === 'on')
  const [busy, setBusy] = useState(false)

  const applyLevel = (next) => {
    setLevel(next)
    try {
      localStorage.setItem('chronicle-world-level', next)
    } catch {}
    stage?.setLevel?.(next)
  }

  const toggleFps = (on) => {
    setFps(on)
    try {
      localStorage.setItem('chronicle-world-fps', on ? 'on' : 'off')
    } catch {}
    window.dispatchEvent(new Event('chronicle:world-fps'))
  }

  return (
    <Sheet
      title={t('Движение, графика и счётчик кадров', 'Motion, graphics & FPS')}
      closeLabel={t('Закрыть', 'Close')}
      kind={3}
      busy={busy}
      onClose={onClose}
      foot={
        <Button
          tone="wax"
          busy={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await save({ animations, daily_quests: dailyQuests })
              say(t('Сохранено', 'Saved'))
              onClose()
            } catch {
              // save() already shows an error toast
            } finally {
              setBusy(false)
            }
          }}
        >
          {t('Сохранить', 'Save')}
        </Button>
      }
    >
      <div className="sheet-form">
        <Field label={t('Качество графики', 'Graphics quality')} group>
          <Choice
            label={t('Качество', 'Quality')}
            value={level}
            onChange={applyLevel}
            options={[
              { value: 'auto', label: t('Авто', 'Auto') },
              { value: 'high', label: t('Высокое', 'High') },
              { value: 'mid', label: t('Среднее', 'Medium') },
              { value: 'low', label: t('Лёгкое', 'Low') },
            ]}
          />
        </Field>
        <Tick checked={animations} onChange={setAnimations}>
          {t('Живые анимации и переходы', 'Living animations and transitions')}
        </Tick>
        <Tick checked={fps} onChange={toggleFps}>
          {t('Показывать счётчик кадров (FPS)', 'Show frames per second counter (FPS)')}
        </Tick>
        <Tick checked={dailyQuests} onChange={setDailyQuests}>
          {t('Ежедневные задания гильдии', 'Daily guild quests')}
        </Tick>
      </div>
    </Sheet>
  )
}

function KeysSheet({ api, say, onClose }) {
  const { t, lang, ask } = useWorld()
  const { data: apps, load } = useData('/api/profile/ai-apps')
  const [name, setName] = useState('')
  const [sections, setSections] = useState(DEFAULT_SECTIONS)
  const [computer, setComputer] = useState(false)
  const [readOnly, setReadOnly] = useState(false)
  const [createdKey, setCreatedKey] = useState(null)
  const [busy, setBusy] = useState(false)

  const toggleSec = (sec, on) => {
    setSections((old) => {
      const next = old.filter((x) => x !== sec && (on || sec !== 'brain' || x !== 'me'))
      if (on) next.push(sec, ...(sec === 'me' && !next.includes('brain') ? ['brain'] : []))
      return SECTIONS.filter((x) => next.includes(x))
    })
  }

  const mcpUrl = typeof location !== 'undefined' ? `${location.origin}/api/mcp` : 'https://schronicle.vercel.app/api/mcp'

  return (
    <Sheet title={t('ИИ-приложения и ключи MCP', 'AI apps & MCP keys')} closeLabel={t('Закрыть', 'Close')} kind={2} size="xl" onClose={onClose}>
      <div className="sheet-form">
        {createdKey && (
          <Paper kind={1} className="attic-key-card">
            <strong>{t('Ключ создан (показан один раз):', 'Key created (shown once):')}</strong>
            <code className="selectable">{createdKey}</code>
            <div className="row">
              <Button tone="wax" icon="copy" onClick={() => { navigator.clipboard?.writeText(createdKey).catch(() => {}); say(t('Ключ скопирован', 'Key copied')) }}>
                {t('Скопировать ключ', 'Copy key')}
              </Button>
              <Button tone="wood" icon="copy" onClick={() => { navigator.clipboard?.writeText(agentPrompt(mcpUrl, createdKey)).catch(() => {}); say(t('Промпт с ключом скопирован', 'Agent prompt copied')) }}>
                {t('Скопировать промпт для агента', 'Copy agent prompt')}
              </Button>
            </div>
          </Paper>
        )}

        <Button
          tone="quiet"
          icon="copy"
          onClick={() => {
            navigator.clipboard?.writeText(agentPrompt(mcpUrl, null)).catch(() => {})
            say(t('Промпт для OAuth-входа скопирован', 'OAuth agent prompt copied'))
          }}
        >
          {t('Скопировать промпт подключения через OAuth (без ключа)', 'Copy OAuth connection prompt')}
        </Button>

        <ul className="attic-apps">
          {(apps ?? []).map((a) => {
            const gid = a.grant_id ?? a.id
            const label = a.client_name ?? a.name ?? gid
            return (
              <li key={gid}>
                <div>
                  <b>{label}</b>
                  <small>
                    {(a.sections ?? []).join(', ')}
                    {a.read_only ? ` · ${t('только чтение', 'read-only')}` : ''}
                    {a.computer ? ' · sync' : ''}
                  </small>
                </div>
                <Button
                  tone="quiet"
                  icon="trash"
                  label={t('Отозвать', 'Revoke')}
                  disabled={busy}
                  onClick={async () => {
                    const yes = await ask({
                      title: t('Отозвать доступ?', 'Revoke access?'),
                      text: label,
                      yes: t('Отозвать', 'Revoke'),
                      no: t('Оставить', 'Keep'),
                      danger: true,
                    })
                    if (!yes) return
                    setBusy(true)
                    try {
                      await api(`/api/profile/ai-apps?id=${encodeURIComponent(gid)}`, { method: 'DELETE' })
                      await load()
                      say(t('Доступ отозван', 'Access revoked'))
                    } catch {
                      say({ text: t('Не удалось отозвать доступ', 'Could not revoke access'), tone: 'bad' })
                    } finally {
                      setBusy(false)
                    }
                  }}
                />
              </li>
            )
          })}
        </ul>

        <div className="attic-new-key">
          <strong>{t('Создать отдельный ключ для агента', 'Create personal key')}</strong>
          <Line value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Например: Рабочий ПК', 'For example: Desktop agent')} maxLength={60} />
          <div className="attic-sec-grid">
            {SECTIONS.map((sec) => (
              <Tick key={sec} checked={sections.includes(sec)} onChange={(on) => toggleSec(sec, on)}>
                {SECTION_NAMES[sec][lang === 'en' ? 1 : 0]}
                {PERSONAL.includes(sec) && <small>{t('личное', 'personal')}</small>}
              </Tick>
            ))}
          </div>
          <Tick checked={computer} onChange={setComputer}>
            {t('Ключ для моего компьютера (разрешить синхронизацию CLAUDE.md и «Мозга»)', 'Key for my computer (allow CLAUDE.md & Brain sync)')}
          </Tick>
          <Tick checked={readOnly} onChange={setReadOnly}>
            {t('Только чтение', 'Read-only')}
          </Tick>
          <Button
            tone="wax"
            busy={busy}
            disabled={!name.trim() || !sections.length}
            onClick={async () => {
              setBusy(true)
              try {
                const res = await api('/api/profile/ai-apps', { method: 'POST', body: { name: name.trim(), sections, computer, read_only: readOnly } })
                setCreatedKey(res.key)
                setName('')
                await load()
                say(t('Ключ создан', 'Key created'))
              } catch {
                say({ text: t('Не удалось создать ключ', 'Could not create key'), tone: 'bad' })
              } finally {
                setBusy(false)
              }
            }}
          >
            {t('Создать ключ', 'Create key')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function TelegramSheet({ telegram, api, say, onClose }) {
  const { t } = useWorld()
  const store = useStore()
  const [linkInfo, setLinkInfo] = useState(null)
  const [r1h, setR1h] = useState(telegram?.reminders_1h ?? true)
  const [r1d, setR1d] = useState(telegram?.reminders_1d ?? true)
  const [busy, setBusy] = useState(false)

  const toggleReminder = async (patch, revert) => {
    if (!telegram?.connected) return
    try {
      await api('/api/profile/telegram', { method: 'PATCH', body: patch })
      store.refresh('/api/profile')
    } catch {
      revert()
      say({ text: t('Не удалось обновить настройки Telegram', 'Could not update Telegram reminders'), tone: 'bad' })
    }
  }

  const connectUrl = linkInfo?.url || linkInfo?.deep_link || ''

  return (
    <Sheet title="Telegram" closeLabel={t('Закрыть', 'Close')} kind={2} onClose={onClose}>
      <div className="sheet-form">
        <p className="guild-note">
          {telegram?.connected
            ? t('Бот подключён и присылает напоминания.', 'Bot is connected and sending reminders.')
            : t('Подключите бота Telegram, чтобы получать напоминания о сроках и утреннюю сводку.', 'Connect the Telegram bot for deadline reminders and morning digests.')}
        </p>
        {connectUrl && (
          <Paper kind={1} className="attic-key-card">
            <p>{t('Откройте ссылку в Telegram, чтобы привязать аккаунт:', 'Open this link in Telegram to connect your account:')}</p>
            <a href={connectUrl} target="_blank" rel="noreferrer">
              {t('Открыть бота в Telegram', 'Open bot in Telegram')}
            </a>
          </Paper>
        )}
        {telegram?.connected && (
          <>
            <Tick
              checked={r1h}
              onChange={(v) => {
                const prev = r1h
                setR1h(v)
                toggleReminder({ reminders_1h: v }, () => setR1h(prev))
              }}
            >
              {t('Напоминать за 1 час до срока', 'Remind 1 hour before due')}
            </Tick>
            <Tick
              checked={r1d}
              onChange={(v) => {
                const prev = r1d
                setR1d(v)
                toggleReminder({ reminders_1d: v }, () => setR1d(prev))
              }}
            >
              {t('Напоминать за 1 день до срока', 'Remind 1 day before due')}
            </Tick>
          </>
        )}
        <div className="row">
          {!telegram?.connected ? (
            <Button
              tone="wax"
              busy={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const res = await api('/api/profile/telegram', { method: 'POST' })
                  setLinkInfo(res)
                } catch {
                  say({ text: t('Бот Telegram не настроен на сервере', 'Telegram bot is not configured on this server'), tone: 'bad' })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {t('Получить ссылку подключения', 'Generate link')}
            </Button>
          ) : (
            <Button
              tone="danger"
              busy={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await api('/api/profile/telegram', { method: 'DELETE' })
                  store.refresh('/api/profile')
                  say(t('Telegram отключён', 'Telegram disconnected'))
                  onClose()
                } catch {
                  say({ text: t('Не удалось отключить Telegram', 'Could not disconnect Telegram'), tone: 'bad' })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {t('Отключить Telegram', 'Disconnect Telegram')}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

const DEFAULT_PROVIDERS = [
  { id: 'groq', label: 'Groq' },
  { id: 'gemini', label: 'Google Gemini' },
]
const DEFAULT_MODEL = { groq: 'openai/gpt-oss-120b', gemini: 'gemini-2.5-flash' }

function AiSheet({ settings, save, api, say, onClose }) {
  const { t } = useWorld()
  const { data: cfg, load } = useData('/api/profile/ai')
  const synced = useRef(false)
  const [provider, setProvider] = useState('gemini')
  const [model, setModel] = useState(DEFAULT_MODEL.gemini)
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState([])
  const [busy, setBusy] = useState(false)
  const [theme, setTheme] = useState(settings.theme || 'system')

  useEffect(() => {
    if (!cfg || synced.current) return
    synced.current = true
    if (cfg.provider) setProvider(cfg.provider)
    if (cfg.model) setModel(cfg.model)
  }, [cfg])

  const providerOptions = (cfg?.providers?.length ? cfg.providers : DEFAULT_PROVIDERS).map((p) => ({
    value: p.id,
    label: p.label,
  }))
  const canSaveSavedKey = Boolean(cfg?.configured && cfg.provider === provider && model.trim())
  const canSave = Boolean(model.trim() && (apiKey.trim() || canSaveSavedKey))

  const pickProvider = (next) => {
    setProvider(next)
    setModels([])
    if (cfg?.provider === next && cfg.model) setModel(cfg.model)
    else setModel(DEFAULT_MODEL[next] ?? '')
  }

  const checkModels = async () => {
    setBusy(true)
    try {
      const res = apiKey.trim()
        ? await api('/api/profile/ai/models', { method: 'POST', body: { provider, api_key: apiKey.trim() } })
        : await api('/api/profile/ai/models')
      const list = res?.models ?? []
      setModels(list)
      if (res?.default_model) setModel(res.default_model)
      else if (list.length && !list.includes(model)) setModel(list[0])
      say(t(`Доступно моделей: ${list.length}`, `Available models: ${list.length}`))
    } catch {
      say({ text: t('Не удалось проверить ключ и загрузить список моделей', 'Could not verify key and load models'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('ИИ-помощник и палитра', 'AI provider & palette')} closeLabel={t('Закрыть', 'Close')} kind={2} onClose={onClose}>
      <div className="sheet-form">
        <Field label={t('Тема для старой версии', 'Classic theme')} group>
          <Choice
            label={t('Тема', 'Theme')}
            value={theme}
            onChange={(v) => { setTheme(v); save({ theme: v }) }}
            options={[
              { value: 'system', label: t('Системная', 'System') },
              { value: 'light', label: t('Светлая', 'Light') },
              { value: 'dark', label: t('Тёмная', 'Dark') },
            ]}
          />
        </Field>
        <Field label={t('Провайдер ИИ для карточек и советов', 'AI provider')} group>
          <Choice label="AI" value={provider} onChange={pickProvider} options={providerOptions} />
        </Field>
        <Field label={t('Модель', 'Model')}>
          <Line value={model} onChange={(e) => setModel(e.target.value)} list="world-ai-models" />
          {models.length > 0 && (
            <datalist id="world-ai-models">
              {models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          )}
        </Field>
        <Field label={t('API-ключ (хранится зашифрованным на сервере)', 'API key (encrypted on server)')}>
          <Line
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={cfg?.configured ? `••••••••${cfg.last4 ? ` (${cfg.last4})` : ''}` : provider === 'groq' ? 'gsk_...' : 'AIza...'}
          />
        </Field>
        <div className="row">
          {(apiKey.trim() || canSaveSavedKey) && (
            <Button tone="wood" busy={busy} onClick={checkModels}>
              {t('Проверить модели', 'Check models')}
            </Button>
          )}
          <Button
            tone="wax"
            busy={busy}
            disabled={!canSave}
            onClick={async () => {
              setBusy(true)
              try {
                const body = apiKey.trim()
                  ? { provider, model: model.trim(), api_key: apiKey.trim() }
                  : { provider, model: model.trim() }
                await api('/api/profile/ai', { method: 'PUT', body })
                setApiKey('')
                await load()
                say(t('Настройки ИИ сохранены', 'AI settings saved'))
              } catch {
                say({ text: t('Ключ или модель не прошли проверку', 'AI key or model could not be verified'), tone: 'bad' })
              } finally {
                setBusy(false)
              }
            }}
          >
            {apiKey.trim() ? t('Сохранить ключ ИИ', 'Save AI key') : t('Сохранить модель', 'Save model')}
          </Button>
          {cfg?.configured && (
            <Button
              tone="quiet"
              busy={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await api('/api/profile/ai', { method: 'DELETE' })
                  await load()
                  say(t('Ключ удалён', 'Key removed'))
                } catch {
                  say({ text: t('Не удалось удалить ключ', 'Could not remove key'), tone: 'bad' })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {t('Удалить ключ', 'Remove key')}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

function BackupSheet({ api, say, onClose }) {
  const { t } = useWorld()
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const data = await api('/api/profile/export')
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `chronicle-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      say(t('Копия данных скачана', 'Backup downloaded'))
    } catch {
      say({ text: t('Не удалось скачать резервную копию', 'Could not download backup'), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title={t('Архив данных', 'Data backup')} closeLabel={t('Закрыть', 'Close')} kind={3} onClose={onClose}>
      <div className="sheet-form">
        <p className="guild-note">{t('Все ваши задачи, привычки, заметки, дневник и настройки в одном JSON-файле.', 'All your tasks, habits, notes, diary and settings in one JSON file.')}</p>
        <Button tone="wax" icon="download" busy={busy} onClick={download}>
          {t('Скачать резервную копию', 'Download backup')}
        </Button>
      </div>
    </Sheet>
  )
}
