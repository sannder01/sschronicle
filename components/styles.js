// Interface styles, picked in Profile. Must match the allowed values in lib/profile.js (settings.style)
export const STYLES = [
  {
    key: 'matter',
    name: ['Материя', 'Matter'],
    about: ['Всё собрано из живых кубиков', 'Everything is built of living cubes'],
  },
  {
    key: 'vivid',
    name: ['Живой', 'Vivid'],
    about: ['Сияние, частицы и анимации везде', 'Glow, particles and motion everywhere'],
  },
  {
    key: 'soft',
    name: ['Мягкий', 'Soft'],
    about: ['Стекло, мягкие тени и пружины', 'Glass, soft shadows and springs'],
  },
  {
    key: 'plain',
    name: ['Простой', 'Plain'],
    about: ['Чисто и быстро, без анимаций и 3D', 'Clean and fast, no motion or 3D'],
  },
  {
    key: 'terminal',
    name: ['Терминал', 'Terminal'],
    about: ['Моноширинный шрифт и командная строка', 'Monospace and a command line'],
  },
]
export const STYLE_KEYS = STYLES.map((style) => style.key)
/** What everyone starts with. */
export const DEFAULT_STYLE = 'matter'
export const styleOf = (value) => (STYLE_KEYS.includes(value) ? value : DEFAULT_STYLE)

// Phones and tablets: no hover, a finger for a pointer. The terminal needs a keyboard, so there it is PC only
export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
export const PC_ONLY = ['terminal']
/** The style a device actually shows: a PC-only style falls back to soft on a touch screen. */
export const shownStyle = (value, touch) => {
  const style = styleOf(value)
  return touch && PC_ONLY.includes(style) ? 'soft' : style
}
