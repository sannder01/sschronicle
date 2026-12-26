'use client'
// What the sign-in page does, whatever it looks like.
import { useEffect, useState } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { forgetPushCheck } from '../push'

export function useLanding() {
  const { status } = useSession(),
    router = useRouter(),
    params = useSearchParams(),
    [language, setLanguage] = useState('ru'),
    [dark, setDark] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [dismissed, setDismissed] = useState(false),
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
  return {
    t,
    language,
    otherLanguage: () => setLanguage(language === 'ru' ? 'en' : 'ru'),
    dark,
    busy,
    login,
    googleLabel: busy
      ? t('Переходим к Google…', 'Opening Google…')
      : t('Продолжить с Google', 'Continue with Google'),
    message: dismissed ? '' : message,
    dismiss: () => setDismissed(true),
    latest,
  }
}
