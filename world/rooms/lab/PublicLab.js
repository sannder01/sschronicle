'use client'
// Public open laboratory: displays published experiments as glowing alchemy flasks
// and opens any published article on the slate bench without requiring login.
import Link from 'next/link'
import { Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { Icon, Paper, Prop } from '../../ui/things'
import { Still } from '../../ui/writing'
import { StandaloneCanvas } from '../gate/Gate'
import { hash } from '../../engine/math'
import './public-lab.css'

const SHOTS = {
  main: {
    focus: 0.96,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [760, 1344, 1920] },
  },
}
const FLASKS = ['flask-blue', 'flask-gold', 'flask-green', 'flask-amber', 'flask-violet', 'flask-rose']
const OUTCOME_LABEL = { worked: 'Сработало', mixed: 'Частично', failed: 'Не вышло' }

export function PublicLabFeed({ items = [], nextCursor = null, tags = [], tag = null, q = null, signedIn = false }) {
  const nextHref = nextCursor
    ? `/lab?${new URLSearchParams({ ...(tag ? { tag } : {}), ...(q ? { q } : {}), cursor: nextCursor }).toString()}`
    : null
  return (
    <StandaloneCanvas className="publab" from="/lab">
      <Room shots={SHOTS} light={[0.5, 0.45]}>
        <Plate name="lab_room">
          <Motes kind="magic" box={[650, 150, 2040, 1280]} near={[0.85, 1.2]} power={0.44} />
          <Light at={[1344, 650]} kind="magic" color={[0.55, 0.84, 1]} reach={1450} power={0.44} />
          <Spot rect={[380, 90, 2308, 1410]} near={1.0} className="publab-wrap">
            <header className="publab-head">
              <div>
                <h1>{tag ? `#${tag}` : 'Открытая лаборатория Chronicle'}</h1>
                <p>Опыты, которые люди проверили сами и открыли миру</p>
              </div>
              <nav className="publab-nav">
                <a href={signedIn ? '/app/lab' : '/auth'} className="publab-cta">
                  <Icon name="flask" />
                  <span>{signedIn ? 'Мои опыты' : 'Войти в Chronicle'}</span>
                </a>
                <a href="/api/version?to=classic&from=/lab" className="publab-ghost">
                  Старая версия
                </a>
              </nav>
            </header>

            <form action="/lab" className="publab-search" role="search">
              {tag && <input type="hidden" name="tag" value={tag} />}
              <input name="q" defaultValue={q || ''} placeholder="Поиск по опубликованным опытам…" />
              <button type="submit">Найти</button>
              {(tag || q) && <Link href="/lab">Сбросить</Link>}
            </form>

            {tags.length > 0 && (
              <div className="publab-tags">
                {tags.slice(0, 16).map((t) => (
                  <a key={t.tag} href={`/lab?tag=${encodeURIComponent(t.tag)}`} data-on={tag === t.tag || undefined}>
                    #{t.tag} <small>{t.count}</small>
                  </a>
                ))}
              </div>
            )}

            <div className="publab-grid">
              {items.map((item) => (
                <article key={item.slug} className="publab-card">
                  <Paper kind={2} className="publab-paper">
                    <Prop name={FLASKS[hash(item.slug) % FLASKS.length]} className="publab-flask" />
                    <div>
                      <a href={`/lab/${item.slug}`} className="publab-card-title">
                        <strong>{item.title}</strong>
                      </a>
                      {item.outcome && OUTCOME_LABEL[item.outcome] && (
                        <span className="publab-outcome" data-outcome={item.outcome}>
                          {OUTCOME_LABEL[item.outcome]}
                        </span>
                      )}
                      <p>{item.summary || item.excerpt}</p>
                      <small>
                        {item.reading_minutes || 1} мин · {(item.tags ?? []).map((x) => `#${x}`).join(' ')}
                      </small>
                    </div>
                  </Paper>
                </article>
              ))}
              {!items.length && (
                <Paper kind={2} className="publab-empty">
                  <p>{q || tag ? 'По этому запросу опытов не нашлось.' : 'Опубликованных опытов пока нет.'}</p>
                </Paper>
              )}
              {nextHref && (
                <div className="publab-more">
                  <a href={nextHref} className="publab-ghost">
                    Показать ещё
                  </a>
                </div>
              )}
            </div>
          </Spot>
        </Plate>
      </Room>
    </StandaloneCanvas>
  )
}

export function PublicLabArticle({ item }) {
  const slugPath = `/lab/${encodeURIComponent(item.slug)}`
  return (
    <StandaloneCanvas className="publab" from={slugPath}>
      <Room shots={SHOTS} light={[0.5, 0.45]}>
        <Plate name="desk_stone">
          <Light at={[1344, 620]} kind="candle" color={[1, 0.85, 0.56]} reach={1450} power={0.34} />
          <Spot rect={[460, 80, 2228, 1430]} near={1.0} className="publab-article-spot">
            <Paper kind={1} className="publab-article">
              <div className="publab-article-top">
                <Link href="/lab" className="publab-back">
                  <Icon name="back" /> Все опыты
                </Link>
                <a href={`/api/version?to=classic&from=${encodeURIComponent(slugPath)}`} className="publab-back">
                  Старая версия
                </a>
              </div>
              <h1>{item.title}</h1>
              {item.outcome && OUTCOME_LABEL[item.outcome] && (
                <span className="publab-outcome" data-outcome={item.outcome}>
                  {OUTCOME_LABEL[item.outcome]}
                </span>
              )}
              {item.summary && <p className="publab-summary">{item.summary}</p>}
              {(item.tags ?? []).length > 0 && (
                <div className="publab-tags">
                  {item.tags.map((tag) => (
                    <a key={tag} href={`/lab?tag=${encodeURIComponent(tag)}`}>
                      #{tag}
                    </a>
                  ))}
                </div>
              )}
              <div className="publab-doc lab-prose selectable">
                <Still doc={item.document} />
              </div>
            </Paper>
          </Spot>
        </Plate>
      </Room>
    </StandaloneCanvas>
  )
}
