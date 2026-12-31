// The days of the diary that this window has read, between the server and the open page.
const urlOf = (day) => `/api/diary/${day}`
const FRESH = 45000 // a day read this long ago may have been changed on another device

/**
 * Days that were read lately: the next page is ready before its sheet is turned.
 * `request(url, options)` asks the server, see lib/client.js.
 */
export function makeShelf(request) {
  const days = new Map()
  const take = (day) => {
    const kept = days.get(day)
    return kept && performance.now() - kept.at < FRESH ? kept : null
  }
  const shelf = {
    /** What is known of the day right now, even if it is a little old. */
    peek: (day) => days.get(day)?.entry ?? null,
    put: (day, entry) =>
      days.set(day, { entry, at: performance.now(), coming: Promise.resolve(entry) }),
    load(day) {
      const kept = take(day)
      if (kept) return kept.coming
      const coming = request(urlOf(day)).then((entry) => {
        const now = days.get(day)
        // the page was saved while this answer was on its way
        if (now?.coming !== coming) return now?.entry ?? entry
        shelf.put(day, entry)
        return entry
      })
      days.set(day, { entry: shelf.peek(day), at: performance.now(), coming })
      coming.catch(() => {
        if (days.get(day)?.coming === coming) days.delete(day)
      })
      return coming
    },
    save: (day, body) =>
      request(urlOf(day), { method: 'PUT', body }).then((entry) => {
        shelf.put(day, entry)
        return entry
      }),
    list: () => request('/api/diary'),
    forget: (day) => days.delete(day),
  }
  return shelf
}
