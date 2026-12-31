'use client'
// Two pages of one day, like in a printed planner: the date, the mood, a drawing and photos on the
// left, words on the right. The same pages without `edit` are only looked at: they are drawn on the
// paper of the 3D book while its sheets are turned (paint.js).
import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { docExtensions } from '@/components/learning/docs/extensions'
import { countImages, imageFiles, prepareImage } from '@/components/learning/docs/images'
import { daysBetween, displayDate } from '@/lib/dates'
import { LIMITS } from '@/lib/diary/format.mjs'
import { documentText } from '@/lib/learning-docs/format.mjs'
import { Drawing } from './Drawing'
import { Mood } from './Mood'
import { Photos } from './Photos'
import { Prose } from './prose'
import { Stickers, stickersEnd, WIDE } from './Stickers'
import { richOf } from './usePage'

const dateOf = (day, language) => {
  const say = (options) =>
    displayDate(day, language, { day: undefined, month: undefined, ...options })
  return {
    day: Number(day.slice(8)),
    name: say({ month: 'long' }),
    // «31 декабря»: with a number the name of the month is in another case
    month: displayDate(day, language, { month: 'long' }).replace(/[\d\s.]+/g, ''),
    weekday: say({ weekday: 'long' }),
    year: Number(day.slice(0, 4)),
  }
}

/** What both pages need: `{ day, page, language, t }`, and `edit` when they are alive. */
export function DaySide({ day, page, language, t, edit }) {
  const { month, weekday, year, ...date } = dateOf(day, language),
    change = (name) => edit && ((value) => edit.update({ [name]: value }))
  return (
    <div className="diary-in diary-day">
      <header className="diary-date">
        <h2>
          <b>{date.day}</b>
          <span>
            {month}
            <small>
              {weekday}, {year}
            </small>
          </span>
        </h2>
      </header>
      <Mood mood={page.mood} note={page.mood_note} onChange={edit?.update} t={t} />
      <Drawing
        key={`drawing ${day}`}
        strokes={page.strokes}
        onChange={change('strokes')}
        finish={edit?.finish}
        pen={edit?.pen}
        setPen={edit?.setPen}
        spot={edit?.spot}
        t={t}
      />
      <Photos
        key={`photos ${day}`}
        photos={page.photos ?? []}
        onChange={change('photos')}
        hold={edit?.hold}
        onOpen={edit?.openPhoto}
        say={edit?.say}
        t={t}
      />
    </div>
  )
}

/** `wide` is the width of the sheet of words in pixels: stickers are measured by it. */
export function WordSide({ day, page, language, t, wide, edit, children }) {
  const stickers = page.stickers ?? [],
    { name } = dateOf(day, language),
    number = daysBetween(`${day.slice(0, 4)}-01-01`, day) + 1
  return (
    <div className="diary-in diary-words">
      <p className="diary-head">
        <span>{name}</span>
        <span>{t(`${number}-й день года`, `day ${number}`)}</span>
      </p>
      <div className="diary-scroll" ref={edit?.scroll}>
        <div className="diary-sheet" style={{ minHeight: (stickersEnd(stickers) * wide) / WIDE }}>
          <div className="diary-rules" data-paper={page.paper} />
          {children ??
            (edit ? (
              <Words key={`${day} ${edit.epoch}`} page={page} edit={edit} t={t} />
            ) : (
              <Prose doc={richOf(page)} />
            ))}
          <Stickers
            key={`stickers ${day}`}
            list={stickers}
            wide={wide}
            onChange={edit && ((next) => edit.update({ stickers: next }))}
            spot={edit?.spot}
            fresh={edit?.fresh}
            t={t}
          />
        </div>
      </div>
    </div>
  )
}

/** The living text. `edit.onEditor` gets `{ editor, addPictures }`, and null when it goes. */
function Words({ page, edit, t }) {
  const [first] = useState(() => richOf(page)),
    own = useRef(null),
    latest = useRef(edit)
  latest.current = edit

  async function addPictures(files, at) {
    const editor = own.current,
      { say } = latest.current
    if (!editor || !files.length) return
    let room = LIMITS.richImages - countImages(editor.getJSON())
    if (room <= 0)
      return say(
        t(
          `Не больше ${LIMITS.richImages} картинок на странице`,
          `Up to ${LIMITS.richImages} pictures per page`,
        ),
      )
    for (const file of files.slice(0, room)) {
      try {
        const { src, width } = await prepareImage(file)
        if (editor.isDestroyed) return
        editor
          .chain()
          .focus()
          .insertContentAt(at ?? editor.state.selection.to, {
            type: 'image',
            attrs: {
              src,
              alt: file.name?.replace(/\.[a-z0-9]+$/i, '').slice(0, 120) || null,
              width: width < 500 ? Math.max(20, Math.round((width / 720) * 100)) : null,
            },
          })
          .run()
        room--
      } catch {
        say(
          t(
            'Не удалось открыть картинку (подойдут JPG, PNG, WebP, GIF до 25 МБ)',
            'Could not open the picture (JPG, PNG, WebP or GIF up to 25 MB)',
          ),
        )
      }
    }
  }
  const add = useRef(addPictures)
  add.current = addPictures
  const placeholder = t('О чём этот день?', 'What was this day about?'),
    label = t('Запись в дневнике', 'Diary entry'),
    extensions = useMemo(() => docExtensions({ placeholder }), [placeholder])
  const editor = useEditor({
    extensions,
    content: first,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'diary-prose',
        spellcheck: 'true',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
      // pictures from other sites are not loaded, only those that are kept in the page itself
      transformPastedHTML: (html) =>
        html.replace(/<img\b[^>]*\bsrc\s*=\s*["'](?!data:image\/)[^"']*["'][^>]*>/gi, ''),
      handlePaste(view, event) {
        const files = imageFiles(event.clipboardData)
        if (!files.length) return false
        event.preventDefault()
        add.current(files)
        return true
      },
      handleDrop(view, event, slice, moved) {
        const files = moved ? [] : imageFiles(event.dataTransfer)
        if (!files.length) return false
        event.preventDefault()
        add.current(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate({ editor: one }) {
      const rich = one.getJSON()
      latest.current.update({ rich, text: documentText(rich).slice(0, LIMITS.text) })
    },
  })
  own.current = editor
  useEffect(() => {
    const { onEditor } = latest.current
    onEditor(editor && { editor, addPictures: (...all) => add.current(...all) })
    return () => onEditor(null)
  }, [editor])
  return editor ? <EditorContent editor={editor} /> : <Prose doc={first} />
}
