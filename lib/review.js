// Spaced repetition for study cards: a small SM-2. Every answer moves the card's next date;
// with an exam ahead the gaps shrink, so each card comes back before it.
import { addDays, daysBetween } from './dates.js'

export const GRADES = ['again', 'hard', 'good', 'easy']

export const NEW_CARD = { interval_days: 0, ease: 2.5, reps: 0, lapses: 0 }

/** card: {interval_days, ease, reps, lapses}. Returns the same fields plus due_on. */
export function schedule(card, grade, today, examDate = null) {
  if (!GRADES.includes(grade)) throw new Error('Invalid grade')
  let { interval_days: interval, ease, reps, lapses } = { ...NEW_CARD, ...card }
  ease = Number(ease)
  if (grade === 'again') {
    if (reps > 0) lapses++
    reps = 0
    interval = 0
    ease = Math.max(1.3, ease - 0.2)
  } else {
    reps++
    if (grade === 'hard') {
      interval = Math.max(1, Math.round(interval * 1.2))
      ease = Math.max(1.3, ease - 0.15)
    } else if (grade === 'good') {
      interval =
        reps === 1 ? 1 : reps === 2 ? 3 : Math.max(interval + 1, Math.round(interval * ease))
    } else {
      interval = reps === 1 ? 3 : Math.max(interval + 2, Math.round((interval || 1) * ease * 1.3))
      ease = Math.min(3.2, ease + 0.15)
    }
    interval = Math.min(interval, 180)
    // before an exam: no gap longer than half of what is left, and never past its eve
    if (examDate) {
      const left = daysBetween(today, examDate)
      if (left > 1) interval = Math.min(interval, Math.max(1, Math.floor(left / 2)))
      else if (left >= 0) interval = Math.min(interval, 1)
    }
  }
  return {
    interval_days: interval,
    ease: Math.round(ease * 100) / 100,
    reps,
    lapses,
    due_on: addDays(today, interval),
  }
}

/** A card counts as known once it has survived a gap of a few days. */
export const isKnown = (card) => card.reps >= 2 && card.interval_days >= 3
