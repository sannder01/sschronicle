// Invented numbers for every form: the trial page shows them, the tests build them.
const line = (n, make) => Array.from({ length: n }, (_, i) => make(i))

export const SAMPLES = {
  habits: {
    days: line(35, (i) => (i % 9 === 4 ? 0 : 0.5 + 0.5 * Math.sin(i * 0.8 + 0.6))),
    now: 0.6,
  },
  schedule: { rows: [{ text: '10:45' }, { text: '2:41', hot: true }] },
  notes: { ratio: 1.4 },
  diary: { share: 0.4, written: true, turn: 1 },
  learning: {
    stars: line(16, (i) => ({
      id: i + 1,
      x: Math.floor(i / 3) + ((i * 7) % 5) * 0.12,
      y: (i % 3) + ((i * 11) % 7) * 0.11,
      state:
        ['done', 'done', 'done', 'done', 'done', 'done', 'now', 'done', 'next', 'now'][i] || 'wait',
    })),
    links: line(13, (i) => [i + 1, i + 4]).concat(line(5, (i) => [i * 3 + 1, i * 3 + 5])),
  },
  challenges: {
    towers: [
      { id: 2, days: 'dddddddddddddd' },
      { id: 1, days: 'ddddmddddddt'.padEnd(30, '.') },
      { id: 3, days: 'ddmdt'.padEnd(21, '.') },
    ],
  },
  board: {
    atoms: line(26, (i) => ({
      id: i + 1,
      folder: i < 5,
      hot: i === 9,
      done: i > 22,
      r: i < 5 ? 14 : 7,
      x: Math.cos(i * 2.4) * (i < 5 ? 260 : 330 + (i % 5) * 160),
      y: Math.sin(i * 2.4) * (i < 5 ? 260 : 330 + (i % 5) * 160),
    })),
    bonds: line(21, (i) => [(i % 5) + 1, i + 6]).concat([
      [1, 2],
      [2, 3],
    ]),
  },
  lab: { level: 0.55, bubbles: 5 },
  brain: { agents: [{ on: true }, { on: false }, { on: true }] },
  office: {
    agents: [
      { id: 1, state: 'working', colour: 0 },
      { id: 2, state: 'waiting', colour: 1 },
      { id: 3, state: 'idle', colour: 2 },
      { id: 4, state: 'working', colour: 3 },
      { id: 5, state: 'idle', colour: 4 },
    ],
    done: 3,
  },
  progress: { letter: 'A', share: 0.62 },
  calendar: {
    days: line(35, (i) => ({
      load: [0, 2, 1, 5, 3, 0, 1, 1, 7, 2, 0, 4, 1, 2, 9, 1, 0, 3][i % 18],
      out: i > 32,
      today: i === 17,
    })),
  },
}
