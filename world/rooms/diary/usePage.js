'use client'
// One day of the diary: what the server has, what is written now, and the quiet saving between them.
import { useCallback, useEffect, useRef, useState } from 'react'
import { DiaryWriter } from '@/lib/diary/autosave.mjs'
import { cardColor, emptyDiary, textToRich } from '@/lib/diary/format.mjs'
import { useStore } from '../../data/store'
import { useWorld } from '../../ui/context'

export const LIST = '/api/diary'
export const urlOf = (day) => `/api/diary/${day}`

/** Remarks of the first diaries become scraps stuck on the sheet. */
function modern(document) {
  if (!document.cards?.length || document.stickers?.length) return null
  return {
    cards: [],
    stickers: document.cards.map((card, i) => ({
      id: `s${Date.now().toString(36)}${i}`, kind: 'note', x: i % 2 ? 0.52 : 0.04, y: 330 + Math.floor(i / 2) * 190, rot: ((i % 3) - 1) * 1.5, w: 220,
      color: cardColor(card.color) === 'white' ? 'blue' : 'yellow', text: card.text.slice(0, 600),
    })),
  }
}

/**
 * → { page, ready, error, retry, update(patch), status, save(), resolve('server' | 'local'), conflict, dirty, storageError, version, turnKey }
 * page is the document of the day; until the answer comes it is the copy seen before, or an empty one.
 */
export function usePage(day) {
  const store = useStore()
  const { user } = useWorld()
  const userId = user?.id
  const [state, setState] = useState({ day, snap: null, error: null })
  const writer = useRef(null)
  const [times, setTimes] = useState(0)

  useEffect(() => {
    let gone = false
    let own = null
    const url = urlOf(day)
    setState({ day, snap: null, error: null })
    const start = (entry) => {
      let storage = null
      try {
        storage = window.sessionStorage
      } catch {
        // a private window may refuse; then only the server keeps the page
      }
      own = writer.current = new DiaryWriter({
        entry,
        userId,
        storage,
        request: async (body) => {
          const saved = await store.api(url, { method: 'PUT', body })
          store.set(url, saved)
          store.set(LIST, (list) => {
            if (!list) return list
            const row = { entry_date: saved.entry_date, updated_at: saved.updated_at, version: saved.version, preview: saved.document.text.replace(/\s+/g, ' ').slice(0, 120), mood: saved.document.mood, mood_note: saved.document.mood_note }
            return [row, ...list.filter((r) => r.entry_date !== row.entry_date)].sort((a, b) => b.entry_date.localeCompare(a.entry_date))
          })
          store.refresh('/api/hub')
          return saved
        },
        onChange: (snap) => !gone && setState((old) => ({ ...old, day, snap, error: null })),
      })
      const better = !own.conflict && modern(own.document)
      setState({ day, snap: own.snapshot(), error: null })
      if (better) own.update(better)
    }
    store.load(url).then((entry) => {
      if (gone) return
      const { error } = store.item(url).state
      if (error || !entry) setState({ day, snap: null, error: error ?? new Error('empty') })
      else start(entry)
    })
    const leave = (e) => {
      if (!own?.dirty) return
      e.preventDefault()
      e.returnValue = ''
    }
    const hide = () => document.hidden && own?.flush()
    const flush = () => own?.flush()
    const online = () => own?.flush(true)
    window.addEventListener('beforeunload', leave)
    window.addEventListener('pagehide', flush)
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hide)
    return () => {
      gone = true
      window.removeEventListener('beforeunload', leave)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', hide)
      if (writer.current === own) writer.current = null
      own?.dispose()
    }
  }, [day, store, userId, times])

  const mine = state.day === day ? state : { day, snap: null, error: null }
  const seen = store.peek(urlOf(day))
  const { snap } = mine
  return {
    day,
    page: snap?.document ?? seen?.document ?? null,
    ready: !!snap,
    error: mine.error,
    version: snap?.version ?? seen?.version ?? 0,
    status: snap?.status ?? 'saved',
    dirty: !!snap?.dirty,
    conflict: snap?.conflict ?? null,
    storageError: !!snap?.storageError,
    failure: snap?.status === 'error' ? writer.current?.error : null,
    update: useCallback((patch) => writer.current?.update(patch), []),
    save: useCallback(() => writer.current?.flush(true), []),
    resolve: useCallback((choice) => writer.current?.resolve(choice), []),
    retry: useCallback(() => setTimes((n) => n + 1), []),
  }
}

export const blank = emptyDiary()
export const richOf = (page) => page?.rich ?? textToRich(page?.text ?? '')
