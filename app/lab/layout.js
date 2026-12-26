import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import AppIcon from '@/components/shell/AppIcon'
import PublicPaint from '@/components/matter/PublicPaint'
import { SITE_BY_KEY } from '@/components/sites'
import { styleOf } from '@/components/styles'
import { deviceStyle } from '@/lib/device-style'
import '@/components/shell/shell.css'
import '@/components/lab/lab.css'

export const dynamic = 'force-dynamic'

/** The public side of "Experiments": its own small site that anyone can read. */
export default async function PublicLabLayout({ children }) {
  const session = await getServerSession(authOptions).catch(() => null)
  // like the sign-in page: an older look stays where the device has chosen it
  const matter = styleOf(await deviceStyle()) === 'matter'
  return (
    <div className="app-shell lab-public" data-site="lab" data-accent="graphite">
      <a href="#main" className="skip-link">
        К содержимому
      </a>
      {matter && <PublicPaint section="lab" />}
      <div className="site-aura" aria-hidden="true" />
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-identity">
            {!matter && (
              <>
                <Link
                  className="site-home"
                  href={session ? '/app' : '/auth'}
                  aria-label="Chronicle"
                >
                  <span className="brand-mark">C</span>
                </Link>
                <span className="site-divider" aria-hidden="true" />
              </>
            )}
            <Link className="site-brand" href="/lab">
              {matter ? (
                <span className="matter-mark" aria-hidden="true" />
              ) : (
                <AppIcon site={SITE_BY_KEY.lab} size={30} />
              )}
              <span className="site-brand-text">
                <strong>Эксперименты</strong>
                <small>Открытая лаборатория Chronicle</small>
              </span>
            </Link>
          </div>
          <nav className="site-links" aria-label="Разделы сайта">
            {matter && <Link href={session ? '/app' : '/auth'}>Chronicle</Link>}
            <Link href="/lab">Лента</Link>
            {session ? (
              <Link href="/app/lab">Мои эксперименты</Link>
            ) : (
              <Link href="/auth">Войти</Link>
            )}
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
