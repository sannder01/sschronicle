'use client'
import { useEffect } from 'react'
import { motionReduced } from '../motion'
import { matterState, overlay } from './store'

const LONG = 90_000
const SIGNS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']

/** Home left alone for long: the matter curls up and sleeps until something is touched. */
export function useSleepingCat() {
  useEffect(() => {
    let timer = 0,
      asleep = false
    const wake = () => {
      clearTimeout(timer)
      timer = setTimeout(sleep, LONG)
      if (!asleep) return
      asleep = false
      if (matterState().overlay?.name === 'cat') overlay(null)
    }
    const sleep = () => {
      // the timer or another form is on the screen, or nothing should move at all
      if (matterState().overlay || document.hidden || motionReduced()) return wake()
      asleep = true
      overlay('cat', {})
    }
    wake()
    for (const sign of SIGNS) addEventListener(sign, wake, { passive: true, capture: true })
    return () => {
      clearTimeout(timer)
      for (const sign of SIGNS) removeEventListener(sign, wake, { capture: true })
      if (asleep && matterState().overlay?.name === 'cat') overlay(null)
    }
  }, [])
}
