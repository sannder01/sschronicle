import { Builder, clamp, random, TONE } from './builder.js'

/**
 * Calendar. The month as a model of a town: a block for every day, taller when more waits on
 * it. Today is coloured; days of the months around lie flat.
 * days: [{ load, out, today }] of whole weeks from Monday, id is the day's place from 1.
 */
export default function relief(count, { days = [] } = {}) {
  const rand = random(31),
    build = new Builder(count),
    list = days.length ? days : Array.from({ length: 35 }, () => ({ load: 0 })),
    weeks = Math.ceil(list.length / 7),
    // floors of a day: every record counts, a crowded day does not hide the rest
    floors = (day) =>
      day.out
        ? 0
        : clamp(Math.round(1 + 1.9 * Math.sqrt(day.load || 0) - (day.load ? 0.4 : 0)), 1, 8),
    total = (k, unit) => list.reduce((sum, day) => sum + k * k * Math.max(1, floors(day) * unit), 0)
  let k = 2
  while (k < 8 && total(k + 1, (k + 1) / 5) <= count) k++
  const unit = Math.max(1, Math.round(k / 5)),
    step = k + Math.max(0.7, k * 0.16)
  list.forEach((day, n) => {
    const cx = ((n % 7) - 3) * step,
      cz = (Math.floor(n / 7) - (weeks - 1) / 2) * step,
      high = floors(day) * unit
    for (let h = 0; h < Math.max(1, high); h++)
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++) {
          const thin = high === 0
          build.add(cx + i - (k - 1) / 2, thin ? 0 : h * 0.98 + 0.38, cz + j - (k - 1) / 2, {
            s: thin ? [0.9, 0.2, 0.9] : 0.95,
            tone: day.today ? TONE.ACCENT : 0,
            group: n + 1,
            delay: clamp((n % 7) * 0.09 + Math.floor(n / 7) * 0.05 + h * 0.03 + rand() * 0.1),
          })
        }
  })
  build.shade(1.55, 0.6, 16)
  return build.finish({
    floor: -0.12,
    view: { yaw: -0.42, pitch: 0.66, fov: 16, pad: 1.03 },
    pickMove: [0, k * 0.42, 0],
    live: { kind: 'none', amount: 0 },
  })
}
