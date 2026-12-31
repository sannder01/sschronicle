'use client'
// How the day was: four little faces drawn with a pen, one of them ringed.
import { MOODS } from '@/lib/diary/format.mjs'

export const MOOD_NAMES = {
  happy: ['Радостно', 'Happy'],
  calm: ['Спокойно', 'Calm'],
  inspired: ['Вдохновение', 'Inspired'],
  tired: ['Усталость', 'Tired'],
}
const HEAD =
  'M12.300 3.200C7.300 3 3.200 6.900 3.100 11.800C3 16.900 6.900 20.900 11.900 20.900C17 21 20.900 17 20.900 12C20.900 7 17.200 3.300 11.500 3.300'
const FEATURES = {
  happy: 'M8.400 9.700v.6M15.600 9.700v.6M7.300 13.600C8.400 17.600 15.500 17.700 16.700 13.500',
  calm: 'M7.200 10.200C8 11 9 11 9.800 10.200M14.200 10.200C15 11 16 11 16.800 10.200M8.800 14.900C10.500 16 13.600 16 15.200 14.800',
  inspired:
    'M7.300 10.600C7.700 8.900 9.300 8.900 9.700 10.600M14.300 10.600C14.700 8.900 16.300 8.900 16.700 10.600M10.200 15.300C10.300 13.500 13.700 13.500 13.800 15.300C13.700 17.200 10.300 17.200 10.200 15.300',
  tired: 'M7 10.400H9.900M14.100 10.400H17M9.200 16C10.300 14.900 13.700 14.900 14.900 16',
}
/** A ring round a word, drawn quickly by hand. */
const RING = 'M66 9C38 2 9 10 6 27C3 45 34 55 62 52C86 50 98 40 95 25C92 11 60 3 33 10'

export function Face({ mood }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={HEAD} />
      <path d={FEATURES[mood]} />
    </svg>
  )
}

/** `note` are the user's own words about the mood. Without `onChange` it is only looked at. */
export function Mood({ mood, note, onChange, t }) {
  const still = !onChange
  return (
    <section className="diary-mood" aria-label={t('Настроение дня', 'Today’s mood')}>
      <div className="diary-faces" role="group" aria-label={t('Настроение', 'Mood')}>
        {MOODS.map((one) => (
          <button
            key={one}
            type="button"
            tabIndex={still ? -1 : undefined}
            aria-pressed={mood === one}
            aria-label={t(...MOOD_NAMES[one])}
            title={still ? undefined : t(...MOOD_NAMES[one])}
            onClick={() => onChange?.({ mood: mood === one ? null : one })}
          >
            <Face mood={one} />
            {mood === one && (
              <svg
                className="diary-ring"
                viewBox="0 0 100 60"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d={RING} />
              </svg>
            )}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={note ?? ''}
        readOnly={still}
        tabIndex={still ? -1 : undefined}
        maxLength={80}
        spellCheck={false}
        autoComplete="off"
        placeholder={mood ? t(...MOOD_NAMES[mood]) : t('Как прошёл день?', 'How was the day?')}
        aria-label={t('Настроение своими словами', 'Mood in your own words')}
        onChange={(event) => onChange?.({ mood_note: event.target.value.replace(/[\r\n]+/g, ' ') })}
      />
    </section>
  )
}
