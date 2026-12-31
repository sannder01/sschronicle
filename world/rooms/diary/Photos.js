'use client'
// Photos of the day, glued to the page with corners.
import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '@/lib/diary/format.mjs'
import { PHOTO_TYPES, prepareDiaryPhoto } from '@/lib/diary/photos.mjs'
import { hash } from '../../engine/math'
import { sound } from '../../ui/sound'
import { Button, Icon, useHaze } from '../../ui/things'
import { useWorld } from '../../ui/context'

export function Photos({ photos, onChange, editable }) {
  const { t, say } = useWorld()
  const files = useRef(null)
  const [busy, setBusy] = useState(false)
  const [seen, setSeen] = useState(null)
  const latest = useRef(photos)
  latest.current = photos

  const add = async (list) => {
    if (busy || !list.length) return
    if (list.length > LIMITS.photos - photos.length) {
      say({ text: t('На странице можно сохранить до 6 фотографий. Выберите меньше файлов.', 'You can save up to 6 photos per page. Select fewer files.'), tone: 'bad' })
      return
    }
    setBusy(true)
    const why = {
      PHOTO_TYPE: t('поддерживаются JPEG, PNG и WebP', 'use JPEG, PNG or WebP'),
      PHOTO_SIZE: t('файл слишком большой (до 20 МБ и 40 мегапикселей)', 'image is too large (up to 20 MB and 40 megapixels)'),
    }
    const bad = []
    for (const file of list) {
      try {
        const photo = await prepareDiaryPhoto(file)
        onChange([...latest.current, photo])
        latest.current = [...latest.current, photo]
        sound.play('paper')
      } catch (error) {
        bad.push(`${file.name}: ${why[error.message] ?? t('не удалось прочитать изображение', 'could not read this image')}`)
      }
    }
    if (bad.length) say({ text: bad.join('; '), tone: 'bad', ms: 9000 })
    setBusy(false)
  }

  return (
    <section
      className="photos"
      aria-label={t('Фотографии дня', 'Photos of the day')}
      data-count={photos.length}
      onDragOver={(e) => editable && e.preventDefault()}
      onDrop={(e) => {
        if (!editable) return
        e.preventDefault()
        add([...e.dataTransfer.files])
      }}
    >
      {photos.map((p, i) => (
        <figure key={p.id} style={{ '--tilt': `${((hash(p.id) % 100) / 100 - 0.5) * 7}deg`, aspectRatio: `${Math.max(0.72, Math.min(1.5, p.width / p.height))}` }}>
          <button type="button" onClick={() => setSeen(i)} aria-label={t(`Открыть фото ${i + 1}`, `Open photo ${i + 1}`)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- it is kept inside the page */}
            <img src={p.src} alt={p.name} draggable={false} />
          </button>
          {editable && <Button tone="quiet" icon="close" label={t(`Удалить фото ${i + 1}`, `Delete photo ${i + 1}`)} onClick={() => onChange(photos.filter((x) => x.id !== p.id))} />}
        </figure>
      ))}
      {editable && !photos.length && <i className="photo-slot" />}
      {editable && photos.length < LIMITS.photos && (
        <button type="button" className="photo-add" disabled={busy} onClick={() => files.current.click()}>
          <Icon name={busy ? 'hourglass' : 'camera'} />
          <span>{busy ? t('Проявляем…', 'Developing…') : photos.length ? `${photos.length} / ${LIMITS.photos}` : t('Вклеить фото', 'Glue a photo')}</span>
        </button>
      )}
      {editable && !photos.length && <i className="photo-slot" />}
      <input
        ref={files}
        type="file"
        accept={PHOTO_TYPES.join(',')}
        multiple
        hidden
        aria-label={t('Выбрать фотографии', 'Choose photos')}
        onChange={(e) => {
          add([...e.target.files])
          e.target.value = ''
        }}
      />
      {seen !== null && photos[seen] && <Look photos={photos} at={seen} onMove={setSeen} onClose={() => setSeen(null)} />}
    </section>
  )
}

function Look({ photos, at, onMove, onClose }) {
  const { t } = useWorld()
  const dialog = useRef(null)
  const photo = photos[at]
  useHaze(true)
  useEffect(() => {
    const d = dialog.current
    if (!d.open) d.showModal()
  }, [])
  const go = (by) => onMove((at + by + photos.length) % photos.length)
  return (
    <dialog
      ref={dialog}
      className="photo-look"
      aria-label={t('Фотография дня', 'Photo of the day')}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === dialog.current && onClose()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}
    >
      <figure key={photo.id}>
        {/* eslint-disable-next-line @next/next/no-img-element -- it is kept inside the page */}
        <img src={photo.src} alt={photo.name} width={photo.width} height={photo.height} />
        <figcaption>{photo.name.replace(/\.[^.]+$/, '')}</figcaption>
      </figure>
      <Button tone="quiet" icon="close" className="photo-close" label={t('Закрыть', 'Close')} onClick={onClose} />
      {photos.length > 1 && (
        <>
          <Button tone="quiet" icon="left" className="photo-prev" label={t('Предыдущее фото', 'Previous photo')} onClick={() => go(-1)} />
          <Button tone="quiet" icon="right" className="photo-next" label={t('Следующее фото', 'Next photo')} onClick={() => go(1)} />
        </>
      )}
    </dialog>
  )
}
