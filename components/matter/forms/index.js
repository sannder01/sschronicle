import crystal from './crystal.js'
import tiles from './tiles.js'
import hourglass from './hourglass.js'
import wave from './wave.js'
import flipboard from './flipboard.js'
import relief from './relief.js'
import frame from './frame.js'
import book from './book.js'
import stars from './stars.js'

/**
 * Every space's form, and how the matter moves when it goes there. `update` is how it moves
 * when only the numbers change (the same motion when left out).
 */
export const FORMS = {
  home: { build: crystal, motion: { ease: 'smooth', scatter: 0.12, lift: 0.1, swirl: 0.55 } },
  tasks: { build: tiles, motion: { ease: 'snap', scatter: 0.05, lift: 0.22, swirl: 0.1 } },
  focus: {
    build: hourglass,
    motion: { ease: 'float', scatter: 0.06, lift: 0.05, swirl: 0.9 },
    // a second passes: the cube falls through the neck
    update: { ease: 'fall', scatter: 0, lift: 0, swirl: 0, funnel: 1, ms: 760 },
  },
  habits: {
    build: wave,
    motion: { ease: 'float', scatter: 0.05, lift: 0.16, swirl: 0.15 },
    update: { ease: 'float', scatter: 0, lift: 0, swirl: 0 },
  },
  schedule: {
    build: flipboard,
    motion: { ease: 'snap', scatter: 0.04, lift: 0.06, swirl: 0.1 },
    // plates turn over where they are
    update: { ease: 'smooth', scatter: 0, lift: 0, swirl: 0, ms: 720 },
  },
  calendar: {
    build: relief,
    motion: { ease: 'snap', scatter: 0.04, lift: 0.3, swirl: 0.05 },
    update: { ease: 'smooth', scatter: 0, lift: 0.12, swirl: 0 },
  },
  notes: { build: frame, motion: { ease: 'smooth', scatter: 0.03, lift: 0, swirl: 0.1 } },
  diary: {
    build: book,
    motion: { ease: 'float', scatter: 0.05, lift: 0.18, swirl: 0.2 },
    update: { ease: 'float', scatter: 0, lift: 0.3, swirl: 0 },
  },
  learning: {
    build: stars,
    motion: { ease: 'float', scatter: 0.2, lift: 0.05, swirl: 0.35 },
    update: { ease: 'smooth', scatter: 0.05, lift: 0.05, swirl: 0 },
  },
}
