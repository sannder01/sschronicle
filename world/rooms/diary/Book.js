'use client'
// The diary before the eyes. `day` is the page it must be open at, null means closed.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { addDays, daysBetween, displayDate } from '@/lib/dates'
import { PAPERS } from '@/lib/diary/format.mjs'
import { clamp, smooth } from '../../engine/math'
import { useStore } from '../../data/store'
import { useBack } from '../../ui/back'
import { useRouter } from '../../ui/router'
import { Spot, useArrived, useBox, useRoom, useStage } from '../../ui/scene'
import { sound } from '../../ui/sound'
import { Choice, Icon, Pocket, Prop, useKeys } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { MAX_STICKERS, newSticker, Quills } from '../../ui/writing'
import { snapshot, turnPages } from './leaf'
import { Pages } from './Pages'
import { Spread, stillBook } from './Spread'
import { LIST, urlOf, usePage } from './usePage'

// the painting of the open book is 1057x668: the fold is at 528, a page is 458 wide
const [W, H, FOLD, PAGE] = [1057, 668, 528, 458]
export const FIRST = '0001-01-01'
export const LAST = '9999-12-31'
const PAPER_NAMES = { ruled: ['Линии', 'Lines'], grid: ['Клетка', 'Grid'], plain: ['Чистый лист', 'Plain'] }
const HAND = 'chronicle-world-hand'

/** One page fills a narrow or a low screen, otherwise the whole book lies in the middle. */
const isSingle = (w, h) => w < 880 || h < 560 || w / h < 0.9
function place(w, h) {
  if (isSingle(w, h)) {
    const u = (w - 8) / PAGE
    const [top, bottom] = [h < 560 ? 8 : 56, h < 560 ? 52 : 62]
    const v = (h - top - bottom) / 566
    return [-FOLD * u, top - 13 * v, (W - FOLD) * u, top - 13 * v + H * v]
  }
  const width = Math.min(w * 0.86, ((h - 92) * W) / H, 1900)
  const height = (width * H) / W
  const x = (w - width) / 2
  const y = Math.max(10, (h - height - 70) / 2)
  return [x, y, x + width, y + height]
}

export function Book({ day, onClosed }) {
  const { t, lang, today, say } = useWorld()
  const { room, go } = useRoom()
  const stage = useStage()
  const store = useStore()
  const router = useRouter()
  const arrived = useArrived()
  const keys = useKeys()
  const { rect, w, h } = useBox('desk', place)
  const single = isSingle(stage.size.w, stage.size.h)
  const scale = single ? 1 : clamp(w / 1215, 0.8, 1.5)
  const u = w / W

  // 'closed' | 'moving' | 'open'
  const [state, setState] = useState('closed')
  const [shown, setShown] = useState(day)
  const [turn, setTurn] = useState(null)
  const [ink, setInk] = useState({ on: false, color: 'ink', width: 4 })
  const [desk, setDesk] = useState(null)
  const [list, setList] = useState(false)
  const [fresh, setFresh] = useState(null)
  const [hand, setHand] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem(HAND)) || 'hand')
  const live = useRef(null)
  const next = useRef(null)
  const root = useRef(null)
  const air = useRef(null)
  const cover = useRef(null)
  const inside = useRef(null)
  const sheet = useRef(null)
  const shades = [useRef(null), useRef(null)]
  const moving = useRef(null)

  const book = usePage(shown ?? day ?? today)
  const { update } = book
  const page = book.page
  const setPen = useCallback((change) => setInk((old) => ({ ...old, ...change })), [])
  const width = PAGE * u
  const visit = useCallback((to) => to >= FIRST && to <= LAST && router.go(`/app/diary?day=${to}`), [router])

  useBack(state === 'open' && !!day, t('Закрыть дневник', 'Close the diary'), () => router.go('/app/diary'))

  useBack(state === 'open' && !!day && ink.on, t('Отложить перо', 'Put the pen down'), () => setPen({ on: false }))

  // the pages on both sides are read beforehand, so a sheet is never turned to an empty place
  useEffect(() => {
    if (state !== 'open' || !shown || turn) return
    const timer = setTimeout(() => {
      for (const by of [-1, 1]) {
        const other = shown > FIRST && shown < LAST ? addDays(shown, by) : null
        if (other) store.load(urlOf(other))
      }
      store.load(LIST)
    }, 350)
    return () => clearTimeout(timer)
  }, [state, shown, turn, store])

  // the book must not come piece by piece
  useEffect(() => {
    if (arrived) for (const img of root.current.querySelectorAll('img.prop')) img.decode().catch(() => {})
  }, [arrived])

  // opening and closing
  useEffect(() => {
    if (!arrived || state === 'moving') return
    if (day && state === 'closed') {
      setShown(day)
      setState('moving')
    }
    if (!day && state === 'open') setState('moving')
  }, [arrived, day, state])

  useLayoutEffect(() => {
    if (state !== 'moving') return
    const opening = !!day
    const pages = live.current
    const leaves = opening && turnPages(air.current, { dir: 1, from: { left: null, right: null }, to: { left: pages.left.current, right: null }, count: 3, width, strips: 8, shadows: shades.map((s) => s.current) })
    const lid = cover.current
    if (!opening) inside.current.replaceChildren(snapshot(pages.left.current))
    pages.left.current.style.visibility = 'hidden'
    lid.style.visibility = 'visible'
    const step = (p) => {
      const q = smooth(0, opening ? 0.62 : 1, p)
      root.current.style.translate = single ? '' : `${-25 * (1 - q)}% 0`
      root.current.style.setProperty('--open', q)
      lid.style.transform = `translateZ(${(1 - q) * 5}px) rotateY(${-180 * q}deg)`
      if (leaves) leaves.set(smooth(0.3, 1, p))
    }
    let gone = false
    const run = async () => {
      if (opening) {
        step(0)
        await room.fly(stage.tweens.still() ? 0 : 260, () => {})
        if (gone) return
        sound.play('clasp')
        await room.fly(stage.tweens.still() ? 0 : 780, step, 'inOut')
      } else {
        sound.play('book')
        await room.fly(stage.tweens.still() ? 0 : 340, (p) => step(1 - p), 'inOut')
      }
      if (gone) return
      inside.current.replaceChildren()
      setState(opening ? 'open' : 'closed')
      if (!opening) onClosed()
    }
    run()
    return () => {
      gone = true
      leaves?.remove?.()
      pages.left.current && (pages.left.current.style.visibility = '')
      if (opening) lid.style.visibility = ''
    }
    // the way of the cover does not depend on what is on the pages
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // the address says another day: a sheet is turned
  useEffect(() => {
    if (state !== 'open' || !day || day === shown) return
    if (turn) {
      if (turn.to !== day) moving.current?.hurry()
      return
    }
    setInk((old) => (old.on ? { ...old, on: false } : old))
    setTurn({ to: day, dir: day > shown ? 1 : -1 })
  }, [state, day, shown, turn])

  useLayoutEffect(() => {
    if (!turn) return
    const { to, dir, held } = turn
    const [a, b] = [live.current, next.current]
    const count = Math.min(5, 1 + Math.floor(Math.log2(Math.abs(daysBetween(shown, to)) || 1)))
    const sides = (x) => ({ left: x.left.current, right: x.right.current })
    const leaves = turnPages(air.current, { dir, from: sides(a), to: sides(b), count, width, strips: single ? 9 : 12, shadows: shades.map((s) => s.current) })
    // while the sheet is in the air, one old page and one new page lie open
    const [hidden, waiting] = dir > 0 ? [a.right.current, b.left.current] : [a.left.current, b.right.current]
    hidden.style.visibility = waiting.style.visibility = 'hidden'
    let at = 0
    let flight = null
    const set = (p) => leaves.set((at = p))
    const run = (goal, ms) => {
      const from = at
      flight = stage.tweens.run(ms, (p) => set(from + (goal - from) * p), held ? 'out' : 'inOut')
      return flight
    }
    set(0)
    const land = () => {
      setShown(to)
      setTurn(null)
    }
    const own = (moving.current = {
      set,
      hurry: () => flight?.finish(),
      async release(done) {
        await run(done ? 1 : 0, stage.tweens.still() ? 0 : Math.max(120, (done ? 1 - at : at) * 480))
        if (moving.current !== own) return
        if (done) land()
        else setTurn(null)
      },
    })
    if (!held) {
      sound.play('page')
      run(1, stage.tweens.still() ? 0 : 560 + (count - 1) * 90).then(() => moving.current === own && land())
    }
    return () => {
      moving.current = null
      flight?.stop()
      leaves.remove()
      hidden.style.visibility = waiting.style.visibility = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn])

  // a finger turns the sheet itself
  const pull = useRef(null)
  const down = (e) => {
    const corner = e.target.closest('.corner')
    if (state !== 'open' || turn || e.button || !(corner || e.pointerType === 'touch')) return
    if (!corner && (ink.on || e.target.closest('.scrap, .stamp, .picture-side, .picture-tools, .ink-tools, .tableWrapper, input'))) return
    pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), v: 0, corner: corner?.dataset.dir }
  }
  const move = (e) => {
    const p = pull.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x
    if (!p.dir) {
      if (Math.abs(dx) < (p.corner ? 6 : 14)) return
      if (Math.abs(dx) < Math.abs(e.clientY - p.y) * 1.4 || (!p.corner && !getSelection().isCollapsed)) return (pull.current = null)
      const dir = dx < 0 ? 1 : -1
      const to = (dir > 0 ? shown < LAST : shown > FIRST) && addDays(shown, dir)
      if (!to || (p.corner && +p.corner !== dir)) return (pull.current = null)
      p.dir = dir
      p.to = to
      root.current.setPointerCapture(e.pointerId)
      document.activeElement?.blur?.()
      sound.play('page')
      setTurn({ to, dir, held: true })
    }
    const now = performance.now()
    p.v = (e.clientX - (p.last ?? p.x)) / Math.max(1, now - (p.time ?? now - 16))
    p.last = e.clientX
    p.time = now
    p.share = clamp((-p.dir * dx) / (width * (single ? 0.9 : 1.6)))
    moving.current?.set(p.share)
  }
  const up = (e) => {
    const p = pull.current
    if (!p || p.id !== e.pointerId) return
    pull.current = null
    if (!p.dir) return
    const done = e.type === 'pointerup' && (p.share > 0.4 || -p.dir * p.v > 0.35)
    p.swallow = true
    dragged.current = performance.now()
    if (done) visit(p.to)
    // the sheet may still be on its way to the screen
    requestAnimationFrame(() => moving.current?.release(done))
  }
  const dragged = useRef(0)

  useEffect(() => {
    if (state !== 'open') return
    const key = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], [popover]:popover-open')) return
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], [role=slider], .scrap, .stamp, [role=radiogroup]')) return
      const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -1, PageDown: 1 }[e.key]
      if (!by || !day) return
      e.preventDefault()
      visit(addDays(day, by))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [state, day, visit])

  const stick = (emoji) => {
    const stickers = page?.stickers ?? []
    if (stickers.length >= MAX_STICKERS) return say({ text: t('Не больше 40 стикеров на странице', 'Up to 40 stickers per page'), tone: 'bad' })
    const one = newSticker(sheet.current, emoji, page?.stickers)
    update({ stickers: [...stickers, one] })
    setFresh(one.id)
    sound.play('paper')
  }
  const other = turn && stillBook(store.peek(urlOf(turn.to))?.document)
  const common = { single, scale: single ? Math.min(1, stage.size.w / 620) : clamp(w / 1700, 0.6, 1.1), pen: ink, setPen }
  const seen = shown ?? day ?? today
  const ready = state === 'open' && !turn
  const corners = useMemo(
    () => [-1, 1].map((by) => ({ by, to: (by < 0 ? seen > FIRST : seen < LAST) ? addDays(seen, by) : null })),
    [seen],
  )

  return (
    <>
      <Spot
        rect={rect}
        near={1}
        shots="desk"
        className="diary-book"
        style={{ '--u': `${u}px`, '--v': `${h / H}px`, '--k': scale }}
        data-single={single || undefined}
        data-state={state}
        data-hand={hand}
        data-ink={ink.on || undefined}
      >
        <div
          className="book"
          ref={root}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onClickCapture={(e) => {
            if (performance.now() - dragged.current > 60) return
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <i className="book-shadow" />
          {!single && (
            <div className="tabs" data-on={ready || undefined}>
              <button type="button" className="tab" data-now={seen === today || undefined} disabled={!ready} onClick={() => visit(today)}>
                {t('Сегодня', 'Today')}
              </button>
              <button type="button" className="tab" disabled={!ready} onClick={() => setList(true)}>
                {t('Мои страницы', 'My pages')}
              </button>
            </div>
          )}
          <Prop name="book-open" decoding="sync" className="book-body" />
          <Prop name="bookmark" className="book-mark" />
          <div className="book-pages" inert={!ready}>
            {turn && (
              <div className="spread" key={turn.to} inert aria-hidden="true">
                <Spread ref={next} day={turn.to} book={other} still {...common} />
              </div>
            )}
            <div className="spread" key={`live-${seen}`} data-under={(turn && 'yes') || undefined}>
              <Spread ref={live} day={seen} book={book} onEditor={setDesk} onPages={() => setList(true)} sheet={sheet} fresh={fresh} {...common} />
            </div>
          </div>
          {shades.map((ref, i) => (
            <i key={i} ref={ref} className="page-shade" data-side={i ? 'right' : 'left'} />
          ))}
          <div className="book-air" ref={air}>
            <div className="cover" ref={cover}>
              <Prop name="diary-cover" decoding="sync" className="cover-out" />
              <span className="cover-in">
                <Prop name="book-open" decoding="sync" />
                <span ref={inside} />
              </span>
            </div>
          </div>
          <i className="book-light" />
          {corners.map(({ by, to }) => (
            <button
              key={by}
              type="button"
              className="corner"
              data-dir={by}
              disabled={!ready || !to}
              onClick={() => visit(to)}
              aria-label={`${by < 0 ? t('Предыдущий день', 'Previous day') : t('Следующий день', 'Next day')}${to ? `: ${displayDate(to, lang, { day: 'numeric', month: 'long' })}` : ''}`}
            >
              <span>{to && displayDate(to, lang, { day: 'numeric', month: 'long' })}</span>
            </button>
          ))}
        </div>
      </Spot>
      <div className="pen-case" data-on={(state === 'open' && !!day) || undefined} data-single={single || undefined} style={{ '--keys': `${keys}px` }} inert={state !== 'open'}>
        <Quills editor={desk?.editor} off={!ready || !book.ready} onPicture={desk?.glue} onNote={() => stick()} onStamp={stick}>
          <Pocket label={t('Бумага и почерк', 'Paper and hand')} icon="paper" disabled={!ready || !book.ready}>
            {() => (
              <span className="drops">
                <b>{t('Бумага', 'Paper')}</b>
                <Choice label={t('Бумага', 'Paper')} value={page?.paper ?? 'ruled'} onChange={(paper) => update({ paper })} options={PAPERS.map((value) => ({ value, label: t(...PAPER_NAMES[value]) }))} />
                <b>{t('Почерк', 'Hand')}</b>
                <Choice
                  label={t('Почерк', 'Hand')}
                  value={hand}
                  onChange={(value) => {
                    localStorage.setItem(HAND, value)
                    setHand(value)
                  }}
                  options={[
                    { value: 'hand', label: t('Чернильный', 'Ink') },
                    { value: 'print', label: t('Печатный', 'Print') },
                  ]}
                />
              </span>
            )}
          </Pocket>
          {single && seen !== today && (
            <button type="button" className="quill" aria-label={t('Сегодня', 'Today')} title={t('Сегодня', 'Today')} onClick={() => visit(today)}>
              <Icon name="sun" />
            </button>
          )}
        </Quills>
      </div>
      {list && <Pages day={seen} onClose={() => setList(false)} />}
    </>
  )
}
