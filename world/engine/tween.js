import { ease as curves } from './math'

/** Timed changes driven by the stage clock. finish() jumps to the end: a click skips a flight. */
export class Tweens {
  list = new Set()
  /** Set by the stage: true when motion is switched off in the settings or the tab is hidden. */
  still = () => false
  onStep = null

  run(ms, step, ease = 'inOut') {
    const curve = typeof ease === 'function' ? ease : curves[ease]
    if (!(ms > 0) || this.still()) {
      step(1)
      this.onStep?.()
      return Object.assign(Promise.resolve(), { stop() {}, finish() {} })
    }
    const one = { start: 0, ms, step, curve }
    const done = new Promise((resolve) => (one.resolve = resolve))
    this.list.add(one)
    step(curve(0))
    return Object.assign(done, {
      stop: () => {
        if (this.list.delete(one)) one.resolve()
      },
      finish: () => this.end(one),
    })
  }

  end(one) {
    if (!this.list.delete(one)) return
    one.step(1)
    this.onStep?.()
    one.resolve()
  }

  tick(now) {
    for (const one of [...this.list]) {
      if (!one.start) one.start = now
      const t = (now - one.start) / one.ms
      if (t >= 1) this.end(one)
      else one.step(one.curve(t))
    }
  }

  finish() {
    for (const one of [...this.list]) this.end(one)
  }
}
