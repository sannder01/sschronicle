'use client'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useApp } from './AppContext'
import { Button } from './ui'
import SiteHeader from './shell/SiteHeader'
import SiteDock from './shell/SiteDock'
import { useMatterLook } from './matter/look-root'
import { siteForPath, isWorkspacePath } from './sites'
import AvatarComponent from './shell/Avatar'
import CommandHost from './shell/CommandHost'
import PushKeeper from './shell/PushKeeper'
import '@/components/shell/shell.css'

// each style's extras load only for the people who use that style
const VividLayer = dynamic(() => import('./vivid/VividLayer'), { ssr: false })
const TerminalBar = dynamic(() => import('./terminal/TerminalBar'), { ssr: false })
const MatterScene = dynamic(() => import('./matter/MatterScene'), { ssr: false })
const MatterHeader = dynamic(() => import('./matter/MatterHeader'), { loading: () => null })
// matter draws the office its own way; the pixel office stays for the other styles
const MatterOffice = dynamic(() => import('./matter/MatterOffice'), { loading: () => null })

export const Avatar = AvatarComponent

/**
 * Chronicle is a set of separate sites that share one account.
 * The shell gives each site its own header and identity colour (data-site),
 * and the dock moves between them.
 */
export default function AppShell({ children }) {
  const pathname = usePathname(),
    { user, t, settings, profileError, refreshProfile, theme, style } = useApp(),
    site = siteForPath(pathname),
    workspace = isWorkspacePath(pathname),
    matter = style === 'matter'
  useMatterLook(matter, pathname)
  return (
    <div
      className="app-shell"
      data-accent={settings.accent || 'graphite'}
      data-style={style}
      data-site={site.key}
      data-workspace={workspace ? 'true' : undefined}
    >
      <a href="#main" className="skip-link">
        {t('К содержимому', 'Skip to content')}
      </a>
      <div className="site-aura" aria-hidden="true" />
      {style === 'vivid' && <VividLayer />}
      {matter && <MatterScene />}
      {matter ? (
        <MatterHeader site={site} user={user} t={t} />
      ) : (
        <SiteHeader site={site} user={user} t={t} />
      )}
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
        {matter && pathname === '/app/office' ? <MatterOffice /> : children}
      </main>
      {!matter && <SiteDock current={site.key} workspace={workspace} t={t} theme={theme} />}
      {style === 'terminal' && <TerminalBar />}
      <CommandHost />
      <PushKeeper />
    </div>
  )
}
