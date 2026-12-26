'use client'
import { useEffect, useLayoutEffect } from 'react'
import { lookVars } from './looks'

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Pages outside the account in "Matter": the root wears the style while they are open. */
export default function PublicLook({ section }) {
  const wear = () => {
    const root = document.documentElement
    root.dataset.style = 'matter'
    for (const [name, value] of Object.entries(lookVars(section)))
      root.style.setProperty(name, value)
  }
  useIsoLayoutEffect(wear, [section])
  // once more after the page that was left has taken its own style off
  useEffect(wear, [section]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      const root = document.documentElement
      delete root.dataset.style
      for (const name of Object.keys(lookVars('home'))) root.style.removeProperty(name)
    },
    [],
  )
  return null
}
