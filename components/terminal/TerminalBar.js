'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { signOut } from 'next-auth/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../AppContext'
import { useTasks } from '../tasks/TasksContext'
import { clearPrivateCache } from '@/lib/client'
import { COMMANDS, complete, cwdFor, parse } from './commands'
import './terminal.css'

const HISTORY_KEY = 'chronicle:tty-history'
let lineId = 0
const line = (value) => ({ id: ++lineId, ...(typeof value === 'string' ? { text: value } : value) })

/**
 * The terminal style's command line: pinned to the bottom like a shell prompt.
 * Output opens above it and folds away with Esc. Commands live in ./commands.js.
 */
export default function TerminalBar() {
  const app = useApp(),
    { t, user, settings, style, setProfile, language } = app,
    tasks = useTasks(),
    pathname = usePathname(),
    router = useRouter(),
    [value, setValue] = useState(''),
    [lines, setLines] = useState([]),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [history, setHistory] = useState([]),
    [suggestions, setSuggestions] = useState([]),
    cursor = useRef(-1),
    input = useRef(null),
    log = useRef(null),
    queue = useRef(Promise.resolve())
  const who = (user?.name || 'user').split(/\s+/)[0].toLowerCase()
  const cwd = cwdFor(pathname)

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]').slice(-100))
    } catch {
      setHistory([])
    }
  }, [])

  // a short greeting the first time the console is opened
  useEffect(() => {
    setLines([
      line({ text: 'Chronicle 3 - tty1', tone: 'accent' }),
      line({
        text: t('Напиши help, чтобы увидеть команды', 'Type help to see the commands'),
        tone: 'muted',
      }),
    ])
  }, [t])

  useEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lines, open])

  // "/" or Ctrl+` focuses the prompt from anywhere that is not a text field
  useEffect(() => {
    const onKey = (event) => {
      const target = event.target
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      if (
        (event.key === '`' && event.ctrlKey) ||
        (event.key === '/' && !typing && !event.metaKey)
      ) {
        event.preventDefault()
        input.current?.focus()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const print = useCallback(
    (items) => setLines((old) => [...old, ...items.map(line)].slice(-400)),
    [],
  )

  async function run(raw) {
    const text = raw.trim()
    setSuggestions([])
    cursor.current = -1
    setOpen(true)
    print([{ prompt: `${who}@chronicle:${cwd}$`, text: raw, tone: 'cmd' }])
    if (!text) return
    const nextHistory = [...history.filter((item) => item !== text), text].slice(-100)
    setHistory(nextHistory)
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory))
    } catch {}
    const [name, ...args] = parse(text)
    const command = COMMANDS[name.toLowerCase()]
    if (!command) {
      print([
        {
          text: t(
            `${name}: команда не найдена. Напиши help`,
            `${name}: command not found. Try help`,
          ),
          tone: 'error',
        },
      ])
      return
    }
    setBusy(true)
    try {
      const output = await command.run(
        {
          t,
          user,
          settings,
          style,
          language,
          setProfile,
          tasks,
          pathname,
          history: nextHistory,
          go: (href) => router.push(href),
          clear: () => setLines([]),
          signOut: async () => {
            clearPrivateCache(user.id)
            await signOut({ callbackUrl: '/auth' })
          },
        },
        args,
      )
      if (output?.length) print(output)
    } catch (error) {
      print([{ text: `${name}: ${error.message}`, tone: 'error' }])
    } finally {
      setBusy(false)
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault()
      const raw = value
      setValue('')
      // one command at a time, so answers print in the order they were asked
      queue.current = queue.current.then(() => run(raw))
    } else if (event.key === 'Tab') {
      event.preventDefault()
      const options = complete(value)
      if (options.length === 1) {
        setValue(options[0] + ' ')
        setSuggestions([])
      } else if (options.length > 1) {
        // fill in the shared start, list the rest
        let common = options[0]
        for (const option of options)
          while (!option.startsWith(common)) common = common.slice(0, -1)
        if (common.length > value.length) setValue(common)
        setSuggestions(options)
      }
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (!history.length) return
      event.preventDefault()
      const up = event.key === 'ArrowUp'
      const next =
        cursor.current === -1 ? (up ? history.length - 1 : -1) : cursor.current + (up ? -1 : 1)
      cursor.current = next < 0 ? (up ? 0 : -1) : next >= history.length ? -1 : next
      setValue(cursor.current === -1 ? '' : history[cursor.current])
    } else if (event.key === 'Escape') {
      setOpen(false)
      setSuggestions([])
    } else if (event.key.toLowerCase() === 'l' && event.ctrlKey) {
      event.preventDefault()
      setLines([])
    } else {
      setSuggestions([])
    }
  }

  return (
    <>
      <div className="tty-crt" aria-hidden="true" />
      <section
        className={`tty-bar${open ? ' is-open' : ''}`}
        aria-label={t('Командная строка', 'Command line')}
      >
        {open && (
          <div className="tty-log" ref={log} role="log" aria-live="polite">
            {lines.map((item) =>
              item.href ? (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`tty-line tty-${item.tone || 'plain'}`}
                >
                  {item.text}
                </Link>
              ) : (
                <div key={item.id} className={`tty-line tty-${item.tone || 'plain'}`}>
                  {item.prompt && <span className="tty-ps1">{item.prompt} </span>}
                  {item.text}
                </div>
              ),
            )}
            {busy && <div className="tty-line tty-muted tty-wait">…</div>}
          </div>
        )}
        {suggestions.length > 1 && (
          <div className="tty-suggest" aria-hidden="true">
            {suggestions.map((option) => (
              <span key={option}>{option.split(' ').pop()}</span>
            ))}
          </div>
        )}
        <div className="tty-prompt-line" onClick={() => input.current?.focus()}>
          <label htmlFor="tty-input" className="tty-ps1">
            <span className="tty-user">{who}@chronicle</span>:<span className="tty-cwd">{cwd}</span>
            $
          </label>
          <input
            id="tty-input"
            ref={input}
            className="tty-input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => setOpen(true)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            placeholder={t('help', 'help')}
          />
          <button
            type="button"
            className="tty-toggle"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={
              open ? t('Свернуть вывод', 'Fold output') : t('Показать вывод', 'Show output')
            }
          >
            {open ? 'v' : '^'}
          </button>
        </div>
      </section>
    </>
  )
}
