'use client'
// Photos of the day, held on the page with strips of tape.
import { useRef, useState } from 'react'
import { LIMITS } from '@/lib/diary/format.mjs'
import { PHOTO_TYPES, prepareDiaryPhoto } from '@/lib/diary/photos.mjs'
import Icon from '@/components/Icon'

/** The same number from -1 to 1 for the same photo: how it was glued. */
function lean(id) {
  let n = 7
  for (const letter of id) n = (n * 31 + letter.charCodeAt(0)) % 1009
  return (n / 1008) * 2 - 1
}

/** `hold()` keeps the page that is open now: a photo takes a moment, and he may turn the page. */
export function Photos({ photos, onChange, hold, onOpen, say, t }) {
  const files = useRef(null),
    [busy, setBusy] = useState(false),
    still = !onChange

  async function add(list) {
    if (busy || !list.length) return
    if (list.length > LIMITS.photos - photos.length)
      return say(
        t(
          'На странице можно сохранить до 6 фотографий. Выберите меньше файлов.',
          'You can save up to 6 photos per page. Select fewer files.',
        ),
      )
    setBusy(true)
    const change = hold(),
      why = {
        PHOTO_TYPE: t('поддерживаются JPEG, PNG и WebP', 'use JPEG, PNG or WebP'),
        PHOTO_SIZE: t(
          'файл слишком большой (до 20 МБ и 40 мегапикселей)',
          'image is too large (up to 20 MB and 40 megapixels)',
        ),
      },
      bad = []
    for (const file of list) {
      try {
        const photo = await prepareDiaryPhoto(file)
        change((page) => ({ photos: [...(page.photos ?? []), photo].slice(0, LIMITS.photos) }))
      } catch (error) {
        bad.push(
          `${file.name}: ${why[error.message] ?? t('не удалось прочитать изображение', 'could not read this image')}`,
        )
      }
    }
    if (bad.length) say(bad.join('; '))
    setBusy(false)
  }

  return (
    <section
      className="diary-photos"
      data-count={photos.length}
      aria-label={t('Фотографии дня', 'Photos of the day')}
      onDragOver={(event) => !still && event.preventDefault()}
      onDrop={(event) => {
        if (still) return
        event.preventDefault()
        add([...event.dataTransfer.files])
      }}
    >
      {photos.map((photo, i) => {
        const tilt = +(lean(photo.id) * 2.6).toFixed(2)
        return (
          <figure key={photo.id} data-tilt={tilt} style={{ rotate: `${tilt}deg` }}>
            <button
              type="button"
              tabIndex={still ? -1 : undefined}
              aria-label={t(`Открыть фото ${i + 1}`, `Open photo ${i + 1}`)}
              onClick={() => onOpen?.(i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- it is kept inside the page */}
              <img src={photo.src} alt={photo.name} draggable={false} />
            </button>
            <i data-tilt={-tilt * 2} style={{ rotate: `${-tilt * 2}deg` }} />
            {!still && (
              <button
                type="button"
                data-live=""
                className="diary-off"
                aria-label={t(`Удалить фото ${i + 1}`, `Delete photo ${i + 1}`)}
                onClick={() => onChange(photos.filter((one) => one.id !== photo.id))}
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </figure>
        )
      })}
      {!still && photos.length < LIMITS.photos && (
        <button
          type="button"
          data-live=""
          className="diary-glue"
          disabled={busy}
          onClick={() => files.current.click()}
        >
          <Icon name={photos.length ? 'plus' : 'image'} size={18} />
          <span>
            {busy
              ? t('Готовим фото…', 'Preparing…')
              : photos.length
                ? t('Ещё фото', 'More')
                : t('Вклеить фото', 'Glue in a photo')}
          </span>
        </button>
      )}
      {!still && (
        <input
          ref={files}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          multiple
          hidden
          aria-label={t('Выбрать фотографии', 'Choose photos')}
          onChange={(event) => {
            add([...event.target.files])
            event.target.value = ''
          }}
        />
      )}
    </section>
  )
}
