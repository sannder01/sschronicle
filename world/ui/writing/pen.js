'use client'
// What may be written on a sheet. The full pen is for the diary and learning, the plain one for notes:
// the server keeps only what these sets know, so a new sign must first appear in lib/*/format.mjs.
import { useLayoutEffect, useRef } from 'react'
import { DOMSerializer, Node } from '@tiptap/pm/model'
import { getSchema } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { Picture, wholeLines } from './Picture'

export const isLink = (url) => /^(https?:\/\/|mailto:)/i.test(url)

export function pen({ placeholder = '', plain = false } = {}) {
  const hint = Placeholder.configure({ placeholder, showOnlyCurrent: true })
  const lists = [TaskList, TaskItem.configure({ nested: true })]
  if (plain)
    return [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, blockquote: false, codeBlock: false, horizontalRule: false, strike: false, code: false, link: false, underline: false }),
      ...lists,
      hint,
    ]
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['http', 'https', 'mailto'],
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
        isAllowedUri: isLink,
      },
    }),
    TextStyle,
    Color,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ...lists,
    Table.configure({ resizable: true, lastColumnResizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Picture,
    hint,
  ]
}

const schemas = {}
/** A saved document as plain elements, through the same list of allowed signs as the editor. */
export function print(doc, plain = false) {
  const schema = (schemas[plain] ??= getSchema(pen({ plain })))
  try {
    return DOMSerializer.fromSchema(schema).serializeFragment(Node.fromJSON(schema, doc).content)
  } catch {
    return document.createDocumentFragment()
  }
}

/** Pictures lie on the sheet exactly as in the editor, see Picture.js. */
function mount(img) {
  const box = document.createElement('div')
  const width = Number(img.getAttribute('data-width')) || null
  box.className = 'picture'
  box.dataset.align = img.getAttribute('data-align') ?? 'center'
  if (img.hasAttribute('data-float')) box.dataset.float = 'true'
  if (width) box.style.width = `${width}%`
  img.removeAttribute('style')
  img.replaceWith(box)
  box.append(document.createElement('figure'))
  box.firstChild.append(img)
  return box
}

/** A document that is only read: <Still doc={note.document} plain />. */
export function Still({ doc, plain, className = '', ...rest }) {
  const element = useRef(null)
  useLayoutEffect(() => {
    const sheet = element.current
    sheet.replaceChildren(print(doc, plain))
    const boxes = [...sheet.querySelectorAll('img')].map(mount)
    if (!boxes.length) return
    const rest = () => {
      const line = parseFloat(getComputedStyle(sheet).lineHeight) || 30
      for (const box of boxes) box.style.paddingBottom = `${wholeLines(box.firstChild.offsetHeight, line)}px`
    }
    const watch = new ResizeObserver(rest)
    boxes.forEach((box) => watch.observe(box.firstChild))
    rest()
    return () => watch.disconnect()
  }, [doc, plain])
  return <div ref={element} className={`writing ${className}`} {...rest} />
}
