import crystal from './crystal.js'
import tiles from './tiles.js'
import hourglass from './hourglass.js'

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
}
