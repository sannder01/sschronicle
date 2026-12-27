// The new world is put aside: every address of it leads here until it is opened again (lib/version-switch.js).
import '@/components/old-look'
import { headers } from 'next/headers'
import './soon.css'

export const metadata = {
  title: { absolute: 'Новый мир в разработке · Chronicle' },
  robots: { index: false, follow: false },
}

export default async function WorldSoonPage() {
  const english = /^en\b/i.test((await headers()).get('accept-language') || '')
  const t = (ru, en) => (english ? en : ru)
  return (
    <main className="soon" lang={t('ru', 'en')}>
      <span className="brand-mark" aria-hidden="true">
        C
      </span>
      <h1>{t('Новый мир в разработке', 'The new world is in development')}</h1>
      <p>
        {t(
          'Сейчас он закрыт. Все задачи, заметки и остальные записи на месте, ими можно пользоваться как обычно.',
          'It is closed for now. Your tasks, notes and everything else are in place, use them as usual.',
        )}
      </p>
      {/* a full load: the addresses of the world are answered by the middleware */}
      <a className="button button-primary" href="/app">
        {t('Открыть Chronicle', 'Open Chronicle')}
      </a>
    </main>
  )
}
