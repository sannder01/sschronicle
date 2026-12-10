'use client'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useReducedMotion } from 'motion/react'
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
  ru: ['задач', 'привычек', 'заметок', 'экспериментов', 'расписания', 'учёбы'],
  en: ['tasks', 'habits', 'notes', 'experiments', 'your schedule', 'learning'],
}
const PRINCIPLES = [
  {
    icon: 'lock',
    wide: true,
    title: ['Личное остаётся личным', 'Private stays private'],
    text: [
      'Задачи, дневник, заметки и черновики видите только вы. Публичным становится лишь эксперимент, который вы сами опубликуете, и его можно снять в любой момент.',
      'Tasks, diary, notes and drafts are yours alone. Only an experiment you publish yourself becomes public, and you can take it down at any time.',
    ],
  },
  {
    icon: 'download',
    title: ['Данные — ваши', 'Your data is yours'],
    text: [
      'Выгрузите всё одним файлом в кабинете.',
      'Export everything as one file from your account.',
    ],
  },
  {
    icon: 'globe',
    title: ['Русский и English', 'Russian and English'],
    text: ['Язык меняется одним нажатием.', 'Switch the language with one tap.'],
  },
  {
    icon: 'moon',
    title: ['Светлая и тёмная', 'Light and dark'],
    text: [
      'Тема следует за системой или выбирается вручную.',
      'Follows your system, or pick one yourself.',
    ],
  },
  {
    icon: 'apps',
    wide: true,
    title: ['Дома и на телефоне', 'At home on your phone too'],
    text: [
      'На компьютере — док с увеличением, как на Mac. На телефоне — нижняя панель и экран «Все разделы».',
      'On a computer, a magnifying dock like on a Mac. On a phone, a bottom bar and an “All spaces” screen.',
    ],
  },
]

export default function LandingPage() {
  const { status } = useSession(),
    router = useRouter(),
    params = useSearchParams(),
    reduced = useReducedMotion(),
    [language, setLanguage] = useState('ru'),
    [dark, setDark] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [dismissed, setDismissed] = useState(false),
    [selected, setSelected] = useState('lab'),
    [latest, setLatest] = useState(null)
  const t = (ru, en) => (language === 'ru' ? ru : en)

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
    if (status === 'authenticated') router.replace('/app')
  }, [status, router])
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
      await signIn('google', { callbackUrl: '/app' })
    } catch {
      setError(
        t(
          'Не удалось открыть вход через Google. Попробуйте ещё раз.',
          'Could not open Google sign-in. Please try again.',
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
          'Этот адрес уже связан с другим способом входа. Используйте исходный Google-аккаунт.',
          'This email is linked to another sign-in method. Use your original Google account.',
        )
      : authError
        ? t(
            'Вход не завершён. Проверьте Google-аккаунт и попробуйте снова.',
            'Sign-in was not completed. Check your Google account and try again.',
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

  return (
    <div className="landing">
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
            disabled={busy || status === 'loading'}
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
                dark ? ['#0a84ff', '#bf5af2', '#30d158'] : ['#5ac8fa', '#af52de', '#34c759']
              }
              amplitude={0.9}
              blend={0.55}
              speed={0.45}
              opacity={dark ? 0.75 : 0.55}
              lightMode={!dark}
              mouseInteraction={false}
              paused={Boolean(reduced)}
            />
          </div>
          <div className="landing-hero-inner">
            <p className="landing-eyebrow">
              {t('Пространство для важного', 'A little space for what matters')}
            </p>
            <h1 className="landing-title" key={language}>
              <BlurText
                as="span"
                text={t('Больше ясности.', 'A clearer mind.')}
                direction="bottom"
                distance={18}
                blur={8}
                delay={90}
                trigger="load"
              />
              <BlurText
                as="span"
                className="landing-title-accent"
                text={t('Больше жизни.', 'A fuller life.')}
                direction="bottom"
                distance={18}
                blur={8}
                delay={90}
                trigger="load"
              />
            </h1>
            <p className="landing-rotate">
              {t('Одно спокойное место для ', 'One calm place for ')}
              <TextRotate
                key={language}
                texts={PURPOSES[language]}
                className="landing-rotate-word"
              />
            </p>
            <p className="landing-lead">
              {t(
                'Каждый раздел Chronicle — отдельный сайт со своей целью: задачи, привычки, заметки, дневник, расписание, учёба и открытая лаборатория экспериментов. Один вход — и всё под рукой.',
                'Every part of Chronicle is a site with its own purpose: tasks, habits, notes, a diary, a schedule, learning and an open lab of experiments. One sign-in, everything at hand.',
              )}
            </p>
            <div className="landing-actions">
              <button
                type="button"
                className="button button-primary landing-google"
                onClick={login}
                disabled={busy || status === 'loading'}
              >
                <span className="landing-google-mark" aria-hidden="true">
                  G
                </span>
                {googleLabel}
              </button>
              <Link className="button button-secondary landing-secondary" href="/lab">
                {t('Читать эксперименты', 'Read experiments')}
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
            <p className="landing-eyebrow">{t('Отдельные сайты', 'Separate sites')}</p>
            <h2>{t('Каждый раздел — свой сайт.', 'Every space is its own site.')}</h2>
            <p>
              {t(
                'У каждого своя цель, свой цвет и свой экран. Между ними — один док, как на Mac. Нажмите на иконку.',
                'Each has its own purpose, colour and screen. One dock moves you between them, like on a Mac. Tap an icon.',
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
              accentColor="var(--accent)"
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
            <p className="landing-eyebrow">{t('Как устроено', 'How it works')}</p>
            <h2>{t('Спокойно, честно, без лишнего.', 'Calm, honest, nothing extra.')}</h2>
          </header>
          <div className="landing-bento">
            {PRINCIPLES.map((item) => (
              <SpotlightCard
                key={item.icon}
                className={`landing-card ${item.wide ? 'is-wide' : ''}`}
                theme={dark ? 'dark' : 'light'}
                spotlightColor={dark ? 'rgba(10, 132, 255, 0.22)' : 'rgba(10, 132, 255, 0.14)'}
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
            <p className="landing-eyebrow">{t('Открытая лаборатория', 'The open lab')}</p>
            <h2>
              {t('Проверили идею? Расскажите, что вышло.', 'Tested an idea? Tell what happened.')}
            </h2>
            <p>
              {t(
                'Короткие честные отчёты: гипотеза, ход, код, картинки и итог — «сработало», «частично» или «не сработало». Черновик видите только вы; публикуете, когда готовы.',
                'Short, honest write-ups: hypothesis, steps, code, images and a result — worked, partly or did not work. Only you see the draft; publish when you are ready.',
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
                  'Лента только открылась. Первый эксперимент может быть вашим.',
                  'The feed has just opened. The first experiment could be yours.',
                )}
              </p>
            )}
          </div>
        </section>

        <section className="landing-signin" id="signin">
          <div className="landing-signin-card">
            <BorderBeam size={140} duration={11} colorFrom="#0a84ff" colorTo="#bf5af2" />
            <span className="brand-mark">C</span>
            <h2>
              {t('Добро пожаловать', 'Welcome to')}
              <br />
              {t('в ваш Chronicle.', 'your Chronicle.')}
            </h2>
            <p>
              {t(
                'Войдите, чтобы продолжить с того места, где остановились.',
                'Sign in to pick up right where you left off.',
              )}
            </p>
            <button
              type="button"
              className="button button-primary landing-google"
              onClick={login}
              disabled={busy || status === 'loading'}
            >
              <span className="landing-google-mark" aria-hidden="true">
                G
              </span>
              {googleLabel}
            </button>
            <p className="landing-trust">
              <Icon name="shield" size={14} />
              {t(
                'Ваши записи видите только вы — кроме экспериментов, которые вы сами опубликуете.',
                'Only you see your records, except experiments you choose to publish.',
              )}
            </p>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Chronicle © {new Date().getFullYear()}</span>
        <span>{t('Меньше шума. Больше ясности.', 'Less noise. More clarity.')}</span>
      </footer>
    </div>
  )
}
