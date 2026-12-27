'use client'
// Things every place is furnished with: painted props, sheets of paper, ink fields, wax seals.
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import PROPS from '../data/props.json'
import { origin } from './router'
import { cx, useStage } from './scene'

/** An ink sign. Names: scripts/world/pick-icons.mjs. */
export function Icon({ name, size = '1.15em', className, ...rest }) {
  return (
    <svg className={cx('icon', className)} width={size} height={size} aria-hidden="true" focusable="false" {...rest}>
      <use href={`/world/icons.svg#${name}`} />
    </svg>
  )
}

/** A painted thing cut out of its background. Names: world/data/props.json. */
export const Prop = forwardRef(function Prop({ name, alt = '', className, ...rest }, ref) {
  const [w, h] = PROPS[name] ?? [100, 100]
  return (
    /* eslint-disable-next-line @next/next/no-img-element -- painted webp props served directly from /world/props */
    <img
      ref={ref}
      src={`/world/props/${name}.webp`}
      width={w}
      height={h}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cx('prop', className)}
      {...rest}
    />
  )
})
/** Width divided by height of a painted thing. */
export const shape = (name) => (PROPS[name] ? PROPS[name][0] / PROPS[name][1] : 1)

/** A sheet of old paper of any size. kind: 1 torn, 2 folded corner, 3 rough, 4 burnt, 'clean' without edges. */
export const Paper = forwardRef(function Paper({ kind = 3, as: Tag = 'div', className, children, ...rest }, ref) {
  return (
    <Tag ref={ref} className={cx('paper', className)} data-kind={kind} {...rest}>
      {children}
    </Tag>
  )
})

/**
 * tone: 'ink' (plain words with an ink line), 'wax' (the main thing to do), 'wood', 'quiet' (only a sign), 'danger'.
 * icon alone needs a label.
 */
export const Button = forwardRef(function Button({ tone = 'ink', icon, label, busy, className, children, as: Tag = 'button', ...rest }, ref) {
  return (
    <Tag
      ref={ref}
      {...(Tag === 'button' ? { type: 'button' } : null)}
      className={cx('button', className)}
      data-tone={tone}
      data-bare={!children || undefined}
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      aria-busy={busy || undefined}
      {...rest}
      disabled={rest.disabled || busy || undefined}
    >
      {icon && <Icon name={icon} />}
      {children && <span>{children}</span>}
    </Tag>
  )
})

/** A name above a field and a remark under it. */
export function Field({ label, hint, error, className, children, group }) {
  const id = useId()
  const Tag = group ? 'fieldset' : 'label'
  return (
    <Tag className={cx('field', className)} data-bad={!!error || undefined} aria-describedby={hint || error ? id : undefined}>
      {label && (group ? <legend>{label}</legend> : <span className="field-name">{label}</span>)}
      {children}
      {(error || hint) && (
        <small id={id} role={error ? 'alert' : undefined}>
          {error || hint}
        </small>
      )}
    </Tag>
  )
}

/** One line of ink. */
export const Line = forwardRef(function Line({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('line', className)} autoComplete="off" {...rest} />
})

/** Many lines; grows with the text. */
export const Area = forwardRef(function Area({ className, value, rows = 2, ...rest }, ref) {
  const own = useRef(null)
  useImperativeHandle(ref, () => own.current)
  useLayoutEffect(() => {
    const e = own.current
    if (CSS.supports('field-sizing', 'content')) return
    e.style.height = 'auto'
    e.style.height = `${e.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={own} className={cx('line area', className)} value={value} rows={rows} {...rest} />
})

/** One of several, all in sight. options: [{ value, label, icon, color }] */
export function Choice({ label, value, options, onChange, className, bare, disabled }) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={cx('choice', className)} data-bare={bare || undefined}>
      {options.map((one) => (
        <label key={String(one.value)} data-on={one.value === value} style={one.color ? { '--own': one.color } : undefined} title={bare ? one.label : undefined}>
          <input type="radio" name={name} checked={one.value === value} disabled={disabled || one.disabled} onChange={() => onChange(one.value)} />
          {one.color && <i className="blot" />}
          {one.icon && <Icon name={one.icon} />}
          <span className={bare ? 'sr' : undefined}>{one.label}</span>
        </label>
      ))}
    </div>
  )
}

/** One of many: the system list, which works with a keyboard, a finger and a reader by itself. */
export function Pick({ label, value, options, onChange, className, ...rest }) {
  return (
    <span className={cx('pick', className)}>
      <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(options.find((o) => String(o.value ?? '') === e.target.value)?.value ?? null)} {...rest}>
        {options.map((o) => (
          <option key={String(o.value)} value={o.value ?? ''} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon name="down" size="0.9em" />
    </span>
  )
}

/** An ink box with a tick. */
export function Tick({ checked, onChange, children, label, className, ...rest }) {
  return (
    <label className={cx('tick', className)}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} {...rest} />
      <i aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M4 13.2c2 1.7 3.6 3.7 4.8 6C11 13 14.800 7.600 21 3.200" />
        </svg>
      </i>
      {children && <span>{children}</span>}
    </label>
  )
}

/** Blurs and darkens the painting while something is held before the eyes. */
export function useHaze(on, { blur = 7, dim = 0.55 } = {}) {
  const stage = useStage()
  useEffect(() => {
    if (!on) return
    const run = (to, light, ms) => {
      const from = [stage.haze, stage.dim]
      return stage.tweens.run(ms, (t) => {
        stage.haze = from[0] + (to - from[0]) * t
        stage.dim = from[1] + (light - from[1]) * t
      })
    }
    stage.hazes = (stage.hazes ?? 0) + 1
    stage.hazing?.stop()
    stage.hazing = run(blur, dim, 320)
    return () => {
      stage.hazes--
      if (stage.hazes) return
      stage.hazing?.stop()
      stage.hazing = run(0, 1, 260)
    }
  }, [stage, on, blur, dim])
}

/**
 * A big sheet held before the eyes: a form, a letter, a list. It flies out of the place that was pressed.
 * onClose: Esc, a press beside it, pulling it down with a finger. onSubmit makes it a form.
 */
export function Sheet({ title, onClose, onSubmit, children, foot, kind = 3, size = 'm', className, busy, closeLabel = 'Закрыть' }) {
  const dialog = useRef(null)
  const back = useRef(null)
  const pull = useRef(null)
  const [leaving, setLeaving] = useState(false)
  const heading = useId()
  useHaze(!leaving)
  useLayoutEffect(() => {
    const d = dialog.current
    back.current = document.activeElement
    const fresh = performance.now() - origin.at < 1500
    d.style.setProperty('--from-x', `${((fresh ? origin.x : 0.5) - 0.5) * 60}vw`)
    d.style.setProperty('--from-y', `${((fresh ? origin.y : 0.5) - 0.5) * 60}vh`)
    if (!d.open) d.showModal()
    const first = d.querySelector('[data-first]')
    if (first && matchMedia('(hover: hover)').matches) first.focus({ preventScroll: true })
    return () => {
      const to = back.current
      if (to?.isConnected) to.focus({ preventScroll: true })
    }
  }, [])
  const close = useCallback((force = false) => {
    if (busy && force !== true) return
    setLeaving(true)
    const still = document.documentElement.dataset.motion === 'off'
    setTimeout(onClose, still ? 0 : 200)
  }, [busy, onClose])
  const Body = onSubmit ? 'form' : 'div'
  return (
    <dialog
      ref={dialog}
      className={cx('sheet', className)}
      data-size={size}
      data-leaving={leaving || undefined}
      aria-labelledby={title ? heading : undefined}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        pull.current = { y: e.clientY, x: e.clientX, outside: e.target === dialog.current, top: e.currentTarget.querySelector('.sheet-scroll')?.scrollTop ?? 0, type: e.pointerType }
      }}
      onPointerUp={(e) => {
        const p = pull.current
        pull.current = null
        if (!p) return
        if (p.outside && e.target === dialog.current) close()
        else if (p.type === 'touch' && p.top <= 0 && e.clientY - p.y > 120 && Math.abs(e.clientX - p.x) < 80 && !e.target.closest('input, textarea, select, [contenteditable="true"]')) close()
      }}
    >
      <Paper
        as={Body}
        kind={kind}
        className="sheet-paper"
        noValidate={onSubmit ? true : undefined}
        onSubmit={
          onSubmit &&
          ((e) => {
            e.preventDefault()
            e.stopPropagation()
            if (!busy) onSubmit(e)
          })
        }
      >
        <header className="sheet-head">
          {title && <h2 id={heading}>{title}</h2>}
          <Button tone="quiet" icon="close" label={closeLabel} onClick={close} disabled={busy} />
        </header>
        <div className="sheet-scroll">{typeof children === 'function' ? children(close) : children}</div>
        {foot && <footer className="sheet-foot">{typeof foot === 'function' ? foot(close) : foot}</footer>}
      </Paper>
    </dialog>
  )
}

/**
 * A slip of paper with things to do. items: [{ label, icon, onPress, href, danger, checked, off }] (false ones are skipped).
 * children: what is on the button; without them it is a "..." sign.
 */
export function Slip({ label, items, icon = 'more', tone = 'quiet', className, children, side = 'below' }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const list = items.filter(Boolean)
  useEffect(() => {
    if (!open) return
    const menu = root.current.querySelector('[role=menu]')
    const box = menu.getBoundingClientRect()
    if (box.right > innerWidth - 8) menu.style.translate = `${innerWidth - 8 - box.right}px 0`
    if (box.left < 8) menu.style.translate = `${8 - box.left}px 0`
    menu.querySelector('[role^=menuitem]')?.focus({ preventScroll: true })
    const out = (e) => !root.current?.contains(e.target) && setOpen(false)
    document.addEventListener('pointerdown', out, true)
    return () => document.removeEventListener('pointerdown', out, true)
  }, [open])
  const close = () => {
    setOpen(false)
    root.current.querySelector('button').focus({ preventScroll: true })
  }
  const keys = (e) => {
    const all = [...root.current.querySelectorAll('[role^=menuitem]')]
    const i = all.indexOf(document.activeElement)
    const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key]
    if (to !== undefined) all[to].focus()
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') setOpen(false)
    else return
    if (e.key !== 'Tab') {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  return (
    <span className={cx('slip', className)} ref={root} data-open={open || undefined} data-side={side}>
      <Button tone={tone} icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {children}
      </Button>
      {open && (
        <Paper as="span" kind={3} role="menu" aria-label={label} className="slip-paper" onKeyDown={keys}>
          {list.map((one, i) => {
            const Tag = one.href ? 'a' : 'button'
            return (
              <Tag
                key={i}
                {...(one.href ? { href: one.href, target: one.target, rel: one.target ? 'noreferrer' : undefined } : { type: 'button' })}
                role={one.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={one.checked}
                tabIndex={-1}
                disabled={one.off || undefined}
                data-danger={one.danger || undefined}
                onClick={() => {
                  close()
                  one.onPress?.()
                }}
              >
                {one.icon && <Icon name={one.icon} />}
                {one.color && <i className="blot" style={{ '--own': one.color }} />}
                <span>{one.label}</span>
                {one.checked && <Icon name="check" className="slip-on" />}
              </Tag>
            )
          })}
        </Paper>
      )}
    </span>
  )
}

/**
 * A small sheet with anything on it, opened by a button: colours, a link, a handful of stamps.
 * children: fn(close). It never takes the cursor out of the text that is being written.
 */
export function Pocket({ label, icon, button, tone = 'quiet', disabled, className, children, ...rest }) {
  const id = useId()
  const root = useRef(null)
  const paper = useRef(null)
  const [open, setOpen] = useState(false)
  const place = useCallback(() => {
    const p = paper.current
    const v = window.visualViewport ?? { width: innerWidth, height: innerHeight, offsetTop: 0 }
    const r = root.current.getBoundingClientRect()
    p.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - p.offsetWidth / 2, innerWidth - p.offsetWidth - 8))}px`
    const above = r.top - p.offsetHeight - 10
    const below = r.bottom + 10
    p.style.top = `${above > v.offsetTop + 6 ? above : Math.max(v.offsetTop + 6, Math.min(below, v.offsetTop + v.height - p.offsetHeight - 6))}px`
    p.dataset.placed = ''
  }, [])
  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
    }
  }, [open, place])
  const keep = (e) => !e.target.closest('input, textarea, select') && e.preventDefault()
  return (
    <span className={cx('pocket', className)} ref={root}>
      <Button tone={tone} icon={icon} label={label} disabled={disabled} aria-haspopup="dialog" aria-expanded={open} popoverTarget={id} onMouseDown={keep} {...rest}>
        {button}
      </Button>
      <Paper
        ref={paper}
        id={id}
        popover="auto"
        kind={3}
        role="dialog"
        aria-label={label}
        className="pocket-paper"
        onMouseDown={keep}
        onToggle={(e) => {
          if (e.newState === 'open') place()
          else delete paper.current.dataset.placed
          setOpen(e.newState === 'open')
        }}
      >
        {children(() => paper.current?.hidePopover())}
      </Paper>
    </span>
  )
}

/** Height of the keyboard of a phone, in pixels: what is written must stay above it. */
export function useKeys() {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const read = () => {
      const h = Math.round(innerHeight - v.height - v.offsetTop)
      setHeight(h > 120 && v.scale < 1.05 ? h : 0)
    }
    v.addEventListener('resize', read)
    v.addEventListener('scroll', read)
    return () => {
      v.removeEventListener('resize', read)
      v.removeEventListener('scroll', read)
    }
  }, [])
  return height
}

/** true on a tall narrow screen: the place shows its phone shots there. */
export function useTall() {
  const [tall, setTall] = useState(false)
  useEffect(() => {
    const read = () => setTall(innerWidth / innerHeight < 0.8)
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return tall
}
