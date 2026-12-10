'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import { Button, Dialog, ErrorState, LoadingState } from '../ui'
import Icon from '../Icon'
import { ArticleView } from './shared'
import PublishDialog from './PublishDialog'
import './lab.css'

/** Your experiment as readers will see it, with the owner's actions on top. */
export default function ExperimentView({ id }) {
  const { t, language, notify, user } = useApp(),
    router = useRouter(),
    [item, setItem] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [dialog, setDialog] = useState(null)

  const load = () => {
    setError(null)
    api(`/api/experiments/${id}`).then(setItem).catch(setError)
  }
  useEffect(load, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function setStatus(status) {
    setBusy(true)
    try {
      const saved = await api(`/api/experiments/${id}`, {
        method: 'PATCH',
        body: { version: item.version, status },
      })
      setItem(saved)
      setDialog(null)
      notify(
        status === 'published'
          ? t('Опубликовано, ссылка готова', 'Published, the link is ready')
          : t('Снято с публикации', 'Unpublished'),
      )
    } catch (cause) {
      if (cause.status === 409 && cause.data?.current) setItem(cause.data.current)
      notify(
        cause.code === 'EMPTY_EXPERIMENT'
          ? t(
              'Для публикации нужны название и текст',
              'A title and some text are needed to publish',
            )
          : cause.status === 409
            ? t(
                'Эксперимент изменился в другом окне, проверьте и повторите',
                'It changed in another window, check and try again',
              )
            : t('Не удалось сохранить', 'Could not save'),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api(`/api/experiments/${id}`, { method: 'DELETE' })
      notify(t('Эксперимент удалён', 'Experiment deleted'))
      router.replace('/app/lab')
    } catch {
      notify(t('Не удалось удалить', 'Could not delete'), 'error')
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/lab/${item.slug}`)
      notify(t('Ссылка скопирована', 'Link copied'))
    } catch {
      notify(t('Не удалось скопировать ссылку', 'Could not copy the link'), 'error')
    }
  }

  if (error)
    return error.status === 404 ? (
      <div className="lab-missing">
        <h1>{t('Эксперимент не найден', 'Experiment not found')}</h1>
        <Link className="button button-secondary" href="/app/lab">
          {t('Ко всем экспериментам', 'All experiments')}
        </Link>
      </div>
    ) : (
      <ErrorState error={error} onRetry={load} t={t} />
    )
  if (!item) return <LoadingState />

  const published = item.status === 'published'
  return (
    <div className="lab lab-reading">
      <Link className="lab-back" href="/app/lab">
        <Icon name="back" size={16} />
        {t('Эксперименты', 'Experiments')}
      </Link>
      <ArticleView
        item={{
          ...item,
          author: { name: user?.name, avatar_id: user?.avatar_id, image: user?.image },
        }}
        t={t}
        language={language}
        tagHref={(tag) => `/app/lab?tag=${encodeURIComponent(tag)}`}
      >
        <div className="lab-owner-bar">
          <span className={`lab-status lab-status--${item.status}`}>
            {published
              ? t('Опубликован', 'Published')
              : t('Черновик — видите только вы', 'Draft — only you can see it')}
          </span>
          <div className="lab-owner-actions">
            <Link className="button button-secondary" href={`/app/lab/${id}/edit`}>
              <Icon name="edit" size={16} />
              {t('Редактировать', 'Edit')}
            </Link>
            {published ? (
              <>
                <Button variant="secondary" onClick={copyLink}>
                  <Icon name="link" size={16} />
                  {t('Ссылка', 'Link')}
                </Button>
                <Button variant="secondary" onClick={() => setStatus('draft')} disabled={busy}>
                  {t('Снять с публикации', 'Unpublish')}
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={() => setDialog('publish')} disabled={busy}>
                <Icon name="globe" size={16} />
                {t('Опубликовать', 'Publish')}
              </Button>
            )}
            <Button
              variant="ghost"
              className="lab-delete"
              onClick={() => setDialog('delete')}
              aria-label={t('Удалить эксперимент', 'Delete experiment')}
            >
              <Icon name="trash" size={17} />
            </Button>
          </div>
        </div>
      </ArticleView>
      <PublishDialog
        open={dialog === 'publish'}
        onClose={() => setDialog(null)}
        onConfirm={() => setStatus('published')}
        busy={busy}
        t={t}
        userName={user?.name}
      />
      <Dialog
        open={dialog === 'delete'}
        title={t('Удалить эксперимент?', 'Delete this experiment?')}
        onClose={busy ? undefined : () => setDialog(null)}
      >
        <div className="lab-publish">
          <p>
            {t(
              'Текст, картинки и публичная ссылка удалятся навсегда',
              'The text, images and public link will be gone for good',
            )}
          </p>
          <p className="muted">
            {t(
              'Чтобы только скрыть запись, снимите её с публикации',
              'To just hide it, unpublish instead',
            )}
          </p>
          <div className="lab-dialog-actions">
            <Button variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
              {t('Отмена', 'Cancel')}
            </Button>
            <Button variant="danger" onClick={remove} disabled={busy}>
              {t('Удалить', 'Delete')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
