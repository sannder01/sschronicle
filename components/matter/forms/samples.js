// Invented numbers for every form: the trial page shows them, the tests build them.
const line = (n, make) => Array.from({ length: n }, (_, i) => make(i))

export const SAMPLES = {
  habits: {
    days: line(35, (i) => (i % 9 === 4 ? 0 : 0.5 + 0.5 * Math.sin(i * 0.8 + 0.6))),
    now: 0.6,
  },
  schedule: { rows: [{ text: '10:45' }, { text: '2:41', hot: true }] },
  calendar: {
    days: line(35, (i) => ({
      load: [0, 2, 1, 5, 3, 0, 1, 1, 7, 2, 0, 4, 1, 2, 9, 1, 0, 3][i % 18],
      out: i > 32,
      today: i === 17,
    })),
  },
}
