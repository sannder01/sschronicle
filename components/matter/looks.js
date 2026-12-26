// How each space is lit: paper behind it, the material, one accent. The page (CSS) and the
// scene (three.js) both read from here, so they can never drift apart.
// l: light theme, d: dark theme; bg: the backdrop, cube: the material, ink: its dark side,
// mark: the accent on cubes, text: the same accent, dark (or pale) enough to read as text.
const DARK_CUBE = '#5a5c64'
export const LOOKS = {
  home: {
    l: { bg: '#dfe1e4', cube: '#f1efeb', ink: '#30323a', mark: '#2743c9', text: '#2540bd' },
    d: { bg: '#111216', cube: DARK_CUBE, ink: '#17181c', mark: '#4a66f2', text: '#93a4ff' },
    light: { dir: [0.75, 1, 0.35], key: 2.1, env: 0.72, shadow: 0.26 },
  },
  // the timer keeps Home's colours; the light comes from the front so no shadow crosses the digits
  focus: {
    l: { bg: '#dfe1e4', cube: '#f1efeb', ink: '#30323a', mark: '#2743c9', text: '#2540bd' },
    d: { bg: '#111216', cube: DARK_CUBE, ink: '#17181c', mark: '#4a66f2', text: '#93a4ff' },
    light: { dir: [-0.35, 1, 0.75], key: 2.1, env: 0.72, shadow: 0.2 },
  },
  tasks: {
    l: { bg: '#e3e1de', cube: '#f3f1ee', ink: '#35302d', mark: '#cf3d1c', text: '#b03313' },
    d: { bg: '#141211', cube: '#5e5a57', ink: '#1a1716', mark: '#e2512d', text: '#ff9274' },
    light: { dir: [-0.7, 0.9, 0.4], key: 2.2, env: 0.7, shadow: 0.24 },
  },
  habits: {
    l: { bg: '#d9e1dd', cube: '#eef0ec', ink: '#26332e', mark: '#0f7357', text: '#0c614a' },
    d: { bg: '#0e1412', cube: '#525c58', ink: '#141b18', mark: '#1b9d78', text: '#6fd0b0' },
    light: { dir: [0.95, 0.5, 0.3], key: 2.3, env: 0.66, shadow: 0.22 },
  },
  challenges: {
    l: { bg: '#e6e1d5', cube: '#f3efe5', ink: '#383124', mark: '#b87610', text: '#80500a' },
    d: { bg: '#15120c', cube: '#605a4e', ink: '#1b1811', mark: '#c98a22', text: '#e9b661' },
    light: { dir: [-0.85, 0.8, 0.15], key: 2.4, env: 0.62, shadow: 0.24 },
  },
  schedule: {
    // pale digits on dark plates, in both themes
    l: { bg: '#dcdddb', cube: '#efeee9', ink: '#1f2020', mark: '#f0b000', text: '#6f4f00' },
    d: { bg: '#0f1010', cube: '#d4d3ce', ink: '#1b1c1c', mark: '#f2b61c', text: '#f4c549' },
    light: { dir: [0.2, 0.8, 0.9], key: 1.9, env: 0.6, shadow: 0.3 },
  },
  board: {
    l: { bg: '#e0dfe7', cube: '#f0eff3', ink: '#2e2b3a', mark: '#5b43b0', text: '#523c9f' },
    d: { bg: '#121118', cube: '#585663', ink: '#18161f', mark: '#7a61d6', text: '#b5a4f7' },
    light: { dir: [0.5, 1, 0.6], key: 2, env: 0.74, shadow: 0.16 },
  },
  learning: {
    l: { bg: '#dbe2ea', cube: '#f0f2f4', ink: '#26313d', mark: '#1a62b3', text: '#17569c' },
    d: { bg: '#0a0f16', cube: '#4b5563', ink: '#111821', mark: '#5b9ce6', text: '#9cc6f6' },
    light: { dir: [-0.4, 0.8, 0.9], key: 1.9, env: 0.7, shadow: 0 },
  },
  calendar: {
    l: { bg: '#e3e3d8', cube: '#f1f0e8', ink: '#31331f', mark: '#6b7d14', text: '#4f5d0c' },
    d: { bg: '#11120c', cube: '#595b4d', ink: '#181910', mark: '#8ea02c', text: '#c4d267' },
    light: { dir: [1, 0.45, -0.25], key: 2.6, env: 0.58, shadow: 0.26 },
  },
  notes: {
    l: { bg: '#ebebe8', cube: '#f6f5f2', ink: '#2f3034', mark: '#3a3c43', text: '#2f3137' },
    d: { bg: '#141414', cube: '#56565a', ink: '#1a1a1b', mark: '#c9c8c2', text: '#dcdbd6' },
    light: { dir: [0.4, 0.9, 0.7], key: 1.8, env: 0.8, shadow: 0.14 },
  },
  diary: {
    l: { bg: '#e6dedd', cube: '#f8f3ef', ink: '#3b2b2f', mark: '#a03354', text: '#8d2947' },
    d: { bg: '#151011', cube: '#63575a', ink: '#1b1516', mark: '#c04a6d', text: '#f0a0b6' },
    light: { dir: [-0.8, 0.7, 0.2], key: 2, env: 0.76, shadow: 0.2 },
  },
  lab: {
    l: { bg: '#d8e2e3', cube: '#eef2f1', ink: '#22343a', mark: '#0a7d8e', text: '#07636f' },
    d: { bg: '#0b1314', cube: '#4e5c5e', ink: '#11191b', mark: '#17a0b3', text: '#70d3e0' },
    light: { dir: [-0.6, 0.8, -0.5], key: 2.3, env: 0.7, shadow: 0.2 },
  },
  brain: {
    l: { bg: '#e6dfdc', cube: '#f3edea', ink: '#3a2c2d', mark: '#bd4a60', text: '#9c3249' },
    d: { bg: '#151011', cube: '#62585a', ink: '#1a1516', mark: '#d65f76', text: '#f7a3b0' },
    light: { dir: [0.6, 1, 0.5], key: 2.1, env: 0.7, shadow: 0.18 },
  },
  progress: {
    l: { bg: '#e2dfd4', cube: '#f0ede4', ink: '#35301f', mark: '#a07a1c', text: '#6b5010' },
    d: { bg: '#131109', cube: '#5c584b', ink: '#191710', mark: '#c49a35', text: '#e6c678' },
    light: { dir: [0.5, 0.7, 0.9], key: 2.3, env: 0.75, shadow: 0.24, rough: 0.42 },
  },
  profile: {
    l: { bg: '#e2e3e5', cube: '#efeff0', ink: '#30343a', mark: '#55606f', text: '#434d5b' },
    d: { bg: '#121316', cube: '#54575d', ink: '#17191c', mark: '#7f8ca0', text: '#b7c2d1' },
    light: { dir: [0.4, 1, 0.3], key: 1.8, env: 0.78, shadow: 0.2 },
  },
  office: {
    l: { bg: '#dde2da', cube: '#efefe9', ink: '#2c3428', mark: '#46782f', text: '#365f23' },
    d: { bg: '#0f130e', cube: '#565c52', ink: '#151a14', mark: '#62a046', text: '#a3d68c' },
    light: { dir: [0.8, 1, 0.2], key: 2.2, env: 0.72, shadow: 0.24 },
  },
}
// eight colours for things that need their own: agents in the office, folders on the board
export const OWN = {
  l: ['#d2573a', '#2f6fc0', '#3b8f63', '#c99322', '#7a58b8', '#c4527f', '#3f9aa3', '#7b7f88'],
  d: ['#e26a4c', '#4f8fe0', '#52ae7e', '#dcaa3e', '#9675d6', '#dc6d98', '#56b6bf', '#9a9ea8'],
}

const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const bright = (hex) =>
  [0.2126, 0.7152, 0.0722].reduce(
    (sum, share, i) => sum + share * channel(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255),
    0,
  )
/** Words on the accent: white or almost black, whichever is read more easily. */
export const wordsOn = (hex) => (1.05 / (bright(hex) + 0.05) >= 4.5 ? '#ffffff' : '#121110')

/** What the engine wants to know about a space in one theme. */
export function lookFor(key, theme = 'light') {
  const look = LOOKS[key] || LOOKS.home,
    side = theme === 'dark' ? 'd' : 'l',
    c = look[side],
    dark = side === 'd'
  return {
    base: c.cube,
    ink: c.ink,
    accent: c.mark,
    own: OWN[side],
    dir: look.light.dir,
    key: look.light.key * (dark ? 1.25 : 1),
    env: look.light.env * (dark ? 0.8 : 1),
    shadow: look.light.shadow * (dark ? 1.9 : 1),
    rough: look.light.rough ?? 0.62,
    glow: dark ? 0.9 : 0.35,
  }
}

/** The same colours for the page: both themes at once, CSS picks one by data-theme. */
export function lookVars(key) {
  const { l, d } = LOOKS[key] || LOOKS.home
  return {
    '--ml-bg': l.bg,
    '--ml-cube': l.cube,
    '--ml-ink': l.ink,
    '--ml-mark': l.mark,
    '--ml-text': l.text,
    '--ml-on': wordsOn(l.mark),
    '--md-bg': d.bg,
    '--md-cube': d.cube,
    '--md-ink': d.ink,
    '--md-mark': d.mark,
    '--md-text': d.text,
    '--md-on': wordsOn(d.mark),
  }
}

/** Plain script for the first paint, so the page never flashes another space's paper. */
export function rootLookScript() {
  const all = Object.fromEntries(Object.keys(LOOKS).map((key) => [key, lookVars(key)]))
  return `try{var L=${JSON.stringify(all)},r=document.documentElement,v=L[location.pathname.split('/')[2]]||L.home;for(var k in v)r.style.setProperty(k,v[k])}catch(e){}`
}
