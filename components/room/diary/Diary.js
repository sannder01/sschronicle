'use client'
// The diary of the 3D room is one book: it lies on the desk, opens, and he writes in it. While he
// writes, the living pages of the site lie on the sheets of the 3D book, seen at the same angle
// (lens.js). When the book moves, they give their ink to its paper (paint.js) and go out of the way.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Icon from '@/components/Icon'
import { api } from '@/lib/client'
import { addDays, daysBetween, displayDate, todayInZone } from '@/lib/dates'
import { flat, isSingle, matrix3d, through } from './lens'
import { Pages } from './Pages'
import { paint } from './paint'
import { PhotoView } from './PhotoView'
import { DaySide, WordSide } from './Spread'
import { newSticker } from './Stickers'
import { PenTools, WordTools } from './Tools'
import { makeShelf } from './shelf'
import { blank, usePage } from './usePage'
import './diary.css'

const [FIRST, LAST] = ['0001-01-01', '9999-12-31'],
  HAND = 'chronicle:room-hand',
  SIDES = ['left', 'right'],
  APPEAR = 160,
  // letters are parts of the width of a page: 28 of them lie across it, 21 on a phone
  ACROSS = { wide: 28, one: 21 },
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
  frame = () => new Promise((done) => requestAnimationFrame(done))

function useToday(timezone) {
  const [today, setToday] = useState(() => todayInZone(timezone))
  useEffect(() => {
    const look = () => setToday(todayInZone(timezone)),
      timer = setInterval(look, 30000)
    look()
    return () => clearInterval(timer)
  }, [timezone])
  return today
}

/** The size of a page on the screen when the book lies open, also while the camera is on its way. */
function measure(book) {
  const corners = book.corners(true),
    one = isSingle(innerWidth, innerHeight),
    [, , low, far] = corners.right,
    w = Math.round(Math.hypot(low[0] - far[0], low[1] - far[1])),
    h = Math.round((w * book.size.h) / book.size.w),
    em = w / (one ? ACROSS.one : ACROSS.wide)
  return { one, w, h, em, line: Math.round(em * 1.5) }
}

/**
 * `book` is the 3D book (engine/room.js). `phase`: 'going' while he sits down and the book opens,
 * 'here' when it lies open, 'leaving' and '' when he has got up. `onReady(true)`: the pages lie on
 * it. `onClosed`: they have given their ink back, the book may be shut.
 */
export default function Diary({ book, user, language, timezone, phase, onReady, onClosed }) {
  const t = useCallback((ru, en) => (language === 'en' ? en : ru), [language]),
    today = useToday(timezone),
    [shelf] = useState(() => makeShelf(api)),
    [day, setDay] = useState(null),
    [size, setSize] = useState(null),
    // 'away', 'open' or 'moving': whose are the words now, of the site or of the 3D book
    [stage, setStage] = useState('away'),
    [still, setStill] = useState(null), // the pages that are only drawn
    [side, setSide] = useState(1), // the page a narrow window shows
    [hand, setHand] = useState('pen'),
    [pen, setPenState] = useState({ on: false, color: 'ink', width: 4 }),
    [words, setWords] = useState(null),
    [fresh, setFresh] = useState(null),
    [list, setList] = useState({ rows: null, error: null }),
    [dialog, setDialog] = useState(null),
    [note, setNote] = useState(null), // a short message over the book
    [keys, setKeys] = useState(false), // the keyboard of a phone is open
    pages = useRef([]),
    stills = useRef([]),
    flats = useRef([]),
    scroll = useRef(null),
    grip = useRef(null), // the sheet that he pulls
    bar = useRef(null), // the tools below
    pan = useRef(0), // how far the page is moved up, over the keyboard of a phone
    finish = useRef(null), // ends the line that is being drawn
    work = useRef(null), // the words are on the paper and the book is at work: a press waits for it
    wanted = useRef(null), // what the last of those presses has asked for: a day or 'close'
    goal = useRef(null) // the day the last press has asked for
  const setPen = useCallback((change) => setPenState((now) => ({ ...now, ...change })), []),
    say = useCallback((text) => setNote({ text, at: Date.now() }), [])

  useEffect(() => {
    if (!note) return undefined
    const timer = setTimeout(() => setNote(null), 6500)
    return () => clearTimeout(timer)
  }, [note])
  useEffect(() => {
    try {
      if (localStorage.getItem(HAND) === 'print') setHand('print')
    } catch {
      // without a memory of the browser the hand is the usual one
    }
  }, [])

  const saved = useCallback(
      (row) =>
        setList(({ rows, error }) => ({
          rows:
            rows &&
            [row, ...rows.filter((one) => one.entry_date !== row.entry_date)].sort((a, b) =>
              b.entry_date.localeCompare(a.entry_date),
            ),
          error,
        })),
      [],
    ),
    own = usePage(day, shelf, user.id, saved),
    page = own.page ?? blank

  // what the slow steps below must see as it is now, not as it was when they began
  const now = useRef({})
  now.current = { day, stage, own, page, size, hand, side, phase, dialog, pen }

  // ---- the living pages on the paper of the book

  const place = useCallback(() => {
    const { size: s } = now.current
    if (!s || now.current.phase !== 'here') return
    const corners = book.corners(),
      // the tools and the keyboard of a phone cover the lower part of the window
      seen = window.visualViewport,
      cover = seen ? Math.max(0, Math.round(innerHeight - seen.height - seen.offsetTop)) : 0,
      low = innerHeight - cover - (s.one ? (bar.current?.offsetHeight ?? 50) + 18 : 0),
      // an iPhone also moves what is seen of the window, so the place below says nothing of its keys
      typing = s.one && !!seen && innerHeight - seen.height * seen.scale > 120,
      // over the keyboard the page is read from its very top
      up = typing ? Math.round(corners.right[0][1] + book.pan - 8 - seen.offsetTop) : 0
    if (Math.abs(up - pan.current) > 1 || (!up && pan.current))
      book.look({ pan: (pan.current = up) })
    setKeys(typing)
    SIDES.forEach((name, i) => {
      const m = flat(s.w, s.h, corners[name]),
        cut = Math.max(0, s.h - through(m, innerWidth / 2, low)[1])
      flats.current[i] = m
      const one = pages.current[i]
      if (!one) return
      one.style.transform = matrix3d(m)
      one.style.setProperty('--cut', `${Math.round(cut)}px`)
    })
    document.documentElement.style.setProperty('--diary-cover', `${Math.round(cover)}px`)
  }, [book])

  useLayoutEffect(() => {
    const again = () => {
      const next = measure(book)
      setSize((old) =>
        old && old.w === next.w && old.h === next.h && old.one === next.one ? old : next,
      )
      place()
    }
    book.onMove = again
    const { visualViewport: seen } = window
    seen?.addEventListener('resize', place)
    seen?.addEventListener('scroll', place)
    return () => {
      book.onMove = null
      seen?.removeEventListener('resize', place)
      seen?.removeEventListener('scroll', place)
      document.documentElement.style.removeProperty('--diary-cover')
    }
  }, [book, place])
  useLayoutEffect(place, [size, day, stage, side, pen.on, place])
  // when the keyboard has come, the line he writes must be seen above it
  useEffect(() => {
    if (!keys || !words) return undefined
    const timer = setTimeout(() => {
      if (words.editor.isFocused) words.editor.commands.scrollIntoView()
    }, 350)
    return () => clearTimeout(timer)
  }, [keys, words])

  /** Where an event of the mouse is inside of a flat `element` of a page, in its own pixels. */
  const spot = useCallback((event, element) => {
    const root = element.closest('.diary-page')
    let [x, y] = through(
      flats.current[SIDES.indexOf(root.dataset.side)],
      event.clientX,
      event.clientY,
    )
    x -= element.clientLeft
    y -= element.clientTop
    for (let one = element; one && one !== root; one = one.offsetParent) {
      const box = one.offsetParent
      x -= one.offsetLeft + (box?.clientLeft ?? 0) - (box?.scrollLeft ?? 0)
      y -= one.offsetTop + (box?.clientTop ?? 0) - (box?.scrollTop ?? 0)
    }
    return [x, y]
  }, [])

  const show = (value) => {
    for (const one of pages.current) one?.toggleAttribute('data-shown', value)
  }

  // ---- ink: pictures of the pages for the paper of the 3D book

  // they live as long as the 3D book does: the video card has a copy of each
  const canvases = () =>
    (book.ink ??= {
      now: [0, 1].map(() => document.createElement('canvas')),
      next: [0, 1].map(() => document.createElement('canvas')),
      lines: document.createElement('canvas'),
      ruled: '',
    })
  const sharp = () => Math.min(2.6, devicePixelRatio * 1.5, 1500 / now.current.size.w)
  /** A page that could not be drawn is blank for a second: the sheets must turn all the same. */
  const draw = (one, into) => {
    try {
      paint(one, into, sharp())
    } catch (error) {
      console.error('[Room] page', error)
    }
  }
  /**
   * Draws a day that is not open: `into` are canvases of its left and right page. It waits for its
   * photos no longer than `patience`: they will come with the living page.
   */
  const press = async (which, document_, into, patience = 700) => {
    await null // an effect may not draw at once
    flushSync(() => setStill({ day: which, page: document_ ?? blank }))
    const all = stills.current.filter(Boolean)
    await Promise.race([
      wait(patience),
      Promise.all([
        document.fonts.ready,
        ...all.flatMap((one) =>
          [...one.querySelectorAll('img')].map((image) => image.decode().catch(() => {})),
        ),
      ]),
    ])
    all.slice(0, 2).forEach((one, i) => draw(one, into[i]))
    const { lines } = canvases(),
      ruled = `${document_?.paper} ${now.current.size.w}`
    if (canvases().ruled !== ruled) draw(all[2], lines)
    canvases().ruled = ruled
    setStill(null)
  }
  /** The living pages give their ink to the book, and the book shows it in the same frame. */
  const giveBack = () => {
    const { now: mine, lines } = canvases()
    pages.current.forEach((one, i) => draw(one, mine[i]))
    book.write({ left: mine[0], right: mine[1], lines })
    book.draw()
    show(false)
  }
  /** `own` is the work that ends with it, see visit(). */
  const takeOver = async (own) => {
    setStage('open')
    // the page has just been put together: let it be drawn before the ink goes
    await frame()
    await frame()
    if (work.current !== own) return
    place()
    show(true)
    book.fade(0, APPEAR)
    book.taken = true
    onReady?.(true)
    work.current = null
    const more = wanted.current
    wanted.current = null
    if (more === 'close') close()
    else if (more) visit(more)
  }

  // ---- he comes to the desk and leaves it

  const [pressed, setPressed] = useState(null) // the day whose ink the shut book has
  useEffect(() => {
    if (phase === 'going' || phase === 'here') {
      // a page that could not be saved is opened first
      setDay((old) => old ?? own.lost[0]?.day ?? today)
      setSize((old) => old ?? measure(book))
    } else {
      grip.current?.end()
      work.current = wanted.current = null
      show(false)
      book.taken = false
      setStage('away')
      setDialog(null)
      setPen({ on: false })
      setPressed(null)
      setDay(null)
      setSide(1)
      book.look({ side: 1, pan: (pan.current = 0) }, true)
      onReady?.(false)
    }
    // the day the book was opened stays, even if midnight comes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === 'going' || phase === 'here'])

  const known = !!day && !!size && (own.ready || !!own.error)
  useEffect(() => {
    if (!known || pressed || stage !== 'away') return undefined
    let gone = false
    const { now: mine } = canvases()
    press(day, own.page, mine, 2000).then(() => {
      if (gone) return
      book.write({ left: mine[0], right: mine[1], lines: canvases().lines })
      setPressed(day)
    })
    return () => (gone = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, pressed, stage, day])
  useEffect(() => {
    if (phase === 'here' && pressed && stage === 'away') takeOver((work.current = {}))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pressed, stage])

  // he has opened the book to write: the pen is already at the paper (a phone would raise its keys)
  const begun = useRef(false)
  useEffect(() => {
    if (stage === 'away') begun.current = false
    if (stage !== 'open' || !words || begun.current) return
    begun.current = true
    if (!matchMedia('(pointer: coarse)').matches && !now.current.size.one)
      words.editor.commands.focus('end', { scrollIntoView: false })
  }, [stage, words])

  /** Its words are on the paper: the book may be shut. */
  const shut = () => {
    work.current = wanted.current = null
    book.taken = false
    setStage('away')
    onClosed()
  }
  const close = () => {
    if (work.current) return void (wanted.current = 'close')
    finish.current?.()
    now.current.own.save()
    if (now.current.stage === 'open') giveBack()
    shut()
  }

  // ---- other days

  /**
   * The book turns to another day. `to` is the page a narrow window shows there. `hold` is called
   * when the sheet is in the hand that pulls it, see grab() below. Presses add up: while the book is
   * at work the last of them waits, and the book goes on to that day at once.
   */
  const visit = async (next, { hold, to } = {}) => {
    if (!next || next < FIRST || next > LAST) return
    if (work.current) {
      if (!hold) wanted.current = goal.current = next
      return
    }
    if (now.current.stage !== 'open') return
    goal.current = next
    if (next === now.current.day) return
    const own = (work.current = {}),
      mine = canvases()
    finish.current?.()
    document.activeElement?.blur?.()
    flushSync(() => setStage('moving'))
    for (let first = true; next; first = false) {
      const there = next,
        { day: from, own: writer } = now.current,
        far = Math.abs(daysBetween(from, there)),
        page_ =
          writer.draft(there) ??
          (await Promise.race([shelf.load(there).catch(() => null), wait(260)]))?.document
      if (work.current !== own) return
      await press(there, page_, mine.next)
      if (work.current !== own) return
      if (first) giveBack()
      const turned = book.turn({
        dir: there > from ? 1 : -1,
        count: Math.min(5, 1 + Math.floor(Math.log2(far))),
        next: { left: mine.next[0], right: mine.next[1] },
        held: first && !!hold,
        ...(wanted.current ? { ms: 420 } : null),
      })
      const watch = () => {
        if (to === undefined) return
        setSide(to)
        book.look({ side: to })
      }
      if (first && hold) hold(watch)
      else if (first) watch()
      const over = await turned
      if (work.current !== own) return
      if (over) {
        ;[mine.now, mine.next] = [mine.next, mine.now]
        setPen({ on: false })
        flushSync(() => setDay(there))
      }
      // the words of that day may still be on their way: then its page comes with them
      for (const end = performance.now() + 2000; performance.now() < end; await frame()) {
        const { ready, error } = now.current.own
        if (ready || error || wanted.current || work.current !== own) break
      }
      if (work.current !== own) return
      if (wanted.current === 'close') return shut()
      next = wanted.current === now.current.day ? null : wanted.current
      wanted.current = null
    }
    takeOver(own)
  }
  // quick presses add up: each one goes on from the day the last one has asked for
  const step = (by) => visit(addDays((work.current && goal.current) || day, by))
  useEffect(() => {
    if (stage !== 'open' || !day) return undefined
    const timer = setTimeout(() => {
      for (const by of [1, -1]) {
        const near = (by < 0 && day === FIRST) || (by > 0 && day === LAST) ? null : addDays(day, by)
        if (near) shelf.load(near).catch(() => {})
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [day, stage, shelf])

  /** One page on, as they are read: on a narrow window left, right, then the next day. */
  const leaf = (by) => {
    if (!size.one) return step(by)
    const to = side + by
    if (to === 0 || to === 1) {
      setSide(to)
      return book.look({ side: to })
    }
    return visit(addDays((work.current && goal.current) || day, by), { to: by > 0 ? 0 : 1 })
  }

  // ---- keys and fingers

  /** A sheet is pulled by its edge with a mouse, and anywhere with a finger. */
  const grab = (event) => {
    const finger = event.pointerType === 'touch',
      { target, pointerId } = event
    if (grip.current || work.current || event.button || stage !== 'open' || pen.on) return
    if (
      !(finger
        ? !target.closest('input, textarea, .tableWrapper, [data-live]')
        : target.matches('.diary-edge'))
    )
      return
    const own = { x: event.clientX, y: event.clientY, at: event.timeStamp, p: 0 },
      wide = size.one ? innerWidth * 0.9 : size.w * 2
    let turn = 0,
      ready = null, // moves the camera to the new page
      gone = false
    const drop = () => {
      const over = own.p > 0.36 || own.quick
      if (over) ready()
      book.drop(over)
    }
    const move = (e) => {
      if (e.pointerId !== pointerId) return
      if (!finger && !e.buttons) return end() // it was let go where the page could not see it
      const [dx, dy] = [e.clientX - own.x, e.clientY - own.y]
      if (!turn) {
        if (Math.hypot(dx, dy) < 9) return
        // up and down is to scroll the text
        if (finger && Math.abs(dy) > Math.abs(dx)) return end()
        turn = dx < 0 ? 1 : -1
        const to = size.one ? side + turn : -1
        if (to === 0 || to === 1) {
          leaf(turn)
          return end()
        }
        visit(addDays(day, turn), {
          to: size.one ? (turn > 0 ? 0 : 1) : undefined,
          hold(watch) {
            ready = watch
            if (gone) drop()
            else book.pull(own.p)
          },
        })
      }
      const way = Math.max(0, Math.min(1, (-dx * turn) / wide))
      own.quick = -dx * turn > 40 && (-dx * turn) / Math.max(1, e.timeStamp - own.at) > 0.45
      own.p = Math.acos(1 - 2 * way) / Math.PI
      if (ready) book.pull(own.p)
    }
    // without a pointer: another window has come before this one, or the diary is shut
    const end = ({ pointerId: which = pointerId } = {}) => {
      if (which !== pointerId) return
      removeEventListener('pointermove', move)
      for (const name of ['pointerup', 'pointercancel', 'blur']) removeEventListener(name, end)
      grip.current = null
      gone = true
      if (ready) drop()
    }
    grip.current = { end }
    addEventListener('pointermove', move)
    for (const name of ['pointerup', 'pointercancel', 'blur']) addEventListener(name, end)
  }
  useEffect(() => () => grip.current?.end(), [])

  const run = useRef(null)
  run.current = { close, leaf }
  useEffect(() => {
    if (stage === 'away') return undefined
    const key = (event) => {
      // the editor of the text keeps Escape to itself, though it does nothing with it
      const kept = event.key === 'Escape' && event.target.isContentEditable
      if ((event.defaultPrevented && !kept) || event.isComposing) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (document.querySelector('dialog[open], [popover]:popover-open')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (now.current.pen.on) return setPen({ on: false })
        return run.current.close()
      }
      const by = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[event.key]
      if (
        !by ||
        event.target.closest?.(
          'input, textarea, [contenteditable="true"], .diary-grip, .diary-stamp, [role=radiogroup]',
        )
      )
        return
      event.preventDefault()
      run.current.leaf(by)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [stage, setPen])

  const stick = (emoji) => {
    const { page: mine, own: writer } = now.current,
      box = scroll.current,
      stickers = mine.stickers ?? []
    if (stickers.length >= 40)
      return say(t('Не больше 40 наклеек на странице', 'Up to 40 stickers per page'))
    const one = newSticker({
      emoji,
      list: stickers,
      top: box.scrollTop,
      end: box.scrollTop + box.clientHeight,
      wide: box.clientWidth,
    })
    writer.update({ stickers: [...stickers, one] })
    setFresh(one.id)
  }
  const loadList = useCallback(() => {
    setList(({ rows }) => ({ rows, error: null }))
    shelf.list().then(
      (rows) => setList({ rows, error: null }),
      (error) => setList({ rows: null, error }),
    )
  }, [shelf])

  const edit = {
    update: own.update,
    hold: own.hold,
    finish,
    epoch: own.epoch,
    pen,
    setPen,
    spot,
    say,
    scroll,
    fresh,
    openPhoto: (at) => setDialog({ photo: at }),
    onEditor: setWords,
  }
  const look = size && {
      width: size.w,
      height: size.h,
      fontSize: size.em,
      '--line': `${size.line}px`,
    },
    // the margins of a page, see .diary-in in diary.css
    wide = size ? size.em * ((size.one ? ACROSS.one : ACROSS.wide) - 4.6) : 0,
    common = { language, t, wide },
    open = stage !== 'away' && phase === 'here'
  return (
    <>
      {still && look && (
        <div className="diary-stills" aria-hidden="true" inert>
          {[
            <DaySide key="left" day={still.day} page={still.page} {...common} />,
            <WordSide key="right" day={still.day} page={still.page} {...common} />,
            <WordSide
              key="lines"
              day={still.day}
              page={{ ...blank, paper: still.page.paper }}
              {...common}
            >
              <span />
            </WordSide>,
          ].map((content, i) => (
            <div
              key={content.key}
              ref={(one) => (stills.current[i] = one)}
              className="diary-page"
              data-hand={hand}
              data-side={SIDES[i] ?? 'right'}
              data-blank={i === 2 || undefined}
              style={look}
            >
              {content}
            </div>
          ))}
        </div>
      )}
      {day &&
        look &&
        phase === 'here' &&
        SIDES.map((name, i) => (
          <section
            key={name}
            ref={(one) => (pages.current[i] = one)}
            className="diary-page"
            data-hand={hand}
            data-side={name}
            style={look}
            inert={stage !== 'open' || (size.one && side !== i)}
            aria-label={i ? t('Запись', 'The entry') : t('День', 'The day')}
            onPointerDown={grab}
          >
            <i className="diary-edge" data-live="" />
            {i ? (
              <WordSide day={day} page={page} {...common} edit={own.ready ? edit : undefined}>
                {own.ready ? null : (
                  <p className="diary-wait">
                    {own.error
                      ? t('Страница не открылась', 'The page did not open')
                      : t('Открываем страницу…', 'Opening the page…')}
                  </p>
                )}
              </WordSide>
            ) : (
              <DaySide day={day} page={page} {...common} edit={own.ready ? edit : undefined} />
            )}
          </section>
        ))}
      {open && (
        <div className="diary-ui" data-stage={stage} data-keys={keys || undefined}>
          <nav className="diary-top" aria-label={t('Страницы дневника', 'Diary pages')}>
            <button
              type="button"
              aria-label={t('Предыдущий день', 'Previous day')}
              disabled={day === FIRST}
              onClick={() => step(-1)}
            >
              <Icon name="back" size={18} />
            </button>
            <button
              type="button"
              className="diary-pick"
              title={t('Мои страницы', 'My pages')}
              onClick={() => {
                loadList()
                setDialog({ pages: true })
              }}
            >
              {day === today
                ? t('Сегодня', 'Today')
                : displayDate(day, language, {
                    month: 'long',
                    ...(day.slice(0, 4) === today.slice(0, 4) ? null : { year: 'numeric' }),
                  })}
              <span className="diary-sr">, {t('Мои страницы', 'My pages')}</span>
              <Icon name="chevron" size={14} style={{ rotate: '90deg' }} />
            </button>
            <button
              type="button"
              aria-label={t('Следующий день', 'Next day')}
              disabled={day === LAST}
              onClick={() => step(1)}
            >
              <Icon name="chevron" size={18} />
            </button>
            {day !== today && (
              <button type="button" className="diary-now" onClick={() => visit(today)}>
                {t('К сегодня', 'To today')}
              </button>
            )}
          </nav>
          <div className="diary-end">
            <Status own={own} t={t} />
            <button
              type="button"
              onClick={close}
              aria-label={t('Закрыть дневник', 'Close the diary')}
            >
              <kbd aria-hidden="true">Esc</kbd>
              <span>{t('Закрыть дневник', 'Close the diary')}</span>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="diary-bottom" ref={bar}>
            {size.one && (
              <div className="diary-sides" role="group" aria-label={t('Страница', 'Page')}>
                {[t('День', 'Day'), t('Запись', 'Entry')].map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={side === i}
                    onClick={() => side !== i && leaf(i - side)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            {pen.on ? (
              <PenTools
                pen={pen}
                setPen={setPen}
                strokes={page.strokes}
                onChange={(strokes) => own.update({ strokes })}
                t={t}
              />
            ) : (
              (!size.one || side === 1) && (
                <WordTools
                  words={words}
                  onSticker={stick}
                  look={{ paper: page.paper, hand }}
                  setLook={({ paper, hand: next }) => {
                    if (paper) own.update({ paper })
                    if (!next) return
                    setHand(next)
                    try {
                      localStorage.setItem(HAND, next)
                    } catch {
                      // it will be asked again next time
                    }
                  }}
                  t={t}
                />
              )
            )}
          </div>
        </div>
      )}
      {(open || own.lost.length > 0) && <Trouble own={own} open={open} language={language} t={t} />}
      {note && (
        <p className="diary-say" role="status" key={note.at}>
          {note.text}
        </p>
      )}
      {dialog?.pages && (
        <Pages
          day={day}
          today={today}
          list={list.rows ?? undefined}
          error={list.error}
          onRetry={loadList}
          onPick={(next) => {
            setDialog(null)
            visit(next)
          }}
          onClose={() => setDialog(null)}
          t={t}
          language={language}
        />
      )}
      {dialog?.photo !== undefined && page.photos?.[dialog.photo] && (
        <PhotoView
          photos={page.photos}
          at={dialog.photo}
          onMove={(photo) => setDialog({ photo })}
          onRemove={(id) => {
            const photos = page.photos.filter((one) => one.id !== id)
            own.update({ photos })
            setDialog(photos.length ? { photo: Math.min(dialog.photo, photos.length - 1) } : null)
          }}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </>
  )
}

function Status({ own, t }) {
  if (!own.ready) return null
  const text = {
    saved: own.version ? t('Сохранено', 'Saved') : t('Новая страница', 'A fresh page'),
    pending: t('Есть изменения', 'Unsaved changes'),
    saving: t('Сохраняем…', 'Saving…'),
    error: t('Не сохранено', 'Not saved'),
    conflict: t('Выберите версию', 'Choose a version'),
    recovered: t('Выберите версию', 'Choose a version'),
  }[own.status]
  return (
    <p className="diary-status" data-status={own.status} role="status">
      {text}
    </p>
  )
}

/** Something is wrong with the page, and only he can decide what to do. */
function Trouble({ own, open, language, t }) {
  const { error, conflict, failure, fragile, status, lost } = own
  if (lost.length && !(open && (error || conflict || status === 'error'))) {
    const dates = lost.map(({ day }) => displayDate(day, language, { month: 'long' })).join(', '),
      one = lost.length === 1,
      clash = lost.every((page) => page.conflict)
    return (
      <div className="diary-trouble" role="alert">
        <p>
          <b>
            {one
              ? t(`Страница за ${dates} не сохранена.`, `The page of ${dates} is not saved.`)
              : t(`Страницы не сохранены: ${dates}.`, `These pages are not saved: ${dates}.`)}
          </b>{' '}
          {!clash
            ? t(
                'Не закрывайте вкладку, пока нет связи.',
                'Keep this tab open until you are online.',
              )
            : one
              ? t(
                  'Она изменилась в другом окне: откройте её и выберите версию.',
                  'It changed in another window: open it and choose a version.',
                )
              : t(
                  'Они изменились в другом окне: откройте их и выберите версии.',
                  'They changed in another window: open them and choose the versions.',
                )}
        </p>
        {!clash && (
          <button type="button" onClick={own.save}>
            {t('Сохранить ещё раз', 'Save again')}
          </button>
        )}
      </div>
    )
  }
  if (!open) return null
  if (error)
    return (
      <div className="diary-trouble" role="alert">
        <p>
          {error.status === 401
            ? t(
                'Сессия истекла. Войдите в Chronicle снова.',
                'Your session expired. Sign in to Chronicle again.',
              )
            : t(
                'Страница не открылась. Проверьте подключение.',
                'The page did not open. Check your connection.',
              )}
        </p>
        <button type="button" onClick={own.retry}>
          {t('Повторить', 'Retry')}
        </button>
      </div>
    )
  if (conflict)
    return (
      <div className="diary-trouble" role="alert">
        <p>
          <b>
            {status === 'recovered'
              ? t('На устройстве есть черновик.', 'There is a draft on this device.')
              : t('Страница изменилась в другом окне.', 'This page changed in another window.')}
          </b>{' '}
          {t(
            'Сейчас в книге ваш текст, а сохранено другое:',
            'The book shows your text, but something else is saved:',
          )}
        </p>
        <blockquote>
          {conflict.document?.text?.trim().slice(0, 240) || t('Пустая страница', 'An empty page')}
        </blockquote>
        <button type="button" onClick={() => own.resolve('local')}>
          {t('Сохранить мой вариант', 'Keep my version')}
        </button>
        <button type="button" onClick={() => own.resolve('server')}>
          {t('Открыть сохранённую', 'Use the saved page')}
        </button>
      </div>
    )
  if (status === 'error') {
    const code = failure?.status
    return (
      <div className="diary-trouble" role="alert">
        <p>
          {code === 401
            ? t(
                'Сессия истекла. Войдите снова, чтобы сохранить страницу.',
                'Your session expired. Sign in again to save this page.',
              )
            : code === 400 || code === 413
              ? t(
                  'Страница слишком большая: уберите часть картинок.',
                  'The page is too large: remove some pictures.',
                )
              : t(
                  'Нет связи: последние изменения пока не сохранены.',
                  'No connection: the last changes are not saved yet.',
                )}
          {fragile && ` ${t('Не закрывайте вкладку.', 'Keep this tab open.')}`}
        </p>
        <button type="button" onClick={own.save}>
          {t('Сохранить ещё раз', 'Save again')}
        </button>
      </div>
    )
  }
  return null
}
