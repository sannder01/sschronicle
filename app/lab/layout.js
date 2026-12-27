import '@/components/old-look'
import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import AppIcon from '@/components/shell/AppIcon'
import { SITE_BY_KEY } from '@/components/sites'
import { WORLD_OPEN } from '@/lib/version-switch'
import '@/components/shell/shell.css'
import '@/components/lab/lab.css'

export const dynamic = 'force-dynamic'

/** The public side of "Experiments" in classic mode. */
export default async function PublicLabLayout({ children }) {
  const session = await getServerSession(authOptions).catch(() => null)
  return (
    <div className="app-shell lab-public" data-site="lab" data-accent="graphite">
      <a href="#main" className="skip-link">
        К содержимому
      </a>
      <div className="site-aura" aria-hidden="true" />
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-identity">
            <Link className="site-home" href={session ? '/app' : '/auth'} aria-label="Chronicle">
              <span className="brand-mark">C</span>
            </Link>
            <span className="site-divider" aria-hidden="true" />
            <Link className="site-brand" href="/lab">
              <AppIcon site={SITE_BY_KEY.lab} size={30} />
              <span className="site-brand-text">
                <strong>Эксперименты</strong>
                <small>Открытая лаборатория Chronicle</small>
              </span>
            </Link>
          </div>
          <nav className="site-links" aria-label="Разделы сайта">
            <Link href="/lab">Лента</Link>
            {session ? (
              <Link href="/app/lab">Мои эксперименты</Link>
            ) : (
              <Link href="/auth">Войти</Link>
            )}
            {WORLD_OPEN && <a href="/api/version?to=world&from=/lab">Новый мир</a>}
          </nav>
        </div>
      </header>
      <main id="main" className="main-content lab-public-main">
        {children}
      </main>
      <footer className="lab-public-footer">
        <span>Chronicle · Эксперименты</span>
        <span>Черновики видит только автор</span>
      </footer>
    </div>
  )
}
