// Minimal iCalendar (RFC 5545) reader for LMS calendars (Moodle "Export calendar", Google, …):
// VEVENT → { uid, title, category, start: {date,time}|null } in the user's time zone.

/** Unfolds continuation lines and splits "NAME;PARAM=V:VALUE". */
function lines(text) {
  const raw = String(text).replace(/\r\n?/g, '\n').split('\n')
  const out = []
  for (const line of raw) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length)
      out[out.length - 1] += line.slice(1)
    else if (line) out.push(line)
  }
  return out.map((line) => {
    // the value starts after the first ':' that is not inside a quoted parameter
    let quoted = false,
      at = -1
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted
      else if (line[i] === ':' && !quoted) {
        at = i
        break
      }
    }
    if (at < 0) return { name: line.toUpperCase(), params: {}, value: '' }
    const [name, ...rawParams] = line.slice(0, at).split(';')
    const params = {}
    for (const p of rawParams) {
      const eq = p.indexOf('=')
      if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '')
    }
    return { name: name.toUpperCase(), params, value: line.slice(at + 1) }
  })
}

export function unescapeText(value) {
  return value.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
}

function parts(date, timeZone) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const p = (t) => f.find((x) => x.type === t).value
  return { date: `${p('year')}-${p('month')}-${p('day')}`, time: `${p('hour')}:${p('minute')}` }
}

/** Wall-clock time in a zone → UTC instant (two-pass offset correction, DST-safe enough). */
function zonedToUtc(y, mo, d, h, mi, s, timeZone) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s)
  let t = guess
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(t), timeZone)
    const shown = Date.parse(`${p.date}T${p.time}:00Z`)
    t += guess - shown
  }
  return new Date(t)
}

function validZone(zone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone }).format()
    return true
  } catch {
    return false
  }
}

/** DTSTART/DTEND/DUE value → { date, time|null } in `timeZone`, or null if unreadable. */
export function readDate(prop, timeZone) {
  if (!prop) return null
  const v = prop.value.trim()
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (m || prop.params.VALUE === 'DATE') {
    if (!m) return null
    return { date: `${m[1]}-${m[2]}-${m[3]}`, time: null }
  }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/)
  if (!m) return null
  const [, y, mo, d, h, mi, s = '0', z] = m
  let instant
  if (z) instant = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s))
  else if (prop.params.TZID && validZone(prop.params.TZID))
    instant = zonedToUtc(+y, +mo, +d, +h, +mi, +s, prop.params.TZID)
  else return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` } // floating time: as written
  if (!Number.isFinite(instant.getTime())) return null
  return parts(instant, timeZone)
}

/** Parses all VEVENTs (and VTODOs with a due date). */
export function parseIcs(text, { timeZone = 'UTC', limit = 1000 } = {}) {
  const events = []
  let cur = null
  for (const l of lines(text)) {
    if (l.name === 'BEGIN' && (l.value === 'VEVENT' || l.value === 'VTODO')) cur = { props: {} }
    else if (l.name === 'END' && (l.value === 'VEVENT' || l.value === 'VTODO') && cur) {
      const p = cur.props
      const title = unescapeText(p.SUMMARY?.value || '').trim()
      const uid = (p.UID?.value || '').trim()
      if (title && uid)
        events.push({
          uid: uid.slice(0, 300),
          title: title.slice(0, 400),
          category: unescapeText(p.CATEGORIES?.value || '')
            .split(',')[0]
            .trim()
            .slice(0, 100),
          start: readDate(p.DUE || p.DTSTART, timeZone),
        })
      cur = null
      if (events.length >= limit) break
    } else if (cur && !cur.props[l.name]) cur.props[l.name] = l
  }
  return events
}

/**
 * Whether a calendar event is worth a task. LMS calendars (Moodle) also carry every class's
 * attendance session and the moment a quiz opens: neither is something to do, so they are left out.
 */
export function isTaskEvent(event) {
  const title = String(event?.title || '').trim()
  if (/^attendance\b/i.test(title)) return false
  if (/\bopens$/i.test(title)) return false
  return true
}
