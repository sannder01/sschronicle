'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

const BackContext = createContext(null)

/** Keeps the list of "one step back" actions: the last one is on the ribbon in the corner and on Esc. */
export function Back({ children }) {
  const [steps, setSteps] = useState([])
  const add = useCallback((step) => {
    setSteps((old) => [...old, step])
    return () => setSteps((old) => old.filter((s) => s !== step))
  }, [])
  const value = useMemo(() => ({ last: steps[steps.length - 1] ?? null, add }), [steps, add])
  const last = value.last
  useEffect(() => {
    if (!last) return
    const key = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open], :popover-open')) return
      const field = document.activeElement
      // the first Esc leaves the line that is being written, the second one steps back
      if (field?.matches('input:not([type=checkbox], [type=radio]), textarea, [contenteditable="true"]')) return field.blur()
      e.preventDefault()
      last.run()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [last])
  return <BackContext.Provider value={value}>{children}</BackContext.Provider>
}

/** While `on`, the corner shows a ribbon with `label` and Esc does the same: useBack(shot === 'table', 'К камину', () => go('room')) */
export function useBack(on, label, run) {
  const { add } = useContext(BackContext)
  const latest = useRef(run)
  latest.current = run
  useEffect(() => (on ? add({ label, run: () => latest.current() }) : undefined), [add, on, label])
}
export const useBackStep = () => useContext(BackContext).last
