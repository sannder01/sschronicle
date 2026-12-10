'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useApp } from './AppContext'
import { Button } from './ui'
import SiteHeader from './shell/SiteHeader'
import SiteDock from './shell/SiteDock'
import { siteForPath, isWorkspacePath } from './sites'
import AvatarComponent from './shell/Avatar'
import '@/components/shell/shell.css'

export const Avatar = AvatarComponent

/**
 * Chronicle is a set of separate sites that share one account.
 * The shell gives each site its own header and identity colour (data-site),
 * and the dock moves between them.
 */
export default function AppShell({ children }) {
  const pathname = usePathname(),
    { user, t, settings, profileError, refreshProfile, theme } = useApp(),
    site = siteForPath(pathname),
    workspace = isWorkspacePath(pathname)
  return (
    <div
      className="app-shell"
      data-accent={settings.accent || 'graphite'}
      data-site={site.key}
      data-workspace={workspace ? 'true' : undefined}
    >
      <a href="#main" className="skip-link">
        {t('К содержимому', 'Skip to content')}
      </a>
      <div className="site-aura" aria-hidden="true" />
      <SiteHeader site={site} user={user} t={t} />
      {profileError && (
        <div className="connection-warning" role="alert">
          {t('Настройки аккаунта недоступны.', 'Account settings are unavailable.')}{' '}
          <Button variant="ghost" onClick={refreshProfile}>
            {t('Повторить', 'Retry')}
          </Button>
          {profileError.status === 401 && <Link href="/auth">{t('Войти', 'Sign in')}</Link>}
        </div>
      )}
      <main id="main" className={site.key === 'notes' ? 'main-content notes-main' : 'main-content'}>
        {children}
      </main>
      <SiteDock current={site.key} workspace={workspace} t={t} theme={theme} />
    </div>
  )
}
