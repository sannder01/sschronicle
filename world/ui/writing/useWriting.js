'use client'
import { useCallback, useEffect, useRef } from 'react'
import { useEditor } from '@tiptap/react'
import { useWorld } from '../context'
import { countImages, imageFiles, prepareImage } from './images'
import { pen } from './pen'

/**
 * The editor of a sheet.
 *   doc: the document it opens with (later changes come through editor.commands.setContent)
 *   onChange(json, editor), label, placeholder, plain (the set for notes), editable, pictures: how many are allowed
 *   rules: false keeps "# " and "- " as they are typed
 * → { editor, glue(files, position) } glue puts pictures into the text.
 */
export function useWriting({ doc, onChange, label, placeholder, plain = false, editable = true, pictures = 12, rules = true, autofocus = false }) {
  const { t, say } = useWorld()
  const change = useRef(onChange)
  change.current = onChange
  const own = useRef(null)

  const glue = useCallback(
    async (files, at) => {
      const editor = own.current
      if (!editor || plain) return
      let position = at
      for (const file of files) {
        if (countImages(editor.getJSON()) >= pictures) {
          say({ text: t(`Не больше ${pictures} картинок на странице`, `Up to ${pictures} pictures per page`), tone: 'bad' })
          return
        }
        try {
          const { src, width } = await prepareImage(file)
          if (editor.isDestroyed) return
          const node = { type: 'image', attrs: { src, alt: file.name.replace(/\.[^.]+$/, '').slice(0, 120) || null, width: width < 500 ? Math.max(20, Math.round((width / 720) * 100)) : null, align: 'center' } }
          if (position != null) editor.chain().insertContentAt(Math.min(position, editor.state.doc.content.size), node).run()
          else editor.chain().focus().insertContent(node).run()
          position = null
        } catch {
          say({ text: t('Не удалось открыть картинку (подойдут JPG, PNG, WebP, GIF до 25 МБ)', 'Could not open the picture (JPG, PNG, WebP or GIF up to 25 MB)'), tone: 'bad' })
        }
      }
    },
    [plain, pictures, say, t],
  )

  const editor = useEditor({
    extensions: pen({ placeholder, plain }),
    content: doc,
    editable,
    autofocus,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    enableInputRules: rules,
    enablePasteRules: rules,
    editorProps: {
      attributes: { class: 'writing', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true' },
      // only pictures that are inside the page itself: nothing is loaded from other sites
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*>/gi, (tag) => (/\bsrc\s*=\s*["']?data:image\//i.test(tag) ? tag : '')),
      handlePaste: (_, event) => {
        const files = plain ? [] : imageFiles(event.clipboardData)
        // Word and Excel put a photo of the text next to the text itself: words are better
        const words = event.clipboardData.getData('text/html').replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>|&nbsp;/gi, '').trim()
        if (!files.length || words) return false
        event.preventDefault()
        glue(files)
        return true
      },
      handleDrop: (view, event, slice, moved) => {
        const files = plain || moved ? [] : imageFiles(event.dataTransfer)
        if (!files.length) return false
        event.preventDefault()
        glue(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate: ({ editor: e }) => change.current?.(e.getJSON(), e),
  })
  own.current = editor
  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false)
  }, [editor, editable])
  return { editor, glue }
}
