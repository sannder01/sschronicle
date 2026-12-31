// The pages he has left before the server had them. Each one waits here with its own writer as long
// as the tab is open, also when he has got up from the desk. When he comes back to such a page, the
// same writer goes on with it: two of them never save one day.

/** Saves it now, also after an error. What was sent before may still fail for the old reason: once more. */
export async function saveNow(writer) {
  const late = !!writer.running
  return (await writer.flush(true)) || (late && !writer.conflict && (await writer.flush(true)))
}

/** `onSome(true)` is told that some page waits here, `onSome(false)` that none does. */
export function makeDrafts(onSome = () => {}) {
  const all = new Map(),
    ears = new Set(),
    keyOf = (user, day) => `${user} ${day}`
  let lost = []
  const tell = () => {
    const next = [...all.values()]
      .filter(({ failed }) => failed)
      .map(({ user, day, writer }) => ({ user, day, conflict: !!writer.conflict }))
      .sort((a, b) => a.day.localeCompare(b.day))
    onSome(all.size > 0)
    if (!next.length && !lost.length) return
    lost = next
    for (const ear of ears) ear()
  }
  const save = async (one) => {
    const done = await saveNow(one.writer),
      key = keyOf(one.user, one.day)
    if (all.get(key) !== one) return done // he has come back to it
    if (done) all.delete(key)
    else one.failed = true
    tell()
    return done
  }
  return {
    /** `ear` is called when lost() has changed. */
    on(ear) {
      ears.add(ear)
      return () => ears.delete(ear)
    },
    /** Those that could not be saved: `[{ user, day, conflict }]`, the same array until it changes. */
    lost: () => lost,
    /** The writer of a page that waits here. */
    of: (user, day) => all.get(keyOf(user, day))?.writer ?? null,
    /** The same, but he opens this page now: it waits no longer. */
    take(user, day) {
      const one = all.get(keyOf(user, day))
      if (!one) return null
      all.delete(keyOf(user, day))
      tell()
      return one.writer
    },
    /** He leaves the page: it is saved now, or it waits here. */
    async keep(user, day, writer) {
      if (!writer.dirty) return true
      const one = { user, day, writer, failed: false }
      all.set(keyOf(user, day), one)
      tell()
      return save(one)
    },
    /** Once more. A page that has changed elsewhere waits for his choice. */
    retry: (user) =>
      Promise.all(
        [...all.values()].filter((one) => one.user === user && !one.writer.conflict).map(save),
      ),
  }
}
