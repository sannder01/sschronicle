'use client'
// The words of a page without an editor: while a sheet is turned, the next page is only looked at.
import { useLayoutEffect, useRef } from 'react'
import { DOMSerializer, Node } from '@tiptap/pm/model'
import { getSchema } from '@tiptap/react'
import { docExtensions } from '@/components/learning/docs/extensions'

let schema = null
function print(doc) {
  schema ??= getSchema(docExtensions())
  try {
    return DOMSerializer.fromSchema(schema).serializeFragment(Node.fromJSON(schema, doc).content)
  } catch {
    return document.createDocumentFragment()
  }
}

/** A picture lies in the same boxes as in the editor, see DocImage.js. */
function mount(image) {
  const box = document.createElement('div'),
    figure = document.createElement('figure'),
    { align = 'center', width } = image.dataset
  box.className = `doc-image align-${align}`
  if (align !== 'center' && (width ?? 100) <= 70) box.classList.add('floating')
  if (width) box.style.width = `${width}%`
  image.removeAttribute('style')
  image.replaceWith(box)
  box.append(figure)
  figure.append(image)
}

export function Prose({ doc }) {
  const root = useRef(null)
  useLayoutEffect(() => {
    root.current.replaceChildren(print(doc))
    root.current.querySelectorAll('img').forEach(mount)
  }, [doc])
  return (
    <div>
      <div ref={root} className="ProseMirror diary-prose" />
    </div>
  )
}
