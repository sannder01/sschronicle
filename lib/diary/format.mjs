import { validDate } from '../dates.js'
import { sanitizeDocument, sanitizeStickers, documentText } from '../learning-docs/format.mjs'

export const PAPERS = ['ruled', 'grid', 'plain']
export const CARD_COLORS = ['yellow', 'white']
// Pages saved before sticky notes used pastel colours; they now render as yellow notes.
const LEGACY_CARD_COLORS = { sand: 'yellow', sage: 'yellow', rose: 'yellow', lavender: 'yellow' }
export const cardColor = (color) => LEGACY_CARD_COLORS[color] ?? color
export const INKS = ['ink', 'blue', 'rose', 'sage']
export const MOODS = ['happy', 'calm', 'inspired', 'tired']
export const LIMITS = { moodNote: 80, rich: 2600000, richImages: 12, text: 30000, cards: 16, cardText: 2000, strokes: 120, points: 20000, photos: 6, photoBytes: 98304, photoSide: 1600, photoName: 160 }
// Vercel accepts request bodies up to 4.5 MB.
export const DIARY_BODY_BYTES = 4200000
export const PHOTO_PREFIX = 'data:image/jpeg;base64,'
// text: plain text of the page (previews, search, export). rich: the page as a document, the
// same format as Learning documents (headings, lists, pictures). Pages written before the
// document editor have only text; it becomes paragraphs when such a page is opened.
export const emptyDiary = () => ({ text: '', rich: null, paper: 'ruled', mood: null, mood_note: '', cards: [], stickers: [], strokes: [], photos: [] })

/** A Learning-style document made from old plain text: one paragraph per line. */
export function textToRich(text) {
  const lines = String(text || '').split('\n')
  return { type: 'doc', content: lines.map((line) => line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' }) }
}
const countRichImages = (node) => !node || typeof node !== 'object' ? 0 : (node.type === 'image' ? 1 : 0) + (node.content || []).reduce((n, child) => n + countRichImages(child), 0)
export const validDiaryDate = (day) => validDate(day) && !day.startsWith('0000')

export function validateDiary(value) {
  const invalid = () => { throw new Error('Invalid diary document') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  if (typeof value.text !== 'string' || value.text.length > LIMITS.text) invalid()
  if (!PAPERS.includes(value.paper) || (value.mood !== null && !MOODS.includes(value.mood))) invalid()
  if (!Array.isArray(value.cards) || value.cards.length > LIMITS.cards) invalid()
  if (!Array.isArray(value.strokes) || value.strokes.length > LIMITS.strokes) invalid()
  // Older pages and drafts have no photos field.
  const images = value.photos === undefined ? [] : value.photos
  if (!Array.isArray(images) || images.length > LIMITS.photos) invalid()
  const ids = new Set()
  const id = (item) => {
    if (!item || typeof item.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(item.id) || ids.has(item.id)) invalid()
    ids.add(item.id)
    return item.id
  }
  const cards = value.cards.map((card) => {
    const key = id(card)
    const color = cardColor(card.color)
    if (typeof card.text !== 'string' || card.text.length > LIMITS.cardText || !CARD_COLORS.includes(color)) invalid()
    return { id: key, text: card.text, color }
  })
  let pointCount = 0
  const strokes = value.strokes.map((stroke) => {
    const key = id(stroke)
    if (!INKS.includes(stroke.color) || ![2, 4, 7].includes(stroke.width) || !Array.isArray(stroke.points) || !stroke.points.length || stroke.points.length > 2000) invalid()
    pointCount += stroke.points.length
    if (pointCount > LIMITS.points) invalid()
    const points = stroke.points.map((point) => {
      if (!Array.isArray(point) || point.length !== 2 || point.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1)) invalid()
      return point.map((n) => Math.round(n * 100000) / 100000)
    })
    return { id: key, color: stroke.color, width: stroke.width, points }
  })
  const photos = images.map((photo) => {
    const key = id(photo)
    if (typeof photo.name !== 'string' || photo.name.length > LIMITS.photoName) invalid()
    if (![photo.width, photo.height].every((n) => Number.isInteger(n) && n > 0 && n <= LIMITS.photoSide)) invalid()
    if (typeof photo.src !== 'string' || !photo.src.startsWith(PHOTO_PREFIX) || photo.src.length > PHOTO_PREFIX.length + Math.ceil(LIMITS.photoBytes / 3) * 4) invalid()
    const data = photo.src.slice(PHOTO_PREFIX.length)
    // JPEG only: no remote URLs, SVG, HTML or arbitrary data URI types.
    if (!/^\/9j\/[A-Za-z0-9+/]*(?:==|=)?$/.test(data) || data.length % 4 !== 0) invalid()
    const bytes = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
    if (bytes < 4 || bytes > LIMITS.photoBytes) invalid()
    return { id: key, name: photo.name, src: photo.src, width: photo.width, height: photo.height }
  })
  let rich = null
  let text = value.text
  if (value.rich !== undefined && value.rich !== null) {
    if (JSON.stringify(value.rich).length > LIMITS.rich) invalid()
    try { rich = sanitizeDocument(value.rich) } catch { invalid() }
    if (countRichImages(rich) > LIMITS.richImages) invalid()
    text = documentText(rich).slice(0, LIMITS.text)
  }
  let stickers = []
  if (value.stickers !== undefined) {
    try { stickers = sanitizeStickers(value.stickers) } catch { invalid() }
  }
  const moodNote = value.mood_note === undefined || value.mood_note === null ? '' : value.mood_note
  if (typeof moodNote !== 'string' || moodNote.length > LIMITS.moodNote) invalid()
  return { text, rich, paper: value.paper, mood: value.mood, mood_note: moodNote.replace(/[\r\n]+/g, ' '), cards, stickers, strokes, photos }
}

export function strokePath(points) {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x * 1000},${y * 560}`).join(' ')
}
