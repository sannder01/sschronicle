'use client'
// Document cards for the map page and the learning home.
import Link from 'next/link'
import { DocGlyph } from '../LearningLayout'

export default function DocCards({ docs, t, language, color, topics }) {
  const when = (value) =>
    new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', {
      day: 'numeric',
      month: 'short',
    }).format(new Date(value))
  return (
    <div className="lm-docs-grid">
      {docs.map((d) => (
        <Link
          key={d.id}
          href={'/app/learning/doc/' + d.id}
          className="lm-doc-card"
          style={color || d.color ? { '--map': d.color || color } : undefined}
        >
          <strong>
            <DocGlyph />
            {d.title || t('Без названия', 'Untitled')}
          </strong>
          {d.excerpt ? <p>{d.excerpt}</p> : <p>{t('Пустой документ', 'Empty document')}</p>}
          <small>
            {topics?.get(d.node_id)
              ? topics.get(d.node_id) + ' · '
              : d.place
                ? d.place + ' · '
                : ''}
            {when(d.updated_at)}
          </small>
        </Link>
      ))}
    </div>
  )
}
