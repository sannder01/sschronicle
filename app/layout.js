import { headers } from 'next/headers'
import './globals.css'
import './styles/picker.css'
import './styles/vivid.css'
import './styles/plain-auto.css'
import './styles/plain.css'
import './styles/terminal-auto.css'
import './styles/terminal.css'
import './styles/matter-auto.css'
import './styles/matter/base.css'
import './styles/matter/controls.css'
import './styles/matter/shell.css'
import './styles/matter/home.css'
import './styles/matter/tasks.css'
import './styles/matter/habits.css'
import './styles/matter/schedule.css'
import './styles/matter/calendar.css'
import './styles/matter/focus.css'
import './styles/matter/notes.css'
import './styles/matter/diary.css'
import './styles/matter/learning.css'
import './styles/matter/challenges.css'
import './styles/matter/lab.css'
import './styles/matter/brain.css'
import './styles/matter/office.css'
import './styles/matter/progress.css'
import './styles/matter/profile.css'
import './styles/matter/board.css'
import './styles/matter/landing.css'
// the terminal style's font (OFL); browsers fetch the files only when that style uses them
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'
// the vivid style's display grotesk and italic serif (OFL), fetched only when vivid shows them
import '@fontsource-variable/inter-tight'
import '@fontsource/playfair-display/cyrillic-600-italic.css'
import '@fontsource/playfair-display/latin-600-italic.css'
// the matter style's one typeface (OFL), fetched only when matter shows it
import '@fontsource-variable/geologica'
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
