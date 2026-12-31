'use client'
// One day of the diary: what the server has, what is written now and the quiet saving between them.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { DiaryWriter } from '@/lib/diary/autosave.mjs'
import { cardColor, emptyDiary, textToRich } from '@/lib/diary/format.mjs'
import { makeDrafts, saveNow } from './drafts'

const stay = (event) => {
    event.preventDefault()
    event.returnValue = ''
  },
  // they wait outside of the diary: he may get up from the desk and even go to the site
  drafts = makeDrafts((some) =>
    window[some ? 'addEventListener' : 'removeEventListener']('beforeunload', stay),
  )

/** Remarks in the margins of the first diaries become notes stuck on the sheet. */
function modern({ cards, stickers }) {
  if (!cards?.length || stickers?.length) return null
  return {
    cards: [],
    stickers: cards.map((card, i) => ({
      id: `s${Date.now().toString(36)}${i}`,
      kind: 'note',
      x: i % 2 ? 0.52 : 0.04,
      y: 330 + Math.floor(i / 2) * 190,
      rot: ((i % 3) - 1) * 1.5,
      w: 220,
      color: cardColor(card.color) === 'white' ? 'blue' : 'yellow',
      text: card.text.slice(0, 600),
    })),
  }
}

/** The draft of this very version: nobody has changed the page since, it only has to be saved. */
function goesOn({ key, storage, conflict }) {
  try {
    return !!conflict && JSON.parse(storage.getItem(key)).version === conflict.version
  } catch {
    return false
  }
}

/**
 * The page of the day and its writer. `page` is the document; `ready` tells that it may be written
 * in; `epoch` grows when the words were replaced from outside and the editor must read them again.
 * `onSaved(row)` gets the new line for the list of pages. `lost` are the pages he has left, and they
 * could not be saved: `[{ day, conflict }]`.
 */
export function usePage(day, shelf, userId, onSaved) {
  const [state, setState] = useState({ day: null, snap: null, error: null }),
    [times, setTimes] = useState(0),
    [epoch, setEpoch] = useState(0),
    waiting = useSyncExternalStore(drafts.on, drafts.lost, drafts.lost),
    lost = useMemo(() => waiting.filter(({ user }) => user === userId), [waiting, userId]),
    writer = useRef(null),
    told = useRef(onSaved)
  told.current = onSaved

  useEffect(() => {
    if (!day) return undefined
    let gone = false,
      own = null
    const mind = {
      async request(body) {
        const saved = await shelf.save(day, body),
          { text, mood, mood_note } = saved.document
        told.current?.({
          entry_date: day,
          updated_at: saved.updated_at,
          version: saved.version,
          preview: text.replace(/\s+/g, ' ').slice(0, 120),
          mood,
          mood_note,
        })
        return saved
      },
      onChange: (snap) => !gone && setState({ day, snap, error: null }),
    }
    const start = (entry) => {
      let storage = null
      try {
        storage = window.sessionStorage
      } catch {
        // a private window may refuse; then only this tab and the server keep the page
      }
      own = writer.current = new DiaryWriter({ entry, userId, storage, ...mind })
      if (goesOn(own)) own.resolve('local')
      const better = !own.conflict && modern(own.document)
      setState({ day, snap: own.snapshot(), error: null })
      if (better) own.update(better)
    }
    // he has written here before, and the server does not have it yet: that page goes on
    const kept = drafts.take(userId, day)
    if (kept) {
      own = writer.current = Object.assign(kept, mind)
      setState({ day, snap: own.snapshot(), error: null })
      saveNow(own)
    } else
      shelf.load(day).then(
        (entry) => !gone && start(entry),
        (error) => !gone && setState({ day, snap: null, error }),
      )
    const leave = (event) => own?.dirty && stay(event),
      flush = () => own?.flush(),
      hide = () => document.hidden && own?.flush(),
      online = () => own && saveNow(own)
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
      if (own) drafts.keep(userId, day, own)
    }
  }, [day, shelf, userId, times])
  useEffect(() => {
    const again = () => drafts.retry(userId)
    again()
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [userId])

  const mine = state.day === day ? state : { snap: null, error: null },
    { snap } = mine
  return {
    page: snap?.document ?? null,
    ready: !!snap,
    error: mine.error,
    epoch,
    version: snap?.version ?? 0,
    status: snap?.status ?? 'saved',
    conflict: snap?.conflict ?? null,
    /** The draft cannot be kept in this browser, and the server does not have it yet. */
    fragile: !!snap?.dirty && !!snap?.storageError,
    failure: snap?.status === 'error' ? writer.current?.error : null,
    lost,
    /** What he has written on a page that is not open and not saved yet. */
    draft: useCallback((other) => drafts.of(userId, other)?.document ?? null, [userId]),
    update: useCallback((patch) => writer.current?.update(patch), []),
    /**
     * For what takes a moment. The function it returns changes the page that is open now, even when
     * he has turned it: `change(document)` gives what is new there.
     */
    hold: useCallback(() => {
      const own = writer.current
      return (change) => {
        const open = writer.current,
          one = open?.key === own?.key ? open : (drafts.of(userId, day) ?? own)
        if (!one) return
        one.update(change(one.document))
        if (one !== open) drafts.keep(userId, day, one)
      }
    }, [day, userId]),
    /** This page and all the others that wait. */
    save: useCallback(() => {
      if (writer.current) saveNow(writer.current)
      drafts.retry(userId)
    }, [userId]),
    resolve: useCallback(async (choice) => {
      await writer.current?.resolve(choice)
      if (choice === 'server') setEpoch((n) => n + 1)
    }, []),
    retry: useCallback(() => setTimes((n) => n + 1), []),
  }
}

export const blank = emptyDiary()
export const richOf = (page) => page?.rich ?? textToRich(page?.text ?? '')
