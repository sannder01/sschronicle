'use client'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'

let count = 0

/** Short messages: a slip of paper flies in, waits and flies away. */
export const Messages = forwardRef(function Messages(_, ref) {
  const [list, setList] = useState([])
  const drop = (id) => {
    setList((old) => old.map((m) => (m.id === id ? { ...m, gone: true } : m)))
    setTimeout(() => setList((old) => old.filter((m) => m.id !== id)), 320)
  }
  useImperativeHandle(ref, () => ({
    say(message) {
      const one = { tone: 'good', ms: 4200, ...(typeof message === 'string' ? { text: message } : message), id: ++count }
      setList((old) => [...old.slice(-2), one])
      setTimeout(() => drop(one.id), one.ms)
      return () => drop(one.id)
    },
  }))
  return (
    <div className="messages" role="status" aria-live="polite">
      {list.map((m) => (
        <div key={m.id} className="message" data-tone={m.tone} data-gone={m.gone || undefined}>
          <p>{m.text}</p>
          {m.action && (
            <button
              type="button"
              onClick={() => {
                m.action.onPress()
                drop(m.id)
              }}
            >
              {m.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
})

/** A question on a scroll with two seals. Resolves true or false. */
export const Asking = forwardRef(function Asking({ t }, ref) {
  const [question, setQuestion] = useState(null)
  const dialog = useRef(null)
  const back = useRef(null)
  useImperativeHandle(ref, () => ({
    ask: (q) =>
      new Promise((resolve) => {
        back.current = document.activeElement
        setQuestion({ ...q, resolve })
      }),
  }))
  useEffect(() => {
    if (question) dialog.current?.showModal()
  }, [question])
  const answer = (value) => {
    question.resolve(value)
    dialog.current?.close()
    setQuestion(null)
    back.current?.focus?.({ preventScroll: true })
  }
  if (!question) return null
  return (
    <dialog
      ref={dialog}
      className="asking"
      aria-labelledby="asking-title"
      onCancel={(e) => {
        e.preventDefault()
        answer(false)
      }}
      onClick={(e) => e.target === dialog.current && answer(false)}
    >
      <div className="asking-sheet">
        <h2 id="asking-title">{question.title}</h2>
        {question.text && <p>{question.text}</p>}
        <div className="asking-seals">
          <button type="button" className="seal-button" onClick={() => answer(false)}>
            {question.no ?? t('Оставить', 'Keep')}
          </button>
          <button type="button" className="seal-button" data-tone={question.danger ? 'danger' : 'main'} onClick={() => answer(true)} autoFocus={!question.danger}>
            {question.yes ?? t('Да', 'Yes')}
          </button>
        </div>
      </div>
    </dialog>
  )
})
