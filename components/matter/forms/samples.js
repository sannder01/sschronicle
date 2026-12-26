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
  calendar: {
    days: line(35, (i) => ({
      load: [0, 2, 1, 5, 3, 0, 1, 1, 7, 2, 0, 4, 1, 2, 9, 1, 0, 3][i % 18],
      out: i > 32,
      today: i === 17,
    })),
  },
}
