'use client'
// Word (.docx) → document, entirely in the browser: mammoth turns the file into clean HTML
// (headings, lists, tables, bold/italic/underline, links, pictures), pictures are re-encoded
// and bounded, then the editor's own schema reads the HTML and the result is sanitized.
import { generateJSON } from '@tiptap/core'
import { sanitizeDocument } from '@/lib/learning-docs/format.mjs'
import { docExtensions } from './extensions'
import { prepareDataUrl } from './images'

export const DOCX_BYTES = 15 * 1024 * 1024

const STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Заголовок'] => h1:fresh",
  "p[style-name='Подзаголовок'] => h2:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote > p:fresh",
  "p[style-name='Цитата'] => blockquote > p:fresh",
  'u => u',
  'strike => s',
  'highlight => mark',
]

/** Returns { title, document, warnings }. Throws Error('DOCX_TYPE' | 'DOCX_SIZE' | 'DOCX_READ'). */
export async function importDocx(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error('DOCX_TYPE')
  if (!file.size || file.size > DOCX_BYTES) throw new Error('DOCX_SIZE')
  const mammoth = (await import('mammoth')).default
  let skipped = 0
  let html
  try {
    const result = await mammoth.convertToHtml(
      { arrayBuffer: await file.arrayBuffer() },
      {
        styleMap: STYLE_MAP,
        convertImage: mammoth.images.imgElement(async (image) => {
          const data = await image.read('base64')
          const src = await prepareDataUrl(`data:${image.contentType};base64,${data}`)
          if (!src) skipped++
          return { src: src || '' }
        }),
      },
    )
    html = result.value
  } catch {
    throw new Error('DOCX_READ')
  }
  // Word marks highlights as <mark>; keep a pleasant yellow instead of the browser default.
  html = html.replace(/<mark>/g, '<mark data-color="#fff176" style="background-color:#fff176">')
  const json = generateJSON(html, docExtensions())
  const document = sanitizeDocument(json)
  const title = file.name.replace(/\.docx$/i, '').slice(0, 160)
  return { title, document, skippedImages: skipped }
}
