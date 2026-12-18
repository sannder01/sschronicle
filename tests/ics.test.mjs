import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTaskEvent, parseIcs, readDate, unescapeText } from '../lib/ics.mjs'

const MOODLE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2023100900//EN',
  'BEGIN:VEVENT',
  'UID:1234@lms.example.edu',
  'SUMMARY:Assignment 3: Newton\\, secant methods is due',
  'DESCRIPTION:Upload a PDF.\\nLate work is not accepted.',
  'CLASS:PUBLIC',
  'LAST-MODIFIED:20261201T101010Z',
  'DTSTAMP:20261201T101010Z',
  'DTSTART:20261215T175900Z',
  'DTEND:20261215T175900Z',
  'CATEGORIES:Computational Mathematics',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:all-day-1',
  'SUMMARY:Exam week',
  'DTSTART;VALUE=DATE:20261220',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:tz-1',
  'SUMMARY:Lecture with a very long title that goes on and',
  '  continues on a folded line',
  'DTSTART;TZID=Europe/Berlin:20260710T090000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:no uid is skipped',
  'DTSTART:20261215T175900Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

test('Moodle events: UTC deadline in the user zone, category, escapes', () => {
  const [a] = parseIcs(MOODLE, { timeZone: 'Asia/Almaty' })
  assert.equal(a.uid, '1234@lms.example.edu')
  assert.equal(a.title, 'Assignment 3: Newton, secant methods is due')
  assert.equal(a.category, 'Computational Mathematics')
  // 17:59 UTC is 22:59 in Almaty (UTC+5)
  assert.deepEqual(a.start, { date: '2026-12-15', time: '22:59' })
})

test('a UTC deadline can move to the next day', () => {
  const [a] = parseIcs(MOODLE, { timeZone: 'Asia/Tokyo' })
  assert.deepEqual(a.start, { date: '2026-12-16', time: '02:59' })
})

test('all-day dates, TZID times and folded lines', () => {
  const events = parseIcs(MOODLE, { timeZone: 'UTC' })
  assert.equal(events.length, 3) // the event without UID is skipped
  assert.deepEqual(events[1].start, { date: '2026-12-20', time: null })
  assert.equal(
    events[2].title,
    'Lecture with a very long title that goes on and continues on a folded line',
  )
  // 09:00 in Berlin in summer (UTC+2) is 07:00 UTC
  assert.deepEqual(events[2].start, { date: '2026-07-10', time: '07:00' })
})

test('readDate: floating time stays as written, junk is null', () => {
  assert.deepEqual(readDate({ value: '20261201T083000', params: {} }, 'Asia/Almaty'), {
    date: '2026-12-01',
    time: '08:30',
  })
  assert.equal(readDate({ value: 'tomorrow', params: {} }, 'UTC'), null)
  assert.equal(readDate(undefined, 'UTC'), null)
})

test('unescapeText', () => {
  assert.equal(unescapeText('a\\,b\\;c\\\\d\\ne'), 'a,b;c\\d\ne')
})

test('limit stops early', () => {
  assert.equal(parseIcs(MOODLE, { limit: 1 }).length, 1)
})

test('GitHub OIDC claims: only the notify workflow of this repo on main', async () => {
  const { allowedClaims } = await import('../lib/github-oidc.js')
  const ok = {
    repository: 'me/app',
    ref: 'refs/heads/main',
    workflow_ref: 'me/app/.github/workflows/notify.yml@refs/heads/main',
  }
  assert.equal(allowedClaims(ok, 'me/app'), true)
  assert.equal(allowedClaims({ ...ok, repository: 'evil/app' }, 'me/app'), false)
  assert.equal(allowedClaims({ ...ok, ref: 'refs/heads/feature' }, 'me/app'), false)
  assert.equal(
    allowedClaims(
      { ...ok, workflow_ref: 'me/app/.github/workflows/checks.yml@refs/heads/main' },
      'me/app',
    ),
    false,
  )
  assert.equal(allowedClaims(null, 'me/app'), false)
})

test('isTaskEvent leaves out attendance and quiz openings', () => {
  assert.equal(isTaskEvent({ title: 'Attendance (Group SE-2537)' }), false)
  assert.equal(isTaskEvent({ title: 'Attendance' }), false)
  assert.equal(isTaskEvent({ title: 'Quiz 1 opens' }), false)
  assert.equal(isTaskEvent({ title: 'Quiz 1 closes' }), true)
  assert.equal(isTaskEvent({ title: 'Assignment1_NoSQL Classification is due' }), true)
  assert.equal(isTaskEvent({ title: 'Lab 1. Cable Crimping is due' }), true)
})

test('parseIcs gives each event a link', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:112@lms.example.edu',
    'SUMMARY:Lab 1 is due',
    'DESCRIPTION:Lab 1 [1]\\n\\nLinks:\\n[1] https://lms.example.edu/mod/assign/view.php?id=7\\n',
    'DTSTART:20261220T185900Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:391198@lms.example.edu',
    'SUMMARY:Assignment 1 is due',
    'DTSTART:20261220T070000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:abc-def@google.com',
    'SUMMARY:Party',
    'URL:javascript:alert(1)',
    'DTSTART:20261220T070000Z',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const [lab, assignment, party] = parseIcs(ics)
  assert.equal(lab.url, 'https://lms.example.edu/mod/assign/view.php?id=7')
  assert.equal(
    assignment.url,
    'https://lms.example.edu/calendar/view.php?view=day&time=1797750000#event_391198',
  )
  assert.equal(party.url, null)
})
