import crystal from './crystal.js'
import tiles from './tiles.js'
import hourglass from './hourglass.js'
import wave from './wave.js'
import flipboard from './flipboard.js'
import relief from './relief.js'
import frame from './frame.js'
import book from './book.js'
import stars from './stars.js'
import cat from './cat.js'
import brain from './brain.js'
import tower from './tower.js'
import flask from './flask.js'
import medal from './medal.js'
import slab from './slab.js'
import molecule from './molecule.js'
import room from './room.js'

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
  challenges: {
    build: tower,
    motion: { ease: 'snap', scatter: 0.04, lift: 0.3, swirl: 0.12 },
    update: { ease: 'snap', scatter: 0, lift: 0.3, swirl: 0 },
  },
  board: {
    build: molecule,
    motion: { ease: 'float', scatter: 0.12, lift: 0.04, swirl: 0.2 },
    // the board moves by itself (d3-force); the matter only follows it
    update: { ease: 'smooth', scatter: 0, lift: 0, swirl: 0, ms: 90 },
  },
  lab: {
    build: flask,
    motion: { ease: 'float', scatter: 0.08, lift: 0.1, swirl: 0.8 },
    update: { ease: 'float', scatter: 0, lift: 0.1, swirl: 0.1 },
  },
  brain: {
    build: brain,
    motion: { ease: 'smooth', scatter: 0.1, lift: 0.12, swirl: 0.4 },
    update: { ease: 'smooth', scatter: 0, lift: 0, swirl: 0 },
  },
  office: {
    build: room,
    motion: { ease: 'snap', scatter: 0.08, lift: 0.16, swirl: 0.25 },
    update: { ease: 'float', scatter: 0, lift: 0.35, swirl: 0 },
  },
  progress: {
    build: medal,
    motion: { ease: 'smooth', scatter: 0.1, lift: 0.08, swirl: 0.5 },
    update: { ease: 'snap', scatter: 0.05, lift: 0.05, swirl: 0.05 },
  },
  profile: { build: slab, motion: { ease: 'smooth', scatter: 0.02, lift: 0.1, swirl: 0.1 } },
  cat: { build: cat, motion: { ease: 'float', scatter: 0.06, lift: 0.08, swirl: 0.3 } },
}
