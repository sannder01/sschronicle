import Icon from '../Icon'

/** AI apps an agent can be. `color` is a CSS colour; without it the logo follows the text. */
export const APPS = [
  { key: 'claude', name: ['Claude'], logo: 'claude', color: '#d97757' },
  { key: 'codex', name: ['Codex'], logo: 'codex', color: '#5b6cff' },
  { key: 'gemini', name: ['Gemini'], logo: 'gemini', color: '#3186ff' },
  { key: 'gpt', name: ['ChatGPT'], logo: 'openai', color: '#10a37f' },
  { key: 'human', name: ['Человек', 'Human'], icon: 'profile', color: '#8e8e93' },
  { key: 'other', name: ['Другое', 'Other'], icon: 'brain', color: '#8e8e93' },
]
export const APP_BY_KEY = Object.fromEntries(APPS.map((app) => [app.key, app]))

/** The app's own logo (LobeHub Icons, MIT), painted through a mask so one file suits any theme. */
export function AppLogo({ app, size = 22 }) {
  const { logo, icon, color } = APP_BY_KEY[app] || APP_BY_KEY.other
  if (icon) return <Icon name={icon} size={size} />
  const mask = `url(/ai/${logo}.svg) center / contain no-repeat`
  return (
    <span
      className="app-logo"
      aria-hidden="true"
      style={{ width: size, height: size, background: color, mask, WebkitMask: mask }}
    />
  )
}
