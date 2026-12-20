// Interface styles, picked in Profile. Must match the allowed values in lib/profile.js (settings.style)
export const STYLES = [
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
    about: ['Плоско и строго, как GitHub', 'Flat and strict, like GitHub'],
  },
  {
    key: 'terminal',
    name: ['Терминал', 'Terminal'],
    about: ['Моноширинный шрифт и командная строка', 'Monospace and a command line'],
  },
]
export const STYLE_KEYS = STYLES.map((style) => style.key)
export const styleOf = (value) => (STYLE_KEYS.includes(value) ? value : 'soft')
