'use client'
// "Brain": files shared by the AI agents on every computer, and the scheme of who does what.
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import MatterBrainHub from '../matter/MatterBrainHub'
import { useIndicator } from '../motion'
import { ErrorState, LoadingState } from '../ui'
import BrainFiles from './BrainFiles'
import BrainHub from './BrainHub'
import './brain.css'

// React Flow is only needed on the second tab
const AgentFlow = dynamic(() => import('./AgentFlow'), {
  ssr: false,
  loading: () => <LoadingState variant="cards" />,
})

export default function BrainPage() {
  const { t, style } = useApp(),
    [tab, setTab] = useState('files'),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    segmented = useRef(null)
  useIndicator(segmented, '.selected', [tab])

  const load = () => {
    setError(null)
    return api('/api/brain').then(setData).catch(setError)
  }
  useEffect(() => {
    load()
  }, [])

  return (
    <div className="brain">
      <header className="page-header brain-hero">
        <div>
          <p className="eyebrow">{t('Память ИИ', 'AI memory')}</p>
          <h1>{t('Мозг', 'Brain')}</h1>
          <p className="page-subtitle">
            {t(
              'Одни и те же файлы у всех агентов на всех устройствах',
              'The same files for every agent on every device',
            )}
          </p>
        </div>
        {style === 'matter' ? null : data ? (
          <BrainHub data={data} />
        ) : (
          <div className="brain-hub" />
        )}
      </header>
      {style === 'matter' && <MatterBrainHub data={data} />}
      <div
        className="segmented has-indicator brain-tabs"
        ref={segmented}
        role="tablist"
        aria-label={t('Раздел', 'Section')}
      >
        {[
          ['files', t('Файлы', 'Files')],
          ['team', t('Агенты', 'Agents')],
        ].map(([key, name]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'selected' : ''}
            onClick={() => setTab(key)}
          >
            {name}
          </button>
        ))}
      </div>
      {/* both stay mounted once opened, so unsaved text survives a look at the other tab */}
      <div hidden={tab !== 'files'}>
        {error && !data ? (
          <ErrorState error={error} onRetry={load} t={t} />
        ) : data ? (
          <BrainFiles data={data} reload={load} />
        ) : (
          <LoadingState />
        )}
      </div>
      <TeamTab open={tab === 'team'} onSaved={load} />
    </div>
  )
}

function TeamTab({ open, onSaved }) {
  const [opened, setOpened] = useState(false)
  useEffect(() => {
    if (open) setOpened(true)
  }, [open])
  if (!opened) return null
  return (
    <div hidden={!open}>
      <AgentFlow onSaved={onSaved} />
    </div>
  )
}
