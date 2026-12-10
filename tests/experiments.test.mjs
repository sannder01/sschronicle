import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateExperimentDocument,
  normalizeTags,
  slugify,
  readingMinutes,
  excerptFrom,
  experimentText,
} from '../lib/experiments/format.mjs'

test('validates realistic experiment document and normalizes attrs', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2, ignored: true },
        content: [{ type: 'text', text: 'Мой опыт' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'source',
            marks: [{ type: 'link', attrs: { href: 'https://example.com', target: '_blank' } }],
          },
        ],
      },
      {
        type: 'codeBlock',
        attrs: { language: 'js' },
        content: [{ type: 'text', text: 'let x=1' }],
      },
      { type: 'image', attrs: { src: 'data:image/png;base64,AAAA', alt: 'plot' } },
    ],
  }
  const got = validateExperimentDocument(doc)
  assert.equal(got.content[0].attrs.level, 2)
  assert.deepEqual(got.content[1].content[0].marks[0].attrs, { href: 'https://example.com' })
  assert.match(experimentText(got), /Мой опыт/)
})
test('rejects unsafe or unsupported document shapes', () => {
  for (const doc of [
    {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'x',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    },
    { type: 'doc', content: [{ type: 'script' }] },
    {
      type: 'doc',
      content: Array.from({ length: 7 }, () => ({
        type: 'image',
        attrs: { src: 'data:image/png;base64,AA==' },
      })),
    },
    {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: 'data:image/png;base64,' + 'A'.repeat(180000) } }],
    },
  ])
    assert.throws(() => validateExperimentDocument(doc))
})
test('plain text keeps words of one paragraph together and separates blocks', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'world', marks: [{ type: 'bold' }] },
        ],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Next' }] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }],
          },
        ],
      },
    ],
  }
  assert.equal(experimentText(doc), 'Hello world\nNext\na\nb')
  assert.equal(excerptFrom(experimentText(doc)), 'Hello world Next a b')
})
test('tags, Cyrillic slug, reading and excerpt', () => {
  assert.deepEqual(normalizeTags([' #Тест  тег ', 'тест тег', 'JS']), ['тест тег', 'js'])
  assert.throws(() => normalizeTags(['ok', 4]))
  assert.equal(slugify('Қазақша мақала'), 'qazaqsha-maqala')
  assert.equal(
    readingMinutes({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one two three' }] }],
    }),
    1,
  )
  assert.equal(excerptFrom('one two three', 7), 'one…')
})
