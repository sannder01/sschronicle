import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sanitizeDocument,
  sanitizeStickers,
  documentText,
  normalColor,
  countWords,
  DocError,
} from '../lib/learning-docs/format.mjs'

const png = 'data:image/png;base64,iVBORw0KGgo='

test('keeps rich formatting: colors, highlight, align, tables, images', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, textAlign: 'center' },
        content: [{ type: 'text', text: 'Пределы' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'красный',
            marks: [{ type: 'textStyle', attrs: { color: 'rgb(255, 0, 0)', fontSize: '18px' } }],
          },
          {
            type: 'text',
            text: ' маркер',
            marks: [{ type: 'highlight', attrs: { color: '#FF0' } }, { type: 'bold' }],
          },
        ],
      },
      { type: 'image', attrs: { src: png, width: 140, align: 'right' } },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                attrs: { colspan: 1, rowspan: 1, colwidth: [120] },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
              },
            ],
          },
        ],
      },
      {
        type: 'taskList',
        content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph' }] }],
      },
    ],
  }
  const out = sanitizeDocument(doc)
  assert.deepEqual(out.content[0].attrs, { level: 1, textAlign: 'center' })
  assert.deepEqual(out.content[1].content[0].marks, [
    { type: 'textStyle', attrs: { color: '#ff0000', fontSize: '18px' } },
  ])
  assert.deepEqual(out.content[1].content[1].marks[0], {
    type: 'highlight',
    attrs: { color: '#ffff00' },
  })
  assert.equal(out.content[2].attrs.width, 100)
  assert.equal(out.content[2].attrs.align, 'right')
  assert.deepEqual(out.content[3].content[0].content[0].attrs.colwidth, [120])
  assert.equal(out.content[4].content[0].attrs.checked, true)
})

test('drops dangerous or unknown things but keeps their text', () => {
  const out = sanitizeDocument({
    type: 'doc',
    content: [
      { type: 'iframe', attrs: { src: 'https://evil' } },
      {
        type: 'weirdWrapper',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'спасено' }] }],
      },
      { type: 'image', attrs: { src: 'https://tracker.example/x.png' } },
      { type: 'image', attrs: { src: 'data:image/svg+xml;base64,PHN2Zz4=' } },
      {
        type: 'paragraph',
        attrs: { onclick: 'alert(1)', textAlign: 'evil' },
        content: [
          {
            type: 'text',
            text: 'link',
            marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'script' }],
          },
          { type: 'text', text: 'ok', marks: [{ type: 'textStyle', attrs: { color: 'url(x)' } }] },
        ],
      },
    ],
  })
  assert.equal(out.content.length, 2)
  assert.equal(out.content[0].content[0].text, 'спасено')
  assert.equal(out.content[1].attrs, undefined)
  assert.equal(out.content[1].content[0].marks, undefined)
  assert.equal(out.content[1].content[1].marks, undefined)
})

test('repairs structure: empty doc, list item without paragraph, empty lists', () => {
  assert.deepEqual(sanitizeDocument({ type: 'doc', content: [] }), {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  })
  const out = sanitizeDocument({
    type: 'doc',
    content: [
      { type: 'bulletList', content: [] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'bulletList',
                content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
              },
            ],
          },
        ],
      },
      { type: 'text', text: 'loose text' },
    ],
  })
  assert.equal(out.content.length, 2)
  assert.equal(out.content[0].content[0].content[0].type, 'paragraph')
  assert.deepEqual(out.content[1], {
    type: 'paragraph',
    content: [{ type: 'text', text: 'loose text' }],
  })
})

test('limits fail loudly', () => {
  assert.throws(() => sanitizeDocument(null), DocError)
  assert.throws(() => sanitizeDocument({ type: 'paragraph' }), DocError)
  const many = {
    type: 'doc',
    content: Array.from({ length: 31 }, () => ({ type: 'image', attrs: { src: png } })),
  }
  assert.throws(() => sanitizeDocument(many), /Too many images/)
  const big = {
    type: 'doc',
    content: [{ type: 'image', attrs: { src: 'data:image/png;base64,' + 'A'.repeat(470000) } }],
  }
  assert.throws(() => sanitizeDocument(big), /too large/)
})

test('stickers are clamped and filtered', () => {
  const out = sanitizeStickers([
    { id: 'a1', kind: 'note', x: 2, y: -5, w: 9999, color: 'red', text: 'x'.repeat(700), rot: 40 },
    { id: 'a1', kind: 'note' },
    { id: 'bad id!', kind: 'note' },
    { id: 's2', kind: 'stamp', emoji: '⭐', size: 10 },
    { id: 's3', kind: 'stamp', emoji: '<b>' },
  ])
  assert.equal(out.length, 2)
  assert.deepEqual(
    { ...out[0], text: out[0].text.length },
    { id: 'a1', kind: 'note', x: 1, y: 0, rot: 12, w: 420, color: 'yellow', text: 600 },
  )
  assert.deepEqual(out[1], {
    id: 's2',
    kind: 'stamp',
    x: 0.7,
    y: 40,
    rot: 0,
    emoji: '⭐',
    size: 24,
  })
  assert.throws(() => sanitizeStickers({}), DocError)
})

test('text, words and colors', () => {
  const doc = sanitizeDocument({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Тема' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Первая строка' },
          { type: 'hardBreak' },
          { type: 'text', text: 'вторая' },
        ],
      },
    ],
  })
  assert.equal(documentText(doc), 'Тема\nПервая строка\nвторая')
  assert.equal(countWords('Hello, мир! co-op 42'), 4)
  assert.equal(normalColor('#ABC'), '#aabbcc')
  assert.equal(normalColor('red'), null)
})
