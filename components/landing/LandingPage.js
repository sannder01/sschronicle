'use client'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMotionOff } from '../motion'
import { forgetPushCheck } from '../push'
import Aurora from '../vendor/react-bits/Aurora'
import BlurText from '../vendor/react-bits/BlurText'
import Dock from '../vendor/react-bits/Dock'
import SpotlightCard from '../vendor/react-bits/SpotlightCard'
import TextRotate from '../vendor/fancy/TextRotate'
import BorderBeam from '../vendor/magicui/BorderBeam'
import Marquee from '../vendor/magicui/Marquee'
import AppIcon from '../shell/AppIcon'
import Icon from '../Icon'
import { SITE_BY_KEY } from '../sites'
import { OutcomeBadge, formatDate, readingLabel } from '../lab/shared'
import '../shell/shell.css'
import '../vendor/vendor.css'
import '../lab/lab.css'
import './landing.css'

// The same order and groups as the Dock inside the app (null = a gap between groups).
const DOCK = [
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'calendar',
  null,
  'notes',
  'diary',
  'lab',
  'learning',
  'board',
  null,
  'progress',
]
const SHOWCASE = DOCK.filter(Boolean)
const PURPOSES = {
  ru: ['задач', 'привычек', 'заметок', 'дневника', 'экспериментов', 'учёбы'],
  en: ['tasks', 'habits', 'notes', 'your diary', 'experiments', 'learning'],
}
// Plain statements, one sentence each, no full stop at the end.
const PRINCIPLES = [
  {
    icon: 'lock',
    wide: true,
    title: ['Только для вас', 'Only for you'],
    text: [
      'Задачи, дневник и черновики видите только вы, публичным становится лишь эксперимент, который вы опубликуете сами',
      'Tasks, diary and drafts are yours alone, only an experiment you publish yourself becomes public',
    ],
  },
  {
    icon: 'download',
    title: ['Данные ваши', 'Your data'],
    text: [
      'Всё выгружается одним файлом в кабинете',
      'Export everything as one file from your account',
    ],
  },
  {
    icon: 'globe',
    title: ['Русский и English', 'Russian and English'],
    text: ['Язык переключается в одно нажатие', 'Switch the language with one tap'],
  },
  {
    icon: 'moon',
    title: ['Светлая и тёмная тема', 'Light and dark'],
    text: [
      'Следует за системой или выбирается вручную',
      'Follows your system or pick one yourself',
    ],
  },
  {
    icon: 'apps',
    title: ['Компьютер и телефон', 'Computer and phone'],
    text: [
      'Док с увеличением на компьютере, нижняя панель на телефоне',
      'A magnifying dock on a computer, a bottom bar on a phone',
    ],
  },
]

export default function LandingPage() {
  const { status } = useSession(),
    router = useRouter(),
    params = useSearchParams(),
    reduced = useMotionOff(),
    [language, setLanguage] = useState('ru'),
    [dark, setDark] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [dismissed, setDismissed] = useState(false),
    [selected, setSelected] = useState('lab'),
    [latest, setLatest] = useState(null)
  const t = (ru, en) => (language === 'ru' ? ru : en)
  // After sign-in, return to an approval screen (e.g. an AI app asking for access).
  const next = params.get('next')
  const target = next && /^\/oauth\/authorize\?[^\\]*$/.test(next) ? next : '/app'

  // whoever sees this page has signed out here
  useEffect(forgetPushCheck, [])
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      document.documentElement.dataset.theme = media.matches ? 'dark' : 'light'
      setDark(media.matches)
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (status === 'authenticated') router.replace(target)
  }, [status, router, target])
  useEffect(() => {
    let alive = true
    fetch('/api/lab?limit=3')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => alive && setLatest(data?.items || []))
      .catch(() => alive && setLatest([]))
    return () => {
      alive = false
    }
  }, [])

  async function login() {
    setBusy(true)
    setError('')
    setDismissed(false)
    try {
      await signIn('google', { callbackUrl: target })
    } catch {
      setError(
        t(
          'Не удалось открыть вход через Google, попробуйте ещё раз',
          'Could not open Google sign-in, please try again',
        ),
      )
      setBusy(false)
    }
  }

  const authError = params.get('error')
  const message =
    error ||
    (authError === 'OAuthAccountNotLinked'
      ? t(
          'Этот адрес уже связан с другим способом входа, войдите через исходный Google-аккаунт',
          'This email is linked to another sign-in method, use your original Google account',
        )
      : authError
        ? t(
            'Вход не завершён, проверьте Google-аккаунт и попробуйте снова',
            'Sign-in was not completed, check your Google account and try again',
          )
        : '')

  const dockItems = useMemo(
    () =>
      DOCK.map((key) =>
        key
          ? {
              label: t(...SITE_BY_KEY[key].name),
              icon: <Icon name={SITE_BY_KEY[key].icon} size={24} />,
              className: `site-tile site-tile--${key}`,
              active: selected === key,
              onClick: () => setSelected(key),
            }
          : { separator: true },
      ),
    [selected, language], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const site = SITE_BY_KEY[selected]
  const googleLabel = busy
    ? t('Переходим к Google…', 'Opening Google…')
    : t('Продолжить с Google', 'Continue with Google')
  const googleButton = (
    <button
      type="button"
      className="button button-primary landing-google"
      onClick={login}
      disabled={busy}
    >
      <span className="landing-google-mark" aria-hidden="true">
        G
      </span>
      {googleLabel}
    </button>
  )

  return (
    <div className="landing" data-accent="graphite">
      <header className="landing-header">
        <Link className="brand" href="/auth">
          <span className="brand-mark">C</span>
          Chronicle
        </Link>
        <nav className="landing-nav" aria-label={t('Разделы страницы', 'Page sections')}>
          <a href="#sites">{t('Разделы', 'Spaces')}</a>
          <Link href="/lab">{t('Эксперименты', 'Experiments')}</Link>
          <button
            type="button"
            className="landing-lang"
            onClick={() => setLanguage(language === 'ru' ? 'en' : 'ru')}
            aria-label={t('Switch to English', 'Переключить на русский')}
          >
            {language === 'ru' ? 'EN' : 'RU'}
          </button>
          <button
            type="button"
            className="button button-primary landing-header-cta"
            onClick={login}
            disabled={busy}
          >
            {t('Войти', 'Sign in')}
          </button>
        </nav>
      </header>

      {message && !dismissed && (
        <div className="landing-alert" role="alert">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={t('Скрыть', 'Dismiss')}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      <main>
        <section className="landing-hero">
          <div className="landing-aurora" aria-hidden="true">
            <Aurora
              colorStops={
                dark ? ['#30d158', '#0a84ff', '#bf5af2'] : ['#34c759', '#5ac8fa', '#af52de']
              }
              amplitude={0.85}
              blend={0.55}
              speed={0.4}
              opacity={dark ? 0.55 : 0.42}
              lightMode={!dark}
              mouseInteraction={false}
              paused={Boolean(reduced)}
            />
          </div>
          <div className="landing-hero-inner">
            <BlurText
              as="h1"
              className="landing-title"
              text="Chronicle"
              animateBy="letters"
              direction="bottom"
              distance={14}
              blur={8}
              delay={45}
              trigger="load"
            />
            <p className="landing-rotate">
              {t('Для ', 'For ')}
              <TextRotate
                key={language}
                texts={PURPOSES[language]}
                className="landing-rotate-word"
              />
            </p>
            <p className="landing-lead">
              {t(
                'Задачи, привычки, заметки, дневник и эксперименты в одном аккаунте',
                'Tasks, habits, notes, a diary and experiments in one account',
              )}
            </p>
            <div className="landing-actions">
              {googleButton}
              <Link className="button button-secondary landing-secondary" href="/lab">
                {t('Открытая лаборатория', 'The open lab')}
                <Icon name="arrow" size={16} />
              </Link>
            </div>
          </div>
        </section>

        <Marquee
          className="landing-marquee"
          pauseOnHover
          duration={46}
          label={t('Разделы Chronicle', 'Chronicle spaces')}
        >
          {SHOWCASE.map((key) => (
            <span key={key} className="landing-marquee-item">
              <AppIcon site={SITE_BY_KEY[key]} size={30} />
              {t(...SITE_BY_KEY[key].name)}
            </span>
          ))}
        </Marquee>

        <section className="landing-section" id="sites">
          <header className="landing-section-head">
            <h2>{t('Каждый раздел как отдельный сайт', 'Every space is its own site')}</h2>
            <p>
              {t(
                'Нажмите на иконку, чтобы посмотреть, что внутри',
                'Tap an icon to see what is inside',
              )}
            </p>
          </header>
          <div className="landing-dock-stage">
            <Dock
              items={dockItems}
              theme={dark ? 'dark' : 'light'}
              baseItemSize={50}
              magnification={74}
              distance={190}
              panelHeight={66}
              gap={8}
              roundness={0.46}
              accentColor="var(--text)"
              className="site-dock"
            />
          </div>
          <article className="landing-site" data-site={selected} aria-live="polite">
            <div className="landing-site-body" key={selected}>
              <AppIcon site={site} size={72} />
              <div>
                <h3>{t(...site.name)}</h3>
                <p className="landing-site-tagline">{t(...site.tagline)}</p>
                <p>{t(...site.about)}</p>
              </div>
            </div>
          </article>
        </section>

        <section className="landing-section">
          <header className="landing-section-head">
            <h2>{t('Как это устроено', 'How it works')}</h2>
          </header>
          <div className="landing-bento">
            {PRINCIPLES.map((item) => (
              <SpotlightCard
                key={item.icon}
                className={`landing-card ${item.wide ? 'is-wide' : ''}`}
                theme={dark ? 'dark' : 'light'}
                spotlightColor={dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.05)'}
              >
                <span className="landing-card-icon">
                  <Icon name={item.icon} size={22} />
                </span>
                <h3>{t(...item.title)}</h3>
                <p>{t(...item.text)}</p>
              </SpotlightCard>
            ))}
          </div>
        </section>

        <section className="landing-section landing-lab" data-site="lab">
          <div className="landing-lab-copy">
            <AppIcon site={SITE_BY_KEY.lab} size={56} />
            <h2>{t('Открытая лаборатория', 'The open lab')}</h2>
            <p>
              {t(
                'Короткие отчёты о том, что люди проверили и что из этого вышло, с кодом и картинками',
                'Short write-ups of what people tested and what came of it, with code and images',
              )}
            </p>
            <Link className="button button-secondary" href="/lab">
              {t('Вся лента', 'The whole feed')}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="landing-lab-list" aria-busy={latest === null}>
            {latest === null ? (
              [0, 1, 2].map((index) => <div key={index} className="landing-lab-skeleton" />)
            ) : latest.length ? (
              latest.map((item) => (
                <Link key={item.slug} className="landing-lab-item" href={`/lab/${item.slug}`}>
                  <span className="lab-card-meta">
                    {item.author?.name && <span className="lab-author">{item.author.name}</span>}
                    <span>{formatDate(item.published_at, language)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{readingLabel(item.reading_minutes || 1, t)}</span>
                  </span>
                  <strong>{item.title}</strong>
                  <OutcomeBadge outcome={item.outcome} t={t} />
                </Link>
              ))
            ) : (
              <p className="landing-lab-empty">
                {t(
                  'Пока пусто, первый эксперимент может быть вашим',
                  'Nothing yet, the first experiment could be yours',
                )}
              </p>
            )}
          </div>
        </section>

        <section className="landing-signin" id="signin">
          <div className="landing-signin-card">
            <BorderBeam size={140} duration={11} colorFrom="var(--text)" colorTo="var(--muted)" />
            <span className="brand-mark">C</span>
            <h2>{t('Вход в Chronicle', 'Sign in to Chronicle')}</h2>
            <p>
              {t(
                'Один аккаунт Google для всех устройств',
                'One Google account for all your devices',
              )}
            </p>
            {googleButton}
            <p className="landing-trust">
              <Icon name="shield" size={14} />
              {t(
                'Записи видите только вы, кроме опубликованных экспериментов',
                'Only you see your records, except experiments you publish',
              )}
            </p>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Chronicle © {new Date().getFullYear()}</span>
        <Link href="/lab">{t('Открытая лаборатория', 'The open lab')}</Link>
      </footer>
    </div>
  )
}
