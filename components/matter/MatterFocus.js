'use client'
// The focus timer over the whole screen: an hourglass that drops one cube every second.
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import MatterOver from './MatterOver'
import { overlay } from './store'

export default function MatterFocus({ label, total, left, onClose, children }) {
  const { t } = useApp()
  useEffect(() => overlay('focus', { total, left }), [total, left])
  useEffect(() => () => overlay(null), [])
  return createPortal(
    <MatterOver name="focus" label={label} onClose={onClose}>
      <header className="matter-over-head">
        <button type="button" className="matter-tool" onClick={onClose}>
          <Icon name="close" size={19} />
          <span>{t('Свернуть', 'Minimize')}</span>
        </button>
      </header>
      <div className="matter-focus">{children}</div>
    </MatterOver>,
    document.body,
  )
}
