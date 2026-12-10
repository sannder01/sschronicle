// Shared by the private workspace (client) and the public pages (server):
// no hooks here, translations come in through `t`.
import Link from 'next/link'
import { Fragment } from 'react'
import Avatar from '../shell/Avatar'
import Icon from '../Icon'

const OUTCOME_ICONS = { running: 'clock', worked: 'check', mixed: 'minus', failed: 'close' }
export const OUTCOMES = {
  running: ['В процессе', 'In progress'],
  worked: ['Сработало', 'Worked'],
  mixed: ['Частично', 'Partly'],
  failed: ['Не сработало', 'Did not work'],
}
export const ruT = (ru) => ru

export function formatDate(value, language = 'ru') {
  if (!value) return ''
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value))
}

export function readingLabel(minutes, t) {
  return t(`${minutes} мин чтения`, `${minutes} min read`)
}

export function OutcomeBadge({ outcome, t }) {
  if (!OUTCOMES[outcome]) return null
  return (
    <span className={`lab-outcome lab-outcome--${outcome}`}>
      <Icon name={OUTCOME_ICONS[outcome]} size={13} />
      {t(...OUTCOMES[outcome])}
    </span>
  )
}

export function TagList({ tags = [], tagHref }) {
  if (!tags.length) return null
  return (
    <ul className="lab-tags">
      {tags.map((tag) => (
        <li key={tag}>{tagHref ? <Link href={tagHref(tag)}>#{tag}</Link> : <span>#{tag}</span>}</li>
      ))}
    </ul>
  )
}

/** A feed entry in the spirit of Habr: who and when, the title, labels and the lead. */
export function ExperimentCard({ item, href, t, language = 'ru', tagHref, showStatus = false }) {
  const date = item.published_at || item.updated_at
  return (
    <article className="lab-card">
      <div className="lab-card-meta">
        {item.author && (
          <span className="lab-author">
            <Avatar user={item.author} />
            {item.author.name || t('Автор', 'Author')}
          </span>
        )}
        {showStatus && (
          <span className={`lab-status lab-status--${item.status}`}>
            {item.status === 'published' ? t('Опубликован', 'Published') : t('Черновик', 'Draft')}
          </span>
        )}
        <time dateTime={new Date(date).toISOString()}>{formatDate(date, language)}</time>
        <span aria-hidden="true">·</span>
        <span>{readingLabel(item.reading_minutes || 1, t)}</span>
      </div>
      <h2 className="lab-card-title">
        <Link href={href}>{item.title || t('Без названия', 'Untitled')}</Link>
      </h2>
      {(item.outcome || item.tags?.length > 0) && (
        <div className="lab-card-badges">
          <OutcomeBadge outcome={item.outcome} t={t} />
          <TagList tags={item.tags} tagHref={tagHref} />
        </div>
      )}
      {(item.summary || item.excerpt) && (
        <p className="lab-card-lead">{item.summary || item.excerpt}</p>
      )}
      <Link href={href} className="lab-card-more" tabIndex={-1} aria-hidden="true">
        {t('Читать', 'Read')} →
      </Link>
    </article>
  )
}

// ---------- Rendering a stored Tiptap document as React (never as raw HTML) ----------
const MARK_TAGS = { bold: 'strong', italic: 'em', strike: 's', underline: 'u', code: 'code' }
const SAFE_LINK = /^(https?:\/\/|mailto:)/i
const SAFE_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

function renderText(node, key) {
  let element = node.text
  for (const mark of node.marks || []) {
    if (mark.type === 'link') {
      const href = mark.attrs?.href
      if (typeof href === 'string' && SAFE_LINK.test(href))
        element = (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
            {element}
          </a>
        )
    } else if (MARK_TAGS[mark.type]) {
      const Tag = MARK_TAGS[mark.type]
      element = <Tag>{element}</Tag>
    }
  }
  return <Fragment key={key}>{element}</Fragment>
}

function renderChildren(node) {
  return (node.content || []).map((child, index) => renderNode(child, index))
}

function renderNode(node, key) {
  if (!node || typeof node !== 'object') return null
  switch (node.type) {
    case 'text':
      return renderText(node, key)
    case 'hardBreak':
      return <br key={key} />
    case 'paragraph':
      return <p key={key}>{node.content?.length ? renderChildren(node) : <br />}</p>
    case 'heading':
      return node.attrs?.level === 3 ? (
        <h3 key={key}>{renderChildren(node)}</h3>
      ) : (
        <h2 key={key}>{renderChildren(node)}</h2>
      )
    case 'bulletList':
      return <ul key={key}>{renderChildren(node)}</ul>
    case 'orderedList':
      return (
        <ol key={key} start={node.attrs?.start > 1 ? node.attrs.start : undefined}>
          {renderChildren(node)}
        </ol>
      )
    case 'listItem':
      return <li key={key}>{renderChildren(node)}</li>
    case 'blockquote':
      return <blockquote key={key}>{renderChildren(node)}</blockquote>
    case 'codeBlock':
      return (
        <pre key={key} data-language={node.attrs?.language || undefined}>
          <code>{(node.content || []).map((child) => child.text || '').join('')}</code>
        </pre>
      )
    case 'horizontalRule':
      return <hr key={key} />
    case 'image': {
      const src = node.attrs?.src
      if (typeof src !== 'string' || !SAFE_IMAGE.test(src)) return null
      return (
        <figure key={key}>
          {/* eslint-disable-next-line @next/next/no-img-element -- stored data URL, no optimisation possible */}
          <img src={src} alt={node.attrs?.alt || ''} loading="lazy" decoding="async" />
          {node.attrs?.alt && <figcaption>{node.attrs.alt}</figcaption>}
        </figure>
      )
    }
    default:
      return null
  }
}

export function ArticleBody({ document }) {
  return <div className="lab-prose">{renderChildren(document || {})}</div>
}

/** The article as readers see it, with an optional bar of actions (children). */
export function ArticleView({ item, t, language = 'ru', tagHref, children }) {
  const date = item.published_at || item.updated_at
  return (
    <article className="lab-article">
      <header className="lab-article-head">
        <div className="lab-card-meta">
          {item.author && (
            <span className="lab-author">
              <Avatar user={item.author} />
              {item.author.name || t('Автор', 'Author')}
            </span>
          )}
          <time dateTime={new Date(date).toISOString()}>{formatDate(date, language)}</time>
          <span aria-hidden="true">·</span>
          <span>{readingLabel(item.reading_minutes || 1, t)}</span>
        </div>
        <h1 className="lab-article-title">{item.title || t('Без названия', 'Untitled')}</h1>
        {(item.outcome || item.tags?.length > 0) && (
          <div className="lab-card-badges">
            <OutcomeBadge outcome={item.outcome} t={t} />
            <TagList tags={item.tags} tagHref={tagHref} />
          </div>
        )}
        {item.summary && <p className="lab-article-lead">{item.summary}</p>}
        {children}
      </header>
      <ArticleBody document={item.document} />
    </article>
  )
}
