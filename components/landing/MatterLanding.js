'use client'
// The sign-in page in "Matter": one piece of matter and the names of the spaces it can become.
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import Icon from '../Icon'
import { OutcomeBadge, formatDate, readingLabel } from '../lab/shared'
import PublicLook from '../matter/PublicLook'
import { SAMPLES } from '../matter/forms/samples'
import { StageBox } from '../matter/store'
import { SITE_BY_KEY } from '../sites'
import { PRINCIPLES } from './principles'
import { useLanding } from './useLanding'

const MatterCanvas = dynamic(() => import('../matter/MatterCanvas'), { ssr: false })

const SPACES = [
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'board',
  'learning',
  'calendar',
  'notes',
  'diary',
  'lab',
  'brain',
  'office',
  'progress',
]
// invented numbers: nobody has signed in yet
const NUMBERS = {
  ...SAMPLES,
  home: { records: 1284, today: 7 },
  tasks: {
    done: 3,
    tasks: Array.from({ length: 14 }, (_, i) => ({
      id: i + 1,
      column: [1, 1, 0, 2, 2, 3, 3, 4, 4, 2, 3, 1, 4, 3][i],
      weight: (i % 3) + 1,
      hot: i < 3,
    })),
  },
}

export default function MatterLanding() {
  const { t, language, otherLanguage, dark, busy, login, googleLabel, message, dismiss, latest } =
      useLanding(),
    [space, setSpace] = useState('home'),
    site = SITE_BY_KEY[space]

  return (
    <div className="ml">
      <PublicLook section={space} />
      <MatterCanvas section={space} data={NUMBERS[space] || {}} theme={dark ? 'dark' : 'light'} />
      <header className="ml-head">
        <Link className="matter-brand" href="/auth" onClick={() => setSpace('home')}>
          <span className="matter-mark" aria-hidden="true" />
          Chronicle
        </Link>
        <nav aria-label={t('Разделы страницы', 'Page sections')}>
          <Link href="/lab">{t('Эксперименты', 'Experiments')}</Link>
          <button
            type="button"
            onClick={otherLanguage}
            aria-label={t('Switch to English', 'Переключить на русский')}
          >
            {language === 'ru' ? 'EN' : 'RU'}
          </button>
        </nav>
      </header>

      <main id="main">
        <section className="ml-hero">
          <StageBox className="ml-stage" />
          <div className="ml-say">
            <h1 className="m-display">Chronicle</h1>
            <p className="ml-lead">
              {t(
                'Каждая запись это кубик. Задачи, привычки, заметки и дни складываются в одно вещество, и оно принимает форму любого раздела',
                'Every record is a cube. Tasks, habits, notes and days add up to one matter, and it takes the form of any space',
              )}
            </p>
            <button type="button" className="ml-google" onClick={login} disabled={busy}>
              {googleLabel}
              <Icon name="arrow" size={18} />
            </button>
            {message && (
              <p className="ml-alert" role="alert">
                {message}
                <button type="button" onClick={dismiss} aria-label={t('Скрыть', 'Dismiss')}>
                  <Icon name="close" size={16} />
                </button>
              </p>
            )}
            <p className="m-note">
              {t(
                'Записи видите только вы, кроме опубликованных экспериментов',
                'Only you see your records, except experiments you publish',
              )}
            </p>
          </div>
          <div className="ml-spaces">
            <ul aria-label={t('Разделы Chronicle', 'Chronicle spaces')}>
              {SPACES.map((key) => (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={space === key}
                    onPointerEnter={(event) => event.pointerType === 'mouse' && setSpace(key)}
                    onFocus={() => setSpace(key)}
                    onClick={() => setSpace(key)}
                  >
                    {t(...SITE_BY_KEY[key].name)}
                  </button>
                </li>
              ))}
            </ul>
            <p className="ml-about" aria-live="polite">
              <b>{t(...site.tagline)}</b>
              {t(...site.about)}
            </p>
          </div>
        </section>

        <section className="ml-section" aria-labelledby="ml-how">
          <h2 id="ml-how">{t('Как это устроено', 'How it works')}</h2>
          <dl className="ml-rows">
            {PRINCIPLES.map((item) => (
              <div key={item.icon}>
                <dt>{t(...item.title)}</dt>
                <dd>
                  {item.icon === 'apps'
                    ? t(
                        'Мышью, с клавиатуры и одной рукой на телефоне',
                        'With a mouse, from the keyboard and with one hand on a phone',
                      )
                    : t(...item.text)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="ml-section" aria-labelledby="ml-lab">
          <h2 id="ml-lab">{t('Открытая лаборатория', 'The open lab')}</h2>
          <div className="ml-rows" aria-busy={latest === null}>
            {latest?.map((item) => (
              <Link key={item.slug} href={`/lab/${item.slug}`}>
                <strong>{item.title}</strong>
                <span>
                  <OutcomeBadge outcome={item.outcome} t={t} />
                  {[
                    item.author?.name,
                    formatDate(item.published_at, language),
                    readingLabel(item.reading_minutes || 1, t),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </Link>
            ))}
            {latest?.length === 0 && (
              <p>
                {t(
                  'Пока пусто, первый эксперимент может быть вашим',
                  'Nothing yet, the first experiment could be yours',
                )}
              </p>
            )}
            <Link className="ml-all" href="/lab">
              {t('Вся лента', 'The whole feed')}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
        </section>
      </main>
      <footer className="ml-foot">
        <span>Chronicle © {new Date().getFullYear()}</span>
        <button type="button" onClick={login} disabled={busy}>
          {t('Войти', 'Sign in')}
        </button>
      </footer>
    </div>
  )
}
