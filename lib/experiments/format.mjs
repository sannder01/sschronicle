export const EMPTY_EXPERIMENT_DOCUMENT = { type: 'doc', content: [{ type: 'paragraph' }] }
export const OUTCOMES = ['running', 'worked', 'failed', 'mixed']
const marksAllowed = ['bold', 'italic', 'strike', 'underline', 'code', 'link']
export function validateExperimentDocument(value) {
  let nodes = 0,
    chars = 0,
    images = 0
  function visit(node, depth, parent) {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 20 || ++nodes > 5000)
      throw Error('Invalid document complexity')
    const type = node.type
    if (
      ![
        'doc',
        'paragraph',
        'heading',
        'bulletList',
        'orderedList',
        'listItem',
        'blockquote',
        'codeBlock',
        'horizontalRule',
        'image',
        'hardBreak',
        'text',
      ].includes(type)
    )
      throw Error('Unsupported node')
    const out = { type }
    if (type === 'text') {
      if (typeof node.text !== 'string' || !node.text.length) throw Error('Invalid text')
      chars += node.text.length
      if (chars > 100000) throw Error('Document text is too long')
      out.text = node.text
      if (node.marks !== undefined) {
        if (!Array.isArray(node.marks)) throw Error('Invalid marks')
        out.marks = node.marks.map((m) => {
          if (!m || !marksAllowed.includes(m.type)) throw Error('Unsupported mark')
          if (m.type !== 'link') return { type: m.type }
          const href = m.attrs?.href
          if (
            typeof href !== 'string' ||
            href.length > 2000 ||
            !/^(https?:\/\/|mailto:)/i.test(href)
          )
            throw Error('Invalid link')
          return { type: 'link', attrs: { href } }
        })
      }
      if (parent === 'codeBlock' && out.marks?.length)
        throw Error('Code blocks cannot contain marks')
      return out
    }
    if (type === 'image') {
      const { src, alt = null } = node.attrs || {}
      if (
        ++images > 6 ||
        typeof src !== 'string' ||
        src.length > 180000 ||
        !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ||
        !(alt === null || (typeof alt === 'string' && alt.length <= 200))
      )
        throw Error('Invalid image')
      out.attrs = { src, alt }
      return out
    }
    if (type === 'heading') {
      if (![1, 2, 3].includes(node.attrs?.level)) throw Error('Invalid heading')
      out.attrs = { level: node.attrs.level }
    }
    if (type === 'orderedList') {
      const start = node.attrs?.start ?? 1
      if (!Number.isInteger(start) || start < 1 || start > 10000) throw Error('Invalid list start')
      if (node.attrs?.start !== undefined) out.attrs = { start }
    }
    if (type === 'codeBlock') {
      const language = node.attrs?.language ?? null
      if (
        language !== null &&
        (typeof language !== 'string' || !/^[a-z0-9+#.-]{1,24}$/i.test(language))
      )
        throw Error('Invalid language')
      if (language !== null) out.attrs = { language }
    }
    if (['horizontalRule', 'hardBreak'].includes(type)) return out
    const content = node.content ?? []
    if (!Array.isArray(content)) throw Error('Invalid content')
    const allowed =
      type === 'doc'
        ? [
            'paragraph',
            'heading',
            'bulletList',
            'orderedList',
            'blockquote',
            'codeBlock',
            'horizontalRule',
            'image',
          ]
        : ['paragraph', 'heading'].includes(type)
          ? ['text', 'hardBreak']
          : ['bulletList', 'orderedList'].includes(type)
            ? ['listItem']
            : type === 'listItem'
              ? ['paragraph', 'bulletList', 'orderedList', 'image']
              : type === 'blockquote'
                ? [
                    'paragraph',
                    'heading',
                    'bulletList',
                    'orderedList',
                    'codeBlock',
                    'horizontalRule',
                    'image',
                  ]
                : type === 'codeBlock'
                  ? ['text']
                  : []
    if (content.some((c) => !allowed.includes(c?.type))) throw Error('Invalid document structure')
    if (
      ['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(type) &&
      content.length === 0
    )
      throw Error('Empty container')
    if (type === 'listItem' && !['paragraph', 'image'].includes(content[0]?.type))
      throw Error('Invalid list item')
    if (content.length) out.content = content.map((c) => visit(c, depth + 1, type))
    return out
  }
  return visit(value, 0, null)
}
export function experimentText(doc) {
  // Text inside a paragraph, heading or code block is joined as is;
  // blocks inside the document, quotes and lists are separated by new lines.
  const inline = new Set(['paragraph', 'heading', 'codeBlock'])
  function walk(n) {
    if (!n || typeof n !== 'object') return ''
    if (n.type === 'text') return n.text || ''
    if (n.type === 'hardBreak') return '\n'
    if (n.type === 'image' || n.type === 'horizontalRule') return ''
    const parts = (n.content || []).map(walk)
    return inline.has(n.type) ? parts.join('') : parts.filter(Boolean).join('\n')
  }
  return walk(doc)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
export function readingMinutes(doc) {
  const words = (experimentText(doc).match(/\S+/g) || []).length
  let imgs = 0
  const count = (n) => {
    if (n.type === 'image') imgs++
    for (const c of n.content || []) count(c)
  }
  count(doc)
  return Math.max(1, Math.ceil((words * 0.3 + imgs * 12) / 60))
}
export function excerptFrom(text, max = 240) {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length <= max) return s
  let cut = s.slice(0, max)
  const i = cut.lastIndexOf(' ')
  if (i > 0) cut = cut.slice(0, i)
  return cut.trimEnd() + '…'
}
export function normalizeTags(value) {
  if (!Array.isArray(value)) throw Error('Invalid tags')
  const result = []
  for (const raw of value) {
    if (typeof raw !== 'string') throw Error('Invalid tag')
    const tag = raw.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, ' ')
    if (!tag || tag.length > 32 || !/^[\p{L}\p{N}][\p{L}\p{N} +#._-]*$/u.test(tag))
      throw Error('Invalid tag')
    if (!result.includes(tag)) result.push(tag)
  }
  if (result.length > 5) throw Error('Too many tags')
  return result
}
export function slugify(title) {
  const map = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    ж: 'zh',
    з: 'z',
    и: 'i',
    й: 'i',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'kh',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ъ: '',
    ы: 'y',
    ь: '',
    э: 'e',
    ю: 'yu',
    я: 'ya',
    ә: 'a',
    ғ: 'g',
    қ: 'q',
    ң: 'n',
    ө: 'o',
    ұ: 'u',
    ү: 'u',
    һ: 'h',
    і: 'i',
  }
  return (
    [...String(title || '').toLowerCase()]
      .map((c) => map[c] ?? c)
      .join('')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-+/g, '-')
      .slice(0, 60)
      .replace(/-+$/g, '') || 'experiment'
  )
}
