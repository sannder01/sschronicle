'use client'
// Fullscreen viewer for photos attached to a diary day.
import { useEffect, useRef } from 'react'
import './windows.css'

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function ArrowIcon({ side }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={side === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

export function PhotoView({ photos, at, onMove, onRemove, onClose, t }) {
  const dialogRef = useRef(null)
  const stageRef = useRef(null)
  const returnTo = useRef(null)
  const startedInside = useRef(false)
  const list = Array.isArray(photos) ? photos : []
  const photo = list[at]
  const hasPhoto = Boolean(photo)
  const navRef = useRef({ at, total: list.length, onMove })
  navRef.current = { at, total: list.length, onMove }

  useEffect(() => {
    const dialog = dialogRef.current
    if (!hasPhoto || !dialog) return
    const active = document.activeElement
    if (
      !returnTo.current &&
      active &&
      typeof active.focus === 'function' &&
      !dialog.contains(active)
    ) {
      returnTo.current = active
    }
    if (!dialog.open) dialog.showModal()

    // Listen on window so arrows still work after clicking the non-focusable image.
    const onKeyDown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const { at: cur, total, onMove: move } = navRef.current
      if (total <= 1) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        move((cur + 1) % total)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        move((cur - 1 + total) % total)
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (dialog.open) dialog.close()
      if (returnTo.current?.isConnected) returnTo.current.focus({ preventScroll: true })
    }
  }, [hasPhoto])

  if (!photo) return null

  const go = (by) => {
    if (list.length > 1) onMove((at + by + list.length) % list.length)
  }

  const isOutsidePhoto = (target) => target === dialogRef.current || target === stageRef.current
  const title = (photo.name ?? '').replace(/(?!^)\.[^.]+$/, '')

  return (
    <dialog
      ref={dialogRef}
      className="diary-photo"
      aria-label={t('Фотография дня', 'Photo of the day')}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        startedInside.current = !isOutsidePhoto(e.target)
      }}
      onClick={(e) => {
        const inside = startedInside.current
        startedInside.current = false
        if (!inside && isOutsidePhoto(e.target)) onClose()
      }}
    >
      <figure ref={stageRef} key={photo.id} className="diary-photo-stage">
        {/* eslint-disable-next-line @next/next/no-img-element -- it is kept inside the page */}
        <img
          className="diary-photo-img"
          src={photo.src}
          alt={title || t('Фотография дня', 'Photo of the day')}
          width={photo.width || undefined}
          height={photo.height || undefined}
        />
        {(title || list.length > 1) && (
          <figcaption className="diary-photo-caption">
            {title && <span className="diary-photo-name">{title}</span>}
            {list.length > 1 && (
              <span className="diary-photo-count">
                {at + 1} / {list.length}
              </span>
            )}
          </figcaption>
        )}
      </figure>

      <button
        type="button"
        className="diary-photo-btn diary-photo-close"
        aria-label={t('Закрыть', 'Close')}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      {onRemove && (
        <button
          type="button"
          className="diary-photo-btn diary-photo-remove"
          onClick={() => onRemove(photo.id)}
        >
          {t('Убрать фото', 'Remove the photo')}
        </button>
      )}

      {list.length > 1 && (
        <>
          <button
            type="button"
            className="diary-photo-btn diary-photo-prev"
            aria-label={t('Предыдущее фото', 'Previous photo')}
            onClick={() => go(-1)}
          >
            <ArrowIcon side="left" />
          </button>
          <button
            type="button"
            className="diary-photo-btn diary-photo-next"
            aria-label={t('Следующее фото', 'Next photo')}
            onClick={() => go(1)}
          >
            <ArrowIcon side="right" />
          </button>
        </>
      )}
    </dialog>
  )
}
