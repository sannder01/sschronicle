'use client'
import { Button, Dialog } from '../ui'

/** Says exactly what becomes public before anything is published. */
export default function PublishDialog({ open, onClose, onConfirm, busy, t, userName }) {
  return (
    <Dialog
      open={open}
      title={t('Опубликовать эксперимент?', 'Publish this experiment?')}
      onClose={busy ? undefined : onClose}
    >
      <div className="lab-publish">
        <p>
          {t(
            'Его смогут прочитать все — по ссылке и в публичной ленте экспериментов. Будет видно:',
            'Anyone will be able to read it, by link and in the public feed. Visible:',
          )}
        </p>
        <ul>
          <li>{t('название, лид, итог и теги', 'title, lead, result and tags')}</li>
          <li>{t('текст, код и картинки', 'text, code and images')}</li>
          <li>
            {t('ваше имя', 'your name')}: «{userName || t('Автор', 'Author')}»
          </li>
        </ul>
        <p className="muted">
          {t(
            'Снять с публикации можно в любой момент, ссылка при этом сохранится.',
            'You can unpublish at any time; the link stays the same.',
          )}
        </p>
        <div className="lab-dialog-actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('Отмена', 'Cancel')}
          </Button>
          <Button variant="primary" onClick={onConfirm} disabled={busy}>
            {busy ? t('Публикуем…', 'Publishing…') : t('Опубликовать', 'Publish')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
