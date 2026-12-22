/**
 * Ranks of a season, by the XP earned in it (min..max). `earned` is the all-time XP that used
 * to unlock the relic before there were seasons: a relic opened that way stays open. `slug` names the relic model in /public/ranks, `glow` its
 * light.
 */
export const RANKS = [
  {
    letter: 'E',
    min: 0,
    max: 150,
    earned: 0,
    ru: 'Первый шаг',
    en: 'Novice Hunter',
    slug: 'e',
    glow: '#a1a1aa',
    relicRu: 'Камень пути',
    relicEn: 'Stone of the path',
  },
  {
    letter: 'D',
    min: 150,
    max: 500,
    earned: 100,
    ru: 'Сила воли',
    en: 'Iron Will',
    slug: 'd',
    glow: '#d08a4e',
    relicRu: 'Железный кристалл',
    relicEn: 'Iron crystal',
  },
  {
    letter: 'C',
    min: 500,
    max: 1200,
    earned: 300,
    ru: 'Стальная решимость',
    en: 'Steel Mind',
    slug: 'c',
    glow: '#8fd3ff',
    relicRu: 'Стальная друза',
    relicEn: 'Steel cluster',
  },
  {
    letter: 'B',
    min: 1200,
    max: 2400,
    earned: 600,
    ru: 'Теневой странник',
    en: 'Shadow Walker',
    slug: 'b',
    glow: '#8b5cf6',
    relicRu: 'Обсидиан теней',
    relicEn: 'Shadow obsidian',
  },
  {
    letter: 'A',
    min: 2400,
    max: 4200,
    earned: 1000,
    ru: 'Командир',
    en: 'Raid Commander',
    slug: 'a',
    glow: '#f2c14e',
    relicRu: 'Жемчужный гироскоп',
    relicEn: 'Pearl gyroscope',
  },
  {
    letter: 'S',
    min: 4200,
    max: 6500,
    earned: 1500,
    ru: 'Монарх',
    en: 'Monarch',
    slug: 's',
    glow: '#c084fc',
    relicRu: 'Коронованный кристалл',
    relicEn: 'Crowned crystal',
  },
  {
    letter: 'SS',
    min: 6500,
    max: 9000,
    earned: 2200,
    ru: 'Повелитель теней',
    en: 'Shadow Sovereign',
    slug: 'ss',
    glow: '#7c3aed',
    relicRu: 'Сердце бездны',
    relicEn: 'Heart of the void',
  },
  {
    letter: 'SSS',
    min: 9000,
    max: Infinity,
    earned: 3000,
    ru: 'Абсолют',
    en: 'Absolute',
    slug: 'sss',
    glow: '#f5d98a',
    relicRu: 'Ядро абсолюта',
    relicEn: 'Absolute core',
  },
]

export function rankFor(xp) {
  const index = RANKS.findLastIndex((rank) => xp >= rank.min)
  const rank = RANKS[index]
  const progress = rank.max === Infinity ? 1 : Math.min(1, (xp - rank.min) / (rank.max - rank.min))
  return { index, rank, progress }
}

/** The best relic ever opened: by the best season, or by all-time XP from before seasons. */
export function bestRank(seasonXps, totalXp) {
  return Math.max(
    ...seasonXps.map((xp) => rankFor(xp).index),
    RANKS.findLastIndex((rank) => totalXp >= rank.earned),
  )
}
