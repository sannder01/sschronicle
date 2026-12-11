// Learning documents: a whitelist of Tiptap JSON shared by the browser and the server.
// Anything outside the whitelist is dropped (its text kept) instead of failing the save,
// because documents imported from Word may carry odd structure. Limits do fail loudly.

export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }
export const PAPERS = ['plain', 'lined', 'grid', 'dots']
export const FONTS = ['sans', 'serif', 'hand']
export const STICKER_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange']
export const DOC_LIMITS = {
  json: 4200000, // characters of the whole document JSON
  nodes: 20000,
  text: 300000,
  images: 30,
  imageSrc: 460000, // characters of one data URL (~340 KB image)
  depth: 40,
  stickers: 40,
  stickerText: 600,
  title: 160,
}

export class DocError extends Error {
  constructor(message, code = 'INVALID_DOCUMENT') {
    super(message)
    this.code = code
  }
}

const ALIGN = ['left', 'center', 'right', 'justify']
const IMAGE_SRC = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/
const BLOCKS = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'taskList',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'image',
  'table',
]
const INLINE = ['text', 'hardBreak']
// What each container may hold. Text blocks hold inline content.
const CHILDREN = {
  doc: BLOCKS,
  paragraph: INLINE,
  heading: INLINE,
  codeBlock: ['text'],
  bulletList: ['listItem'],
  orderedList: ['listItem'],
  taskList: ['taskItem'],
  listItem: [
    'paragraph',
    'heading',
    'bulletList',
    'orderedList',
    'taskList',
    'image',
    'blockquote',
    'codeBlock',
  ],
  taskItem: ['paragraph', 'bulletList', 'orderedList', 'taskList'],
  blockquote: [
    'paragraph',
    'heading',
    'bulletList',
    'orderedList',
    'taskList',
    'image',
    'codeBlock',
    'horizontalRule',
  ],
  table: ['tableRow'],
  tableRow: ['tableHeader', 'tableCell'],
  tableHeader: ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'image'],
  tableCell: ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'image'],
}
const LEAVES = ['text', 'hardBreak', 'horizontalRule', 'image']
const NEEDS_CHILD = {
  doc: 'paragraph',
  listItem: 'paragraph',
  taskItem: 'paragraph',
  blockquote: 'paragraph',
  tableHeader: 'paragraph',
  tableCell: 'paragraph',
}

/** '#abc', '#aabbcc', 'rgb(1, 2, 3)' → '#rrggbb'; anything else → null. */
export function normalColor(value) {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  let m = v.match(/^#([0-9a-f]{3})$/)
  if (m) return '#' + [...m[1]].map((c) => c + c).join('')
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  m = v.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/)
  if (m && m.slice(1, 4).every((n) => Number(n) <= 255))
    return (
      '#' +
      m
        .slice(1, 4)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
    )
  return null
}
function fontSize(value) {
  if (typeof value !== 'string') return null
  const m = value.trim().match(/^(\d{1,2}(?:\.\d)?)(px|pt)$/)
  if (!m) return null
  const n = Number(m[1])
  return n >= 8 && n <= 72 ? `${n}${m[2]}` : null
}
const align = (value) => (ALIGN.includes(value) && value !== 'left' ? value : null)

function cleanMarks(marks) {
  if (!Array.isArray(marks)) return undefined
  const out = [],
    seen = new Set()
  for (const m of marks) {
    if (!m || typeof m !== 'object' || seen.has(m.type)) continue
    let mark = null
    if (
      ['bold', 'italic', 'underline', 'strike', 'code', 'subscript', 'superscript'].includes(m.type)
    )
      mark = { type: m.type }
    else if (m.type === 'link') {
      const href = m.attrs?.href
      if (typeof href === 'string' && href.length <= 2000 && /^(https?:\/\/|mailto:)/i.test(href))
        mark = { type: 'link', attrs: { href } }
    } else if (m.type === 'textStyle') {
      const color = normalColor(m.attrs?.color),
        size = fontSize(m.attrs?.fontSize)
      if (color || size) {
        mark = { type: 'textStyle', attrs: {} }
        if (color) mark.attrs.color = color
        if (size) mark.attrs.fontSize = size
      }
    } else if (m.type === 'highlight') {
      mark = { type: 'highlight', attrs: { color: normalColor(m.attrs?.color) || '#fff3a3' } }
    }
    if (mark) {
      seen.add(m.type)
      out.push(mark)
    }
  }
  return out.length ? out : undefined
}

function cleanAttrs(type, attrs = {}) {
  attrs = attrs && typeof attrs === 'object' ? attrs : {}
  if (type === 'paragraph' || type === 'heading') {
    const out = {}
    if (type === 'heading') out.level = [1, 2, 3, 4].includes(attrs.level) ? attrs.level : 2
    const a = align(attrs.textAlign)
    if (a) out.textAlign = a
    return Object.keys(out).length ? out : undefined
  }
  if (type === 'orderedList') {
    const start =
      Number.isInteger(attrs.start) && attrs.start > 1 && attrs.start < 100000 ? attrs.start : null
    return start ? { start } : undefined
  }
  if (type === 'taskItem') return { checked: attrs.checked === true }
  if (type === 'codeBlock') {
    const l = attrs.language
    return typeof l === 'string' && /^[a-z0-9+#.-]{1,24}$/i.test(l) ? { language: l } : undefined
  }
  if (type === 'tableHeader' || type === 'tableCell') {
    const span = (v) => (Number.isInteger(v) && v >= 1 && v <= 50 ? v : 1)
    const out = { colspan: span(attrs.colspan), rowspan: span(attrs.rowspan) }
    if (
      Array.isArray(attrs.colwidth) &&
      attrs.colwidth.length <= 50 &&
      attrs.colwidth.every((w) => Number.isInteger(w) && w > 0 && w <= 3000)
    )
      out.colwidth = attrs.colwidth
    const bg = normalColor(attrs.background)
    if (bg) out.background = bg
    return out
  }
  return undefined
}

/**
 * Returns a clean copy of a Tiptap document. Throws DocError only on limits or a value
 * that is not a document at all.
 */
export function sanitizeDocument(value) {
  if (!value || typeof value !== 'object' || value.type !== 'doc')
    throw new DocError('Not a document.')
  const raw = JSON.stringify(value)
  if (raw.length > DOC_LIMITS.json)
    throw new DocError('The document is too large.', 'DOC_TOO_LARGE')
  const count = { nodes: 0, text: 0, images: 0 }

  // Returns an array: a dropped wrapper gives its children back to the parent.
  function visit(node, depth, allowed) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return []
    if (depth > DOC_LIMITS.depth) throw new DocError('The document is nested too deeply.')
    if (++count.nodes > DOC_LIMITS.nodes)
      throw new DocError('The document has too many parts.', 'DOC_TOO_LARGE')
    const { type } = node
    if (type === 'text') {
      if (typeof node.text !== 'string' || !node.text) return []
      count.text += node.text.length
      if (count.text > DOC_LIMITS.text)
        throw new DocError('The document text is too long.', 'DOC_TOO_LARGE')
      if (!allowed.includes('text'))
        return [{ type: 'paragraph', content: [{ type: 'text', text: node.text }] }]
      const out = { type: 'text', text: node.text }
      const marks = cleanMarks(node.marks)
      if (marks) out.marks = allowed === CHILDREN.codeBlock ? undefined : marks
      if (!out.marks) delete out.marks
      return [out]
    }
    if (type === 'image') {
      const a = node.attrs || {}
      if (typeof a.src !== 'string' || !IMAGE_SRC.test(a.src)) return []
      if (a.src.length > DOC_LIMITS.imageSrc)
        throw new DocError('An image is too large.', 'IMAGE_TOO_LARGE')
      if (++count.images > DOC_LIMITS.images)
        throw new DocError('Too many images.', 'TOO_MANY_IMAGES')
      const width = Number.isFinite(a.width)
        ? Math.round(Math.min(100, Math.max(10, a.width)))
        : null
      const out = {
        type: 'image',
        attrs: {
          src: a.src,
          alt: typeof a.alt === 'string' ? a.alt.slice(0, 300) : null,
          width,
          align: ['left', 'center', 'right'].includes(a.align) ? a.align : 'center',
        },
      }
      return allowed.includes('image') ? [out] : []
    }
    if (!CHILDREN[type] && !LEAVES.includes(type)) {
      // Unknown wrapper: keep what is inside.
      return (Array.isArray(node.content) ? node.content : []).flatMap((c) =>
        visit(c, depth + 1, allowed),
      )
    }
    if (!allowed.includes(type)) {
      // Known node in the wrong place: text blocks fall back to their inline content,
      // blocks inside a text block are flattened to their text.
      if (allowed === INLINE || allowed === CHILDREN.codeBlock)
        return (node.content || []).flatMap((c) => visit(c, depth + 1, allowed))
      if (INLINE.includes(type)) {
        const inner = visit(node, depth, INLINE)
        return inner.length ? [{ type: 'paragraph', content: inner }] : []
      }
      return (node.content || []).flatMap((c) => visit(c, depth + 1, allowed))
    }
    const out = { type }
    const attrs = cleanAttrs(type, node.attrs)
    if (attrs) out.attrs = attrs
    if (LEAVES.includes(type)) return [out]
    let content = (Array.isArray(node.content) ? node.content : []).flatMap((c) =>
      visit(c, depth + 1, CHILDREN[type]),
    )
    // Lists need their first child to be a paragraph; tables need rows with cells.
    if ((type === 'listItem' || type === 'taskItem') && content[0]?.type !== 'paragraph')
      content.unshift({ type: 'paragraph' })
    if (
      ['bulletList', 'orderedList', 'taskList', 'table', 'tableRow'].includes(type) &&
      !content.length
    )
      return []
    if (!content.length && NEEDS_CHILD[type]) content = [{ type: NEEDS_CHILD[type] }]
    if (content.length) out.content = content
    return [out]
  }
  const content = (Array.isArray(value.content) ? value.content : []).flatMap((c) =>
    visit(c, 1, CHILDREN.doc),
  )
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

/** Stickers: notes and stamps placed freely on the sheet. Bad entries are dropped. */
export function sanitizeStickers(value) {
  if (!Array.isArray(value)) throw new DocError('Stickers must be a list.', 'INVALID_STICKERS')
  if (value.length > DOC_LIMITS.stickers)
    throw new DocError('Too many stickers.', 'TOO_MANY_STICKERS')
  const out = [],
    ids = new Set()
  const num = (v, lo, hi, fallback) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
  for (const s of value) {
    if (!s || typeof s !== 'object') continue
    const id = typeof s.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(s.id) ? s.id : null
    if (!id || ids.has(id)) continue
    ids.add(id)
    const base = {
      id,
      kind: s.kind === 'stamp' ? 'stamp' : 'note',
      x: Math.round(num(s.x, 0, 1, 0.7) * 10000) / 10000,
      y: Math.round(num(s.y, 0, 100000, 40)),
      rot: Math.round(num(s.rot, -12, 12, 0) * 10) / 10,
    }
    if (base.kind === 'stamp') {
      const emoji = typeof s.emoji === 'string' ? [...s.emoji].slice(0, 4).join('') : ''
      if (!emoji.trim() || /[<>]/.test(emoji)) continue
      out.push({ ...base, emoji, size: Math.round(num(s.size, 24, 160, 48)) })
    } else {
      out.push({
        ...base,
        w: Math.round(num(s.w, 120, 420, 200)),
        color: STICKER_COLORS.includes(s.color) ? s.color : 'yellow',
        text: typeof s.text === 'string' ? s.text.slice(0, DOC_LIMITS.stickerText) : '',
      })
    }
  }
  return out
}

/** Plain text of a document, for search and previews. */
export function documentText(doc) {
  const blocks = new Set(['paragraph', 'heading', 'codeBlock'])
  function walk(n) {
    if (!n || typeof n !== 'object') return ''
    if (n.type === 'text') return n.text || ''
    if (n.type === 'hardBreak') return '\n'
    const parts = (n.content || []).map(walk)
    if (blocks.has(n.type)) return parts.join('')
    if (n.type === 'tableRow') return parts.join(' | ')
    return parts.filter(Boolean).join('\n')
  }
  return walk(doc)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function countWords(text) {
  return (String(text).match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || []).length
}

export function excerpt(text, max = 160) {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const i = cut.lastIndexOf(' ')
  return (i > 40 ? cut.slice(0, i) : cut).trimEnd() + '…'
}
