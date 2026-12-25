'use client'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import { Button, Dialog, EmptyState, Input } from '../ui'

const TEAM_FILE = 'team.md'

export default function BrainFiles({ data, reload }) {
  const { t, language, notify } = useApp(),
    // file: what is open; draft: its text on screen
    [file, setFile] = useState(null),
    [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [creating, setCreating] = useState(false),
    [deleting, setDeleting] = useState(false),
    [path, setPath] = useState(''),
    opening = useRef(0)
  const dirty = Boolean(file) && draft !== file.content,
    generated = file?.path === TEAM_FILE

  const when = (value) =>
    new Date(value).toLocaleString(language === 'ru' ? 'ru-RU' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  const failed = (error) =>
    notify(
      error.code === 'VERSION_CONFLICT'
        ? t(
            'Файл уже изменён на другом устройстве. Скопируй свой текст и открой файл заново',
            'The file changed on another device. Copy your text and open the file again',
          )
        : error.code === 'VALIDATION_ERROR'
          ? t(
              'Проверь имя: буквы, цифры, папки через /, в конце .md, .txt или .json',
              'Check the name: letters, digits, folders with /, ending in .md, .txt or .json',
            )
          : t('Не получилось, попробуй ещё раз', 'That did not work, try again'),
      'error',
    )

  async function open(id) {
    if (
      dirty &&
      !confirm(t('Есть несохранённые правки. Закрыть без них?', 'Discard unsaved changes?'))
    )
      return
    const current = ++opening.current
    try {
      const next = await api('/api/brain/files/' + id)
      if (current !== opening.current) return
      setFile(next)
      setDraft(next.content)
    } catch (error) {
      failed(error)
    }
  }
  async function save() {
    setBusy(true)
    const content = draft
    try {
      const saved = await api('/api/brain/files', {
        method: 'PUT',
        body: { path: file.path, content, base_version: file.version, device: 'Chronicle' },
      })
      setFile({ ...saved, content })
      notify(t('Сохранено, устройства подтянут сами', 'Saved, devices will pick it up'))
      await reload()
    } catch (error) {
      failed(error)
    } finally {
      setBusy(false)
    }
  }
  async function create(event) {
    event.preventDefault()
    setBusy(true)
    const name = /\.(md|txt|json)$/.test(path.trim()) ? path.trim() : path.trim() + '.md'
    try {
      if (data.files.some((item) => item.path.toLowerCase() === name.toLowerCase())) {
        notify(t('Такой файл уже есть', 'This file already exists'), 'error')
        return
      }
      const created = await api('/api/brain/files', {
        method: 'PUT',
        body: { path: name, content: '', base_version: 0, device: 'Chronicle' },
      })
      setCreating(false)
      setPath('')
      await reload()
      await open(created.id)
    } catch (error) {
      failed(error)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    setBusy(true)
    try {
      await api(`/api/brain/files/${file.id}?version=${file.version}`, { method: 'DELETE' })
      setDeleting(false)
      setFile(null)
      setDraft('')
      await reload()
    } catch (error) {
      failed(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className={`brain-files ${file ? 'has-file' : ''}`}>
        <nav className="brain-list" aria-label={t('Файлы', 'Files')}>
          <Button onClick={() => setCreating(true)}>
            <Icon name="plus" />
            {t('Новый файл', 'New file')}
          </Button>
          {data.claude_md && (
            <Link className="brain-row" href={`/app/notes?note=${data.claude_md.id}`}>
              <Icon name="notes" size={18} />
              <strong>CLAUDE.md</strong>
              <span>
                {t('в Заметках', 'in Notes')} · v{data.claude_md.version}
              </span>
            </Link>
          )}
          {data.files.map((item) => (
            <button
              key={item.id}
              type="button"
              className="brain-row"
              aria-current={file?.id === item.id || undefined}
              onClick={() => open(item.id)}
            >
              <Icon name={item.path === TEAM_FILE ? 'graph' : 'file'} size={18} />
              <strong>{item.path}</strong>
              <span>
                {item.updated_by ? item.updated_by + ' · ' : ''}
                {when(item.updated_at)}
              </span>
            </button>
          ))}
        </nav>
        {file ? (
          <section className="brain-editor" aria-label={file.path}>
            <header>
              <Button
                variant="ghost"
                className="brain-back"
                onClick={() => {
                  if (!dirty || confirm(t('Закрыть без сохранения?', 'Close without saving?')))
                    setFile(null)
                }}
                aria-label={t('К списку', 'Back to the list')}
              >
                <Icon name="close" />
              </Button>
              <h2>{file.path}</h2>
              <span className="brain-version">v{file.version}</span>
              {!generated && (
                <>
                  <Button
                    variant="ghost"
                    onClick={() => setDeleting(true)}
                    aria-label={t('Удалить файл', 'Delete file')}
                  >
                    <Icon name="trash" />
                  </Button>
                  <Button variant="primary" onClick={save} disabled={!dirty || busy}>
                    {t('Сохранить', 'Save')}
                  </Button>
                </>
              )}
            </header>
            {generated && (
              <p className="brain-hint">
                {t(
                  'Этот файл собирается сам из схемы на вкладке «Агенты»',
                  'This file is made from the scheme on the Agents tab',
                )}
              </p>
            )}
            <textarea
              className="input"
              value={draft}
              readOnly={generated}
              maxLength={100000}
              spellCheck={false}
              aria-label={t('Текст файла', 'File text')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') {
                  event.preventDefault()
                  if (dirty && !busy && !generated) save()
                }
              }}
            />
          </section>
        ) : (
          <div className="brain-empty">
            <EmptyState
              icon="brain"
              title={t('Выбери файл', 'Pick a file')}
              description={t(
                'На компьютерах эти файлы лежат в папке ~/.claude/brain',
                'On your computers these files live in ~/.claude/brain',
              )}
            />
          </div>
        )}
      </div>
      <Dialog
        open={creating}
        title={t('Новый файл', 'New file')}
        onClose={() => setCreating(false)}
      >
        <form className="brain-form" onSubmit={create}>
          <label className="field">
            {t('Имя', 'Name')}
            <Input
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder="web/libraries.md"
              maxLength={157}
              required
              autoFocus
            />
            <small>
              {t(
                'Папки через /. Пароли и ключи сюда не клади',
                'Use / for folders. Do not keep passwords or keys here',
              )}
            </small>
          </label>
          <Button variant="primary" type="submit" disabled={busy || !path.trim()}>
            {t('Создать', 'Create')}
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={deleting}
        title={t('Удалить файл?', 'Delete the file?')}
        onClose={() => setDeleting(false)}
      >
        <div className="brain-form">
          <p>
            {t(
              'Он удалится на всех устройствах при следующей синхронизации',
              'It will be removed from every device at the next sync',
            )}
          </p>
          <Button variant="danger" onClick={remove} disabled={busy}>
            {t('Удалить', 'Delete')}
          </Button>
        </div>
      </Dialog>
    </>
  )
}
