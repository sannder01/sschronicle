import { plural } from '@/components/plural'

export const daysText = (n, t) =>
  t(`${n} ${plural(n, ['день', 'дня', 'дней'])}`, `${n} ${n === 1 ? 'day' : 'days'}`)
export const cardsText = (n, t) =>
  t(`${n} ${plural(n, ['карточка', 'карточки', 'карточек'])}`, `${n} ${n === 1 ? 'card' : 'cards'}`)
export function daysLeftText(left, t) {
  if (left < 0) return t('прошёл', 'over')
  if (left === 0) return t('сегодня', 'today')
  if (left === 1) return t('завтра', 'tomorrow')
  return t(`через ${daysText(left, t)}`, `in ${daysText(left, t)}`)
}
