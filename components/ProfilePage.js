'use client'
import { useEffect, useState } from 'react'
import { signIn, signOut } from 'next-auth/react'
import { useApp } from './AppContext'
import { Avatar } from './AppShell'
import { Button, Input, Dialog, LoadingState, ErrorState, Select } from './ui'
import Icon from './Icon'
import NotificationsPanel from './NotificationsPanel'
import AiKeyPanel from './AiKeyPanel'
import { ACCENTS } from './accents'
import { STYLES, PC_ONLY, styleOf } from './styles'
import { SITES, MOBILE_KEYS } from './sites'
import { useTasks } from './tasks/TasksContext'
import { api, clearPrivateCache } from '@/lib/client'
import { forgetPushCheck, restorePush } from '@/components/push'
import SectionChecks, { sectionsText } from '@/components/SectionChecks'
import { DEFAULT_SECTIONS, SECTIONS } from '@/lib/sections.mjs'
import { WORLD_OPEN } from '@/lib/version-switch'

export default function ProfilePage() {
  const {
    user,
    profile,
    settings,
    t,
    language,
    refreshProfile,
    setProfile,
    profileError,
    notify,
    touch,
  } = useApp()
  const { reload: reloadTasks } = useTasks()
  const [name, setName] = useState(user.name || ''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(null),
    [confirmation, setConfirmation] = useState(''),
    [reauth, setReauth] = useState(false),
    [dropApps, setDropApps] = useState(false),
    // a new key reads the lists of connections again
    [appsKey, setAppsKey] = useState(0),
    [telegramLink, setTelegramLink] = useState(null)
  useEffect(() => {
    setName(user.name || '')
  }, [user.name])
  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])
  const zones = Array.from(
    new Set([
      settings.timezone,
      'UTC',
      ...(Intl.supportedValuesOf
        ? Intl.supportedValuesOf('timeZone')
        : ['Europe/Moscow', 'Asia/Almaty', 'Asia/Qyzylorda', 'Europe/London', 'America/New_York']),
    ]),
  )
  async function update(body) {
    setBusy(true)
    setError('')
    try {
      setProfile(await api('/api/profile', { method: 'PATCH', body }))
      notify(t('Изменения сохранены', 'Changes saved'))
    } catch {
      setError(t('Не удалось сохранить. Попробуйте ещё раз.', 'Could not save. Please try again.'))
    } finally {
      setBusy(false)
    }
  }
  // Optimistic: the colour changes instantly, the save happens in the background
  async function pickAccent(accent) {
    if (!profile || accent === settings.accent) return
    const previous = profile
    setProfile({ ...profile, settings: { ...profile.settings, accent } })
    try {
      setProfile(await api('/api/profile', { method: 'PATCH', body: { settings: { accent } } }))
    } catch {
      setProfile(previous)
      setError(t('Не удалось сохранить цвет.', 'Could not save the colour.'))
    }
  }
  // Optimistic too: the whole interface switches at once
  async function pickStyle(style) {
    if (!profile || style === styleOf(settings.style)) return
    const previous = profile
    setProfile({ ...profile, settings: { ...profile.settings, style } })
    try {
      setProfile(await api('/api/profile', { method: 'PATCH', body: { settings: { style } } }))
    } catch {
      setProfile(previous)
      setError(t('Не удалось сохранить стиль.', 'Could not save the style.'))
    }
  }
  async function logout() {
    clearPrivateCache(user.id)
    await signOut({ callbackUrl: '/auth' })
  }
  async function securityAction() {
    setBusy(true)
    setError('')
    try {
      if (confirm === 'sessions') {
        await api('/api/profile/sessions' + (dropApps ? '?ai_apps=1' : ''), { method: 'DELETE' })
        notify(t('Другие сеансы завершены', 'Other sessions signed out'))
        setConfirm(null)
        if (dropApps) setAppsKey((n) => n + 1)
        // reminders stay on here even if this device was saved without its session
        forgetPushCheck()
        restorePush(user.id).catch(() => {})
      } else if (confirm === 'account') {
        await api('/api/profile/account', { method: 'DELETE', body: { confirmation } })
        await logout()
      } else if (confirm === 'logout') {
        await logout()
      }
    } catch (err) {
      if (err.code === 'REAUTHENTICATION_REQUIRED') {
        setReauth(true)
        setError(
          t(
            'Сначала подтвердите личность через Google, затем повторите удаление.',
            'Verify your identity with Google, then repeat deletion.',
          ),
        )
      } else
        setError(
          t(
            'Не удалось выполнить действие. Попробуйте ещё раз.',
            'Could not complete the action. Please try again.',
          ),
        )
    } finally {
      setBusy(false)
    }
  }
  async function exportData() {
    setBusy(true)
    setError('')
    try {
      const data = await api('/api/profile/export')
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = 'chronicle-export.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch {
      setError(t('Не удалось экспортировать данные', 'Could not export data'))
    } finally {
      setBusy(false)
    }
  }
  async function telegram(method, body) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/profile/telegram', { method, body })
      if (method === 'POST') setTelegramLink(result)
      else setTelegramLink(null)
      await refreshProfile()
    } catch {
      setError(
        t(
          'Не удалось обновить подключение Telegram. Попробуйте ещё раз.',
          'Could not update Telegram connection. Please try again.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  function openConfirm(value) {
    setConfirm(value)
    setConfirmation('')
    setError('')
    setReauth(false)
    setDropApps(false)
  }
  if (!profile)
    return profileError ? (
      <ErrorState error={profileError} onRetry={refreshProfile} t={t} />
    ) : (
      <LoadingState />
    )
  return (
    <div className="page profile-page">
      <header className="page-header">
        <div>
          <h1>{t('Личный кабинет', 'Profile')}</h1>
        </div>
        <Button onClick={() => openConfirm('logout')}>
          <Icon name="logout" />
          {t('Выйти', 'Sign out')}
        </Button>
      </header>
      {error && !confirm && (
        <div className="error-panel form-error" role="alert">
          {error}
        </div>
      )}
      <div className="settings-grid">
        <div className="settings-column">
          <section className="panel settings-panel">
            <div className="profile-identity">
              <Avatar user={user} size="large" />
              <div>
                <h2>{user.name || t('Ваш профиль', 'Your profile')}</h2>
                <p>{user.email}</p>
                <p>
                  {t('С нами с ', 'Joined ')}
                  {new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
                    month: 'long',
                    year: 'numeric',
                    timeZone: settings.timezone,
                  }).format(new Date(user.created_at))}
                </p>
              </div>
            </div>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                update({ name })
              }}
            >
              <label className="field">
                {t('Имя', 'Name')}
                <Input
                  value={name}
                  required
                  maxLength={100}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <div className="row">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busy || !name.trim() || name === user.name}
                >
                  {t('Сохранить имя', 'Save name')}
                </Button>
              </div>
            </form>
            <div className="setting-row">
              <span>
                {t('Аватар', 'Avatar')}
                <small>
                  {t('Выберите цвет или фото Google', 'Choose a color or your Google photo')}
                </small>
              </span>
            </div>
            <div className="avatar-choices">
              {['blue', 'green', 'purple', 'orange'].map((color, i) => (
                <button
                  key={color}
                  className={`avatar-choice ${user.avatar_id === color ? 'selected' : ''}`}
                  aria-label={t(
                    ['Синий аватар', 'Зелёный аватар', 'Фиолетовый аватар', 'Оранжевый аватар'][i],
                    `${color} avatar`,
                  )}
                  aria-pressed={user.avatar_id === color}
                  disabled={busy}
                  onClick={() => update({ avatar_id: color })}
                >
                  <Avatar user={{ ...user, avatar_id: color }} />
                </button>
              ))}
              <Button
                variant="ghost"
                disabled={busy || !user.avatar_id}
                onClick={() => update({ avatar_id: null })}
              >
                {t('Фото Google', 'Google photo')}
              </Button>
            </div>
            <div className="profile-stats">
              <div>
                <strong>{profile.stats.completedTasks}</strong>
                <small>{t('задач завершено', 'tasks completed')}</small>
              </div>
              <div>
                <strong>{profile.stats.habitLogs}</strong>
                <small>{t('отметок привычек', 'habit check-ins')}</small>
              </div>
              <div>
                <strong>{profile.stats.successfulDays}</strong>
                <small>{t('дней челленджей', 'challenge days')}</small>
              </div>
            </div>
          </section>
          <section className="panel glass settings-panel">
            <h2>{t('Внешний вид и язык', 'Appearance & language')}</h2>
            <div className="setting-row">
              <span>
                {t('Новый мир Chronicle', 'New Chronicle world')}
                <small>
                  {WORLD_OPEN
                    ? t(
                        'Живые нарисованные комнаты, дневник на столе, доска гильдии и все 17 мест',
                        'Living painted rooms, table diary, guild board and all 17 places',
                      )
                    : t('Пока закрыт, работа над ним отложена', 'Closed for now, work on it is paused')}
                </small>
              </span>
              {WORLD_OPEN ? (
                <a className="button button-primary" href="/api/version?to=world&from=/app">
                  {t('Вернуться в новый мир', 'Return to the new world')}
                </a>
              ) : (
                <strong>{t('В разработке', 'In development')}</strong>
              )}
            </div>
            <fieldset className="setting-row style-row">
              <legend className="sr-only">{t('Стиль интерфейса', 'Interface style')}</legend>
              <span aria-hidden="true">
                {t('Стиль интерфейса', 'Interface style')}
                <small>
                  {t(
                    'Только на этом устройстве, на других остаётся свой',
                    'On this device only, others keep their own',
                  )}
                </small>
              </span>
              <div className="style-cards">
                {STYLES.map((item) => {
                  const pcOnly = touch && PC_ONLY.includes(item.key)
                  return (
                    <label
                      key={item.key}
                      className="style-card"
                      data-style-card={item.key}
                      data-pc-only={pcOnly || undefined}
                    >
                      <input
                        type="radio"
                        name="style"
                        value={item.key}
                        disabled={pcOnly}
                        checked={styleOf(settings.style) === item.key}
                        onChange={() => pickStyle(item.key)}
                      />
                      <span className="style-preview" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="style-card-text">
                        <strong>{t(...item.name)}</strong>
                        <small>
                          {pcOnly ? t('Только на компьютере', 'Computer only') : t(...item.about)}
                        </small>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <label className="setting-row">
              <span>
                {t('Тема', 'Theme')}
                <small>
                  {t('Светло, темно или как на устройстве', 'Light, dark, or your device setting')}
                </small>
              </span>
              <Select
                disabled={busy}
                value={settings.theme}
                onChange={(theme) => update({ settings: { theme } })}
                options={[
                  { value: 'light', label: t('Светлая', 'Light') },
                  { value: 'dark', label: t('Тёмная', 'Dark') },
                  { value: 'system', label: t('Системная', 'System') },
                ]}
              />
            </label>
            <fieldset className="setting-row accent-row">
              <legend className="sr-only">{t('Цвет акцента', 'Accent colour')}</legend>
              <span aria-hidden="true">
                {t('Цвет акцента', 'Accent colour')}
                <small>
                  {t('Кнопки, отметки и выделение', 'Buttons, checkmarks and highlights')}
                </small>
              </span>
              <div className="accent-swatches">
                {ACCENTS.map(([key, ru, en]) => (
                  <label key={key} className="accent-swatch" data-accent={key} title={t(ru, en)}>
                    <input
                      type="radio"
                      name="accent"
                      value={key}
                      checked={(settings.accent || 'graphite') === key}
                      onChange={() => pickAccent(key)}
                      aria-label={t(ru, en)}
                    />
                    <span className="accent-dot" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="setting-row">
              <span>{t('Язык', 'Language')}</span>
              <Select
                value={settings.language}
                disabled={busy}
                onChange={(language) => update({ settings: { language } })}
                options={[
                  { value: 'ru', label: 'Русский' },
                  { value: 'en', label: 'English' },
                ]}
              />
            </label>
            <label className="setting-row">
              <span>
                {t('Часовой пояс', 'Time zone')}
                <small>{t('Для дат и напоминаний', 'Used for dates and reminders')}</small>
              </span>
              <Select
                disabled={busy}
                value={settings.timezone}
                onChange={(timezone) => update({ settings: { timezone } })}
                options={zones.map((zone) => ({ value: zone, label: zone }))}
              />
            </label>
            <label className="setting-row">
              <span>
                {t('Анимации', 'Animations')}
                <small>{t('Плавные переходы и эффекты', 'Smooth transitions and effects')}</small>
              </span>
              <input
                type="checkbox"
                checked={settings.animations}
                disabled={busy}
                onChange={(e) => update({ settings: { animations: e.target.checked } })}
              />
            </label>
            <label className="setting-row">
              <span>
                {t('Уменьшить прозрачность', 'Reduce transparency')}
                <small>{t('Непрозрачные панели и меню', 'Solid panels and menus')}</small>
              </span>
              <input
                type="checkbox"
                checked={settings.reduce_transparency}
                disabled={busy}
                onChange={(e) => update({ settings: { reduce_transparency: e.target.checked } })}
              />
            </label>
            <label className="setting-row">
              <span>
                {t('Задания дня', 'Daily quests')}
                <small>
                  {t(
                    'Chronicle сам добавляет три случайных задания в день',
                    'Chronicle adds three random quests a day',
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.daily_quests}
                disabled={busy}
                onChange={async (e) => {
                  await update({ settings: { daily_quests: e.target.checked } })
                  reloadTasks()
                }}
              />
            </label>
            <QuickSpaces
              t={t}
              busy={busy}
              value={settings.quick_spaces}
              onChange={(quick_spaces) => update({ settings: { quick_spaces } })}
            />
          </section>
        </div>
        <div className="settings-column">
          <NotificationsPanel t={t} />
          <section className="panel glass settings-panel">
            <h2>Telegram</h2>
            <span className={`status-badge ${profile.telegram.connected ? 'connected' : ''}`}>
              {profile.telegram.connected
                ? t('Подключён', 'Connected')
                : t('Не подключён', 'Not connected')}
            </span>
            <p>
              {t(
                'Напоминания о задачах там, где вам удобно. Подключение подтверждается после перехода к боту.',
                'Task reminders where they work for you. The connection is confirmed after linking through the bot.',
              )}
            </p>
            {profile.telegram.connected ? (
              <>
                <label className="setting-row">
                  <span>{t('За час до срока', 'One hour before')}</span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={profile.telegram.reminders_1h}
                    onChange={(e) => telegram('PATCH', { reminders_1h: e.target.checked })}
                  />
                </label>
                <label className="setting-row">
                  <span>{t('За день до срока', 'One day before')}</span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={profile.telegram.reminders_1d}
                    onChange={(e) => telegram('PATCH', { reminders_1d: e.target.checked })}
                  />
                </label>
                <div className="settings-actions">
                  <Button disabled={busy} onClick={() => telegram('DELETE')}>
                    {t('Отключить Telegram', 'Disconnect Telegram')}
                  </Button>
                </div>
              </>
            ) : profile.telegram.configured ? (
              <div className="stack">
                <Button disabled={busy} onClick={() => telegram('POST')}>
                  {t('Создать ссылку подключения', 'Create connection link')}
                </Button>
                {telegramLink && (
                  <>
                    <a
                      href={telegramLink.url}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-primary"
                    >
                      {t('Подключить в Telegram', 'Connect in Telegram')}
                      <Icon name="arrow" size={16} />
                    </a>
                    <small className="muted">
                      {t(
                        'Ссылка одноразовая и действует 10 минут. После привязки проверьте состояние.',
                        'The link is single-use and expires in 10 minutes. Check status after linking.',
                      )}
                    </small>
                    <Button onClick={refreshProfile}>
                      {t('Проверить подключение', 'Check connection')}
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <p>
                {t(
                  'Подключение станет доступно, когда владелец сервиса настроит Telegram-бота.',
                  'Connecting will be available once the service owner configures the Telegram bot.',
                )}
              </p>
            )}
          </section>
          <AIAppsPanel key={'apps' + appsKey} t={t} />
          <ChatGPTPanel key={'gpt' + appsKey} t={t} />
          <AiKeyPanel t={t} />
          <section className="panel settings-panel">
            <h2>{t('Вход и безопасность', 'Sign-in & security')}</h2>
            <div className="setting-row">
              <span>
                Google<small>{user.email}</small>
              </span>
              <Icon name="shield" />
            </div>
            <p>
              {t(
                'Вы входите через Google. Адрес электронной почты управляется вашим Google-аккаунтом.',
                'You sign in with Google. Your email address is managed by your Google account.',
              )}
            </p>
            <Button disabled={busy} onClick={() => openConfirm('sessions')}>
              {t('Завершить другие сеансы', 'Sign out other sessions')}
            </Button>
          </section>
          <section className="panel settings-panel">
            <h2>{t('Ваши данные', 'Your data')}</h2>
            <p>
              {t(
                'Экспортируйте задачи, заметки, привычки, челленджи и настройки в JSON.',
                'Export your tasks, notes, habits, challenges, and settings as JSON.',
              )}
            </p>
            <Button disabled={busy} onClick={exportData}>
              <Icon name="download" />
              {t('Скачать данные', 'Download data')}
            </Button>
            <div className="setting-row" />
            <p>
              {t(
                'Удаление аккаунта необратимо. Все ваши данные будут удалены.',
                'Account deletion is permanent. All your data will be deleted.',
              )}
            </p>
            <Button variant="danger" disabled={busy} onClick={() => openConfirm('account')}>
              {t('Удалить аккаунт', 'Delete account')}
            </Button>
          </section>
        </div>
      </div>
      <Dialog
        open={!!confirm}
        title={
          confirm === 'account'
            ? t('Удаление аккаунта', 'Delete account')
            : confirm === 'sessions'
              ? t('Завершить другие сеансы?', 'Sign out other sessions?')
              : t('Выйти из Chronicle?', 'Sign out of Chronicle?')
        }
        onClose={() => !busy && setConfirm(null)}
      >
        <div className="stack">
          <p>
            {confirm === 'account'
              ? t(
                  'Введите DELETE. Перед удалением может потребоваться повторный вход через Google.',
                  'Type DELETE. You may need to sign in with Google again before deleting.',
                )
              : confirm === 'sessions'
                ? t(
                    'Этот сеанс останется активным. Остальные устройства потребуют повторного входа, напоминания на них перестанут приходить.',
                    'This session will stay active. Your other devices will require sign-in again, and reminders will stop on them.',
                  )
                : t(
                    'Приватные кэши и несинхронизированные черновики на этом устройстве будут очищены, напоминания на нём перестанут приходить. Убедитесь, что заметки сохранены.',
                    'Private caches and unsynced drafts on this device will be cleared, and reminders will stop here. Make sure your notes have been saved.',
                  )}
          </p>
          {confirm === 'sessions' && (
            <label className="ai-check">
              <input
                type="checkbox"
                checked={dropApps}
                onChange={(e) => setDropApps(e.target.checked)}
              />
              <span>
                {t(
                  'Отключить и все ИИ-приложения с ключами. Отметьте, если в аккаунт мог зайти чужой: потом их нужно подключить заново, и синхронизацию на компьютере тоже',
                  'Disconnect all AI apps and keys too. Tick this if someone else may have been in your account: you will have to connect them again, the sync on your computer included',
                )}
              </span>
            </label>
          )}
          {confirm === 'account' && (
            <label className="field">
              {t('Подтверждение', 'Confirmation')}
              <Input
                value={confirmation}
                autoComplete="off"
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder="DELETE"
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {reauth && (
            <Button
              onClick={() =>
                signIn(
                  'google',
                  { callbackUrl: '/app/profile' },
                  { prompt: 'select_account consent' },
                )
              }
            >
              {t('Подтвердить через Google', 'Verify with Google')}
            </Button>
          )}
          <div className="dialog-actions">
            <Button disabled={busy} onClick={() => setConfirm(null)}>
              {t('Отмена', 'Cancel')}
            </Button>
            <Button
              variant={confirm === 'account' ? 'danger' : 'primary'}
              disabled={busy || (confirm === 'account' && confirmation !== 'DELETE')}
              onClick={securityAction}
            >
              {busy
                ? t('Подождите…', 'Please wait…')
                : confirm === 'account'
                  ? t('Удалить навсегда', 'Delete permanently')
                  : t('Подтвердить', 'Confirm')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

/** Ready prompts: the user pastes one into an AI agent and the agent connects itself. */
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

function AIAppsPanel({ t }) {
  const [apps, setApps] = useState(null),
    [copied, setCopied] = useState(''),
    [busy, setBusy] = useState(false),
    [keyForm, setKeyForm] = useState(false),
    [keyName, setKeyName] = useState(''),
    [readOnly, setReadOnly] = useState(false),
    [computer, setComputer] = useState(false),
    [sections, setSections] = useState(DEFAULT_SECTIONS),
    // the connection being changed: { id, sections, computer }
    [editing, setEditing] = useState(null),
    [made, setMade] = useState(null),
    [error, setError] = useState(''),
    [origin, setOrigin] = useState('')
  const url = origin + '/api/mcp'
  const load = () =>
    api('/api/profile/ai-apps')
      .then(setApps)
      .catch(() => setApps([]))
  useEffect(() => {
    setOrigin(window.location.origin)
    load()
  }, [])
  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      setError(
        t(
          'Не получилось скопировать, выделите текст вручную',
          'Could not copy, select the text manually',
        ),
      )
    }
  }
  async function makeKey() {
    setBusy(true)
    setError('')
    try {
      const r = await api('/api/profile/ai-apps', {
        method: 'POST',
        body: {
          name: keyName || t('ИИ-агент', 'AI agent'),
          read_only: readOnly,
          computer: computer && !readOnly,
          sections,
        },
      })
      setMade({ ...r, prompt: agentPrompt(url, r.key) })
      setKeyForm(false)
      await load()
    } catch (err) {
      setError(
        err?.code === 'LIMIT_REACHED'
          ? t('Слишком много ключей: отключите ненужные', 'Too many keys: disconnect unused ones')
          : t('Не удалось создать ключ', 'Could not create a key'),
      )
    } finally {
      setBusy(false)
    }
  }
  async function saveSections() {
    setBusy(true)
    setError('')
    try {
      setApps(await api('/api/profile/ai-apps', { method: 'PATCH', body: editing }))
      setEditing(null)
    } catch {
      setError(t('Не удалось сохранить доступ', 'Could not save the access'))
    } finally {
      setBusy(false)
    }
  }
  async function revoke(id) {
    setBusy(true)
    try {
      await api('/api/profile/ai-apps?id=' + encodeURIComponent(id), { method: 'DELETE' })
      await load()
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel glass settings-panel ai-apps">
      <h2>{t('ИИ-приложения', 'AI apps')}</h2>
      <p>
        {t(
          'Скопируйте промпт и вставьте своему ИИ-агенту (Claude Code, Codex и др.): он подключит Chronicle сам. Какие разделы ему видны, выбираете вы: дневник и личная папка me сначала закрыты.',
          'Copy a prompt and paste it to your AI agent (Claude Code, Codex…): it connects Chronicle by itself. You choose the sections it sees: the diary and the personal folder me start closed.',
        )}
      </p>
      <div className="ai-choices">
        <div className="ai-choice">
          <strong>{t('Промпт', 'Prompt')}</strong>
          <small>
            {t(
              'Безопасно: один раз нажмёте «Разрешить» в браузере',
              'Safe: you click “Allow” once in the browser',
            )}
          </small>
          <Button variant="primary" onClick={() => copy(agentPrompt(url), 'safe')}>
            {copied === 'safe'
              ? t('Скопировано', 'Copied')
              : t('Скопировать промпт', 'Copy prompt')}
          </Button>
        </div>
        <div className="ai-choice">
          <strong>{t('Промпт с ключом', 'Prompt with a key')}</strong>
          <small>
            {t(
              'Без кликов: ключ уже внутри. Не показывайте этот промпт другим',
              'No clicks: the key is inside. Do not share this prompt',
            )}
          </small>
          <Button
            onClick={() => {
              setKeyForm((v) => !v)
              setMade(null)
            }}
          >
            {t('Создать ключ', 'Create a key')}
          </Button>
        </div>
      </div>
      {keyForm && (
        <div className="ai-key-form">
          <label>
            {t('Для кого ключ', 'Key name')}
            <input
              className="input"
              value={keyName}
              maxLength={80}
              placeholder={t('например, Codex на ноутбуке', 'e.g. Codex on my laptop')}
              onChange={(e) => setKeyName(e.target.value)}
            />
          </label>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(e) => setReadOnly(e.target.checked)}
            />
            {t(
              'Только чтение (агент ничего не сможет изменить)',
              'Read only (the agent cannot change anything)',
            )}
          </label>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={computer && !readOnly}
              disabled={readOnly}
              onChange={(e) => {
                setComputer(e.target.checked)
                // the sync script keeps these files whole, the personal folder too
                setSections(e.target.checked ? SECTIONS : DEFAULT_SECTIONS)
              }}
            />
            {t(
              'Ключ для моего компьютера (может менять CLAUDE.md и «Мозг»)',
              'Key for my own computer (can change CLAUDE.md and Brain)',
            )}
          </label>
          <SectionChecks
            value={sections}
            onChange={setSections}
            legend={t('Какие разделы откроет ключ', 'Sections this key opens')}
            language={t(0, 1)}
          />
          <Button variant="primary" disabled={busy || !sections.length} onClick={makeKey}>
            {t('Создать и показать промпт', 'Create and show the prompt')}
          </Button>
        </div>
      )}
      {made && (
        <div className="ai-made">
          <p className="ai-warning">
            {t(
              'Промпт с ключом показывается один раз. Скопируйте его сейчас. Ключ действует год, отключить можно ниже.',
              'The prompt with the key is shown once. Copy it now. The key lasts a year; disconnect it below any time.',
            )}
          </p>
          <textarea
            className="input settings-prompt"
            readOnly
            rows={8}
            value={made.prompt}
            aria-label={t('Промпт с ключом', 'Prompt with a key')}
            onFocus={(e) => e.target.select()}
          />
          <div className="settings-actions">
            <Button variant="primary" onClick={() => copy(made.prompt, 'key')}>
              {copied === 'key'
                ? t('Скопировано', 'Copied')
                : t('Скопировать промпт с ключом', 'Copy prompt with key')}
            </Button>
            <Button onClick={() => setMade(null)}>{t('Готово', 'Done')}</Button>
          </div>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <details className="settings-help">
        <summary>
          {t('Подключить вручную (ChatGPT, Claude.ai)', 'Connect manually (ChatGPT, Claude.ai)')}
        </summary>
        <div className="ai-url">
          <code aria-label={t('Адрес MCP-сервера', 'MCP server address')}>{url}</code>
          <Button onClick={() => copy(url, 'url')}>
            {copied === 'url' ? t('Скопировано', 'Copied') : t('Копировать', 'Copy')}
          </Button>
        </div>
        <p className="muted">
          {t(
            'Вставьте адрес как новый коннектор (MCP) в настройках приложения и нажмите «Разрешить» на странице Chronicle.',
            'Add the address as a new connector (MCP) in the app settings and click “Allow” on the Chronicle page.',
          )}
        </p>
      </details>
      <h3 className="ai-apps-title">{t('Подключены', 'Connected')}</h3>
      {apps === null ? (
        <p className="muted">{t('Загрузка…', 'Loading…')}</p>
      ) : apps.length ? (
        <ul className="ai-apps-list">
          {apps.map((a) => (
            <li key={a.grant_id}>
              <span>
                <strong>
                  {a.client_name}
                  {a.read_only && <em className="ai-badge">{t('чтение', 'read')}</em>}
                  {a.computer && (
                    <em className="ai-badge">{t('CLAUDE.md и «Мозг»', 'CLAUDE.md and Brain')}</em>
                  )}
                </strong>
                <small>
                  {a.last_used_at
                    ? t('Был активен ', 'Last used ') + new Date(a.last_used_at).toLocaleString()
                    : t('Ещё не использовался', 'Not used yet')}
                </small>
                <small>
                  {t('Видит: ', 'Sees: ')}
                  {sectionsText(a.sections, t(0, 1))}
                </small>
              </span>
              <span className="ai-app-actions">
                <Button
                  disabled={busy}
                  aria-expanded={editing?.id === a.grant_id}
                  onClick={() =>
                    setEditing(
                      editing?.id === a.grant_id
                        ? null
                        : { id: a.grant_id, sections: a.sections, computer: Boolean(a.computer) },
                    )
                  }
                >
                  {t('Доступ', 'Access')}
                </Button>
                <Button disabled={busy} onClick={() => revoke(a.grant_id)}>
                  {t('Отключить', 'Disconnect')}
                </Button>
              </span>
              {editing?.id === a.grant_id && (
                <div className="ai-app-edit">
                  <SectionChecks
                    value={editing.sections}
                    onChange={(next) => setEditing({ ...editing, sections: next })}
                    legend={t('Что видно этому подключению', 'What this connection sees')}
                    language={t(0, 1)}
                  />
                  {!a.read_only && (
                    <label className="ai-check">
                      <input
                        type="checkbox"
                        checked={editing.computer}
                        onChange={(e) => setEditing({ ...editing, computer: e.target.checked })}
                      />
                      {t(
                        'Может менять CLAUDE.md и «Мозг» (нужно только вашему компьютеру)',
                        'Can change CLAUDE.md and Brain (only your own computer needs it)',
                      )}
                    </label>
                  )}
                  <Button variant="primary" disabled={busy} onClick={saveSections}>
                    {t('Сохранить доступ', 'Save access')}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('Пока ничего не подключено', 'Nothing connected yet')}</p>
      )}
    </section>
  )
}

function ChatGPTPanel({ t }) {
  const [state, setState] = useState(null),
    [link, setLink] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function call(method) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/profile/chatgpt', { method })
      if (method === 'POST') setLink(result)
      else {
        setLink(null)
        setState(result)
      }
    } catch {
      setError(
        t('Не удалось обновить подключение ChatGPT.', 'Could not update the ChatGPT connection.'),
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    api('/api/profile/chatgpt')
      .then(setState)
      .catch(() => setState({ connected: false }))
  }, [])
  return (
    <section className="panel glass settings-panel">
      <h2>{t('ChatGPT (старый способ, по коду)', 'ChatGPT (legacy, link code)')}</h2>
      <span className={`status-badge ${state?.connected ? 'connected' : ''}`}>
        {state?.connected ? t('Подключён', 'Connected') : t('Не подключён', 'Not connected')}
      </span>
      <p>
        {t(
          'Плагин Chronicle в ChatGPT получает доступ к задачам и заметкам только после привязки одноразовым кодом.',
          'The Chronicle plugin in ChatGPT can reach your tasks and notes only after you link it with a one-time code.',
        )}
      </p>
      {state?.connected ? (
        <>
          <div className="setting-row">
            <span>
              {t('Аккаунт ChatGPT', 'ChatGPT account')}
              <small>{state.email}</small>
            </span>
          </div>
          <div className="settings-actions">
            <Button disabled={busy} onClick={() => call('DELETE')}>
              {t('Отключить ChatGPT', 'Disconnect ChatGPT')}
            </Button>
          </div>
        </>
      ) : (
        <div className="stack">
          <Button disabled={busy || !state} onClick={() => call('POST')}>
            {t('Получить код привязки', 'Get a link code')}
          </Button>
          {link && (
            <>
              <code className="link-code" aria-label={t('Код привязки', 'Link code')}>
                {link.code}
              </code>
              <small className="muted">
                {t(
                  'Скажите ChatGPT: «Подключи Chronicle, код …». Код одноразовый и действует 10 минут.',
                  'Tell ChatGPT: “Connect Chronicle, code …”. The code is single-use and expires in 10 minutes.',
                )}
              </small>
              <Button onClick={() => call('GET')}>
                {t('Проверить подключение', 'Check connection')}
              </Button>
            </>
          )}
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  )
}

const QUICK_MAX = 6
/** Which spaces the corner button fans out; the rest wait under "All". */
function QuickSpaces({ t, busy, value, onChange }) {
  const chosen = Array.isArray(value) && value.length ? value : MOBILE_KEYS
  const toggle = (key) => {
    if (chosen.includes(key)) {
      if (chosen.length > 1) onChange(chosen.filter((k) => k !== key))
    } else if (chosen.length < QUICK_MAX) onChange([...chosen, key])
  }
  return (
    <fieldset className="setting-row quick-spaces-row">
      <legend className="sr-only">{t('Быстрое меню', 'Quick menu')}</legend>
      <span aria-hidden="true">
        {t('Быстрое меню', 'Quick menu')}
        <small>
          {t(
            `Разделы круглой кнопки в углу, до ${QUICK_MAX}. Остальные во вкладке «Все»`,
            `Spaces on the corner button, up to ${QUICK_MAX}. The rest live under "All"`,
          )}
        </small>
      </span>
      <div className="quick-spaces">
        {SITES.map((site) => {
          const on = chosen.includes(site.key),
            full = !on && chosen.length >= QUICK_MAX,
            last = on && chosen.length === 1
          return (
            <label key={site.key} className={`quick-space${on ? ' on' : ''}`}>
              <input
                type="checkbox"
                checked={on}
                disabled={busy || full || last}
                onChange={() => toggle(site.key)}
              />
              <Icon name={site.icon} size={16} />
              <span>{t(...site.name)}</span>
            </label>
          )
        })}
      </div>
      <small className="quick-spaces-count" aria-live="polite">
        {chosen.length} / {QUICK_MAX}
      </small>
    </fieldset>
  )
}
