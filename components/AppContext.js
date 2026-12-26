'use client'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { api } from '@/lib/client'
import { Toaster, toast } from 'sonner'
import { ACCENT_KEYS } from './accents'
import { DEFAULT_STYLE, shownStyle, TOUCH_QUERY } from './styles'
const AppContext = createContext(null)
const defaults = {
  theme: 'system',
  language: 'ru',
  timezone: 'UTC',
  animations: true,
  reduce_transparency: false,
  daily_quests: true,
  accent: 'graphite',
  style: DEFAULT_STYLE,
}
// true on phones and tablets; false while rendering on the server and during hydration
function useTouchScreen() {
  return useSyncExternalStore(
    (onChange) => {
      const media = matchMedia(TOUCH_QUERY)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => matchMedia(TOUCH_QUERY).matches,
    () => false,
  )
}

export function AppProvider({ initialUser, initialProfile = null, children }) {
  const [profile, setProfileState] = useState(initialProfile),
    [profileError, setProfileError] = useState(null),
    [resolvedTheme, setResolvedTheme] = useState('light'),
    request = useRef(0)
  const setProfile = useCallback((value) => {
    request.current++
    setProfileState(value)
    setProfileError(null)
  }, [])
  const refreshProfile = useCallback(async () => {
    const current = ++request.current
    try {
      const result = await api('/api/profile')
      if (current === request.current) {
        setProfileState(result)
        setProfileError(null)
      }
      return result
    } catch (error) {
      if (current === request.current) setProfileError(error)
      return null
    }
  }, [])
  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])
  const settings = useMemo(() => ({ ...defaults, ...profile?.settings }), [profile?.settings])
  const touch = useTouchScreen(),
    style = shownStyle(settings.style, touch),
    // the plain style is static by design, like GitHub; the others follow the motion setting
    motion = settings.animations && style !== 'plain'
  useEffect(() => {
    const root = document.documentElement,
      media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const next = settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme
      if (root.dataset.theme && root.dataset.theme !== next && motion) {
        root.classList.add('accent-transition')
        setTimeout(() => root.classList.remove('accent-transition'), 450)
      }
      root.dataset.theme = next
      setResolvedTheme(next)
    }
    apply()
    media.addEventListener('change', apply)
    root.lang = settings.language
    root.dataset.motion = motion ? 'on' : 'off'
    root.dataset.transparency = settings.reduce_transparency ? 'reduced' : 'full'
    return () => media.removeEventListener('change', apply)
  }, [settings, motion])
  // Interface style: matter, vivid, soft, plain or terminal (styles live in app/styles/*.css)
  // the transition paints later, so it reads the latest style: a phone flips terminal to soft
  // right after hydration, and a stale transition must not flip it back
  const wantedStyle = useRef(style)
  wantedStyle.current = style
  useEffect(() => {
    const root = document.documentElement,
      apply = () => (root.dataset.style = wantedStyle.current)
    if (
      root.dataset.style &&
      root.dataset.style !== style &&
      motion &&
      document.startViewTransition
    )
      document.startViewTransition(apply)
    else apply()
  }, [style, motion])
  // public pages (landing, sign-in) always use the default look
  useEffect(() => () => delete document.documentElement.dataset.style, [])
  // Accent: cross-fade colours smoothly when the user picks a new one
  const accent = ACCENT_KEYS.includes(settings.accent) ? settings.accent : 'graphite'
  useEffect(() => {
    const root = document.documentElement
    if (root.dataset.accent && root.dataset.accent !== accent && settings.animations) {
      root.classList.add('accent-transition')
      const id = setTimeout(() => root.classList.remove('accent-transition'), 450)
      root.dataset.accent = accent
      return () => {
        clearTimeout(id)
        root.classList.remove('accent-transition')
      }
    }
    root.dataset.accent = accent
  }, [accent, settings.animations])
  // Toasts by sonner: stacked, swipe to dismiss, spring physics
  const notify = useCallback((message, type = 'success') => {
    if (type === 'error') toast.error(message)
    else toast.success(message)
  }, [])
  const language = settings.language,
    t = useCallback((ru, en) => (language === 'en' ? (en ?? ru) : ru), [language])
  const value = useMemo(
    () => ({
      user: profile?.user || initialUser,
      profile,
      settings,
      language,
      t,
      theme: resolvedTheme,
      style,
      touch,
      refreshProfile,
      setProfile,
      profileError,
      notify,
    }),
    [
      profile,
      initialUser,
      settings,
      language,
      t,
      resolvedTheme,
      style,
      touch,
      refreshProfile,
      setProfile,
      profileError,
      notify,
    ],
  )
  return (
    <AppContext.Provider value={value}>
      {children}
      <Toaster
        position="bottom-center"
        theme={resolvedTheme}
        offset={28}
        mobileOffset={{ bottom: 'calc(96px + env(safe-area-inset-bottom))' }}
        gap={8}
        visibleToasts={3}
        duration={4000}
        toastOptions={{ className: 'chronicle-toast' }}
      />
    </AppContext.Provider>
  )
}
export const useApp = () => useContext(AppContext)
