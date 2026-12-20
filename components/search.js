'use client'
// Quick search (Ctrl+K): anything can ask for it, the shell opens it.
export const OPEN_SEARCH = 'chronicle:open-search'
// the tasks page opens a task's editor when search picks it
export const OPEN_TASK = 'chronicle:open-task'

export function openSearch() {
  window.dispatchEvent(new Event(OPEN_SEARCH))
}
