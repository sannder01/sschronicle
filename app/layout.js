import { headers } from 'next/headers'
import Providers from '@/components/Providers'
export const metadata = {
  title: { default: 'Chronicle — Ваш личный ритм', template: '%s · Chronicle' },
  description:
    'Задачи, привычки, расписание, заметки, дневник и эксперименты. Каждый раздел — отдельный сайт для своей цели.',
  manifest: '/manifest.json',
  icons: { icon: '/logo.svg', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Chronicle' },
}
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f5f7' },
    { media: '(prefers-color-scheme: dark)', color: '#161618' },
  ],
}
// Paint the system theme before React loads, so dark mode never flashes white.
// Signed-in pages then apply the theme saved in the profile.
const themeScript = `try{var d=document.documentElement;if(!d.dataset.theme)d.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){}`
export default async function RootLayout({ children }) {
  // reading it also makes every page dynamic: a page built in advance has no nonce
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* the browser hides the nonce from scripts, so React sees a different one */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeScript }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
