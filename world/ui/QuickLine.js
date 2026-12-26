'use client'
import { useMemo, useState } from 'react'
import { parseQuickAdd } from '@/lib/quick-add'
import { understood } from '../data/words'
import { Icon } from './things'
import { useWorld } from './World'

/**
 * What a typed line means: "Лаба завтра 18:00 #Учёба !важно".
 * { body (for useTasks().save), parts, keep(kind), reset } ; keep: these words stay in the title.
 */
export function useQuick(text, folders, folder) {
  const { t, lang, today } = useWorld()
  const [skip, setSkip] = useState([])
  const clean = text.trim()
  if (!clean && skip.length) setSkip([])
  return useMemo(() => {
    const { found, ...parsed } = parseQuickAdd(clean, { today, folders, skip })
    return {
      body: { ...(folder ? { folder_id: folder } : null), ...parsed },
      parts: clean ? understood({ found, ...parsed }, { t, lang, today, folders }) : [],
      keep: (kind) => setSkip((old) => [...old, kind]),
      reset: () => setSkip([]),
    }
  }, [clean, today, folders, skip, folder, t, lang])
}

/** The understood parts as small tags; a press gives the words back to the title. */
export function Understood({ quick, className }) {
  const { t } = useWorld()
  return (
    <span className={['understood', className].filter(Boolean).join(' ')} aria-live="polite">
      {quick.parts.map((part) => (
        <button key={part.kind} type="button" onClick={() => quick.keep(part.kind)} aria-label={`${part.text}: ${t('оставить эти слова в названии', 'keep these words in the title')}`} title={t('Оставить эти слова в названии', 'Keep these words in the title')}>
          <Icon name={part.icon} />
          {part.text}
          <Icon name="close" size="0.8em" />
        </button>
      ))}
    </span>
  )
}
