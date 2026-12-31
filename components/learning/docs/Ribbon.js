'use client'
// The ribbon: everything for writing, grouped like Word. Buttons keep the editor's
// selection (mousedown is prevented), popovers are fixed-positioned so a horizontally
// scrolling ribbon on phones never clips them.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { onPage } from '@/components/room/place'
import { Select } from '@/components/ui'
import { STAMPS } from './Stickers'

export const INKS = [
  { color: null, ru: 'Обычные', en: 'Default' },
  { color: '#1f4fd1', ru: 'Синие', en: 'Blue' },
  { color: '#d92d20', ru: 'Красные', en: 'Red' },
  { color: '#16833a', ru: 'Зелёные', en: 'Green' },
  { color: '#7a3fd6', ru: 'Фиолетовые', en: 'Purple' },
  { color: '#e06c00', ru: 'Оранжевые', en: 'Orange' },
  { color: '#c2185b', ru: 'Малиновые', en: 'Crimson' },
  { color: '#8a5a2b', ru: 'Коричневые', en: 'Brown' },
  { color: '#0e7c86', ru: 'Бирюзовые', en: 'Teal' },
  { color: '#6b7280', ru: 'Серые', en: 'Grey' },
]
export const MARKERS = [
  { color: '#fff176', ru: 'Жёлтый', en: 'Yellow' },
  { color: '#b9f6ca', ru: 'Зелёный', en: 'Green' },
  { color: '#ffc1e3', ru: 'Розовый', en: 'Pink' },
  { color: '#b3e5fc', ru: 'Голубой', en: 'Blue' },
  { color: '#ffd6a5', ru: 'Оранжевый', en: 'Orange' },
  { color: '#e1c4ff', ru: 'Сиреневый', en: 'Lilac' },
]
const SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px']

const PATHS = {
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  justify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  bullet: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  ordered: 'M10 6h10M10 12h10M10 18h10M4 4h1v4M4 8h2M4 14.5a1 1 0 0 1 2 0c0 1-2 1.5-2 3h2',
  check: 'M4 5h4v4H4zM4 15h4v4H4zM5 7l1 1 2-2M11 7h9M11 17h9',
  image: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9.5h.01',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  quote: 'M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6',
  code: 'm9 8-4 4 4 4M15 8l4 4-4 4',
  hr: 'M4 12h16',
  sticker: 'M5 4h14v10l-6 6H5zM13 20v-6h6',
  stamp: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z',
  eraser: 'M8 20h12M5.5 13.5 13 6l5 5-7.5 7.5H8z',
  indent: 'M4 6h16M10 10h10M10 14h10M4 18h16M4 9l3 3-3 3',
  outdent: 'M4 6h16M10 10h10M10 14h10M4 18h16M7 9l-3 3 3 3',
}
export function Glyph({ name, size = 17 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

function Popover({ label, button, children, className = '', disabled }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null),
    panel = useRef(null)
  useEffect(() => {
    if (!open) return
    const outside = (e) => {
      if (!root.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false)
    }
    const key = (e) => e.key === 'Escape' && setOpen(false)
    const away = () => setOpen(false)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', away)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', away)
    }
  }, [open])
  useLayoutEffect(() => {
    if (!open || !panel.current || !root.current) return
    const r = root.current.getBoundingClientRect(),
      [x, y] = onPage(r.left, r.bottom),
      p = panel.current
    const left = Math.max(8, Math.min(x, innerWidth - p.offsetWidth - 8))
    p.style.left = left + 'px'
    p.style.top = y + 6 + 'px'
  }, [open])
  return (
    <span className={`rb-pop ${className}`} ref={root}>
      <button
        type="button"
        className={`rb-btn ${open ? 'active' : ''}`}
        title={label}
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        {button}
        <svg className="rb-caret" viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
          <path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open &&
        createPortal(
          // A portal: the ribbon's backdrop-filter would otherwise trap and clip a fixed panel.
          <div
            ref={panel}
            className="rb-panel"
            role="dialog"
            aria-label={label}
            onMouseDown={(e) => e.target.tagName !== 'INPUT' && e.preventDefault()}
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </span>
  )
}

export default function Ribbon({ editor, t, disabled, onPickImage, onAddSticker, onAddStamp }) {
  const [link, setLink] = useState('')
  if (!editor) return <div className="doc-ribbon" aria-hidden="true" />
  const chain = () => editor.chain().focus()
  const is = (name, attrs) => editor.isActive(name, attrs)
  const btn = (label, name, action, active, extra) => (
    <button
      type="button"
      className={`rb-btn ${active ? 'active' : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : Boolean(active)}
      disabled={disabled || extra?.disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
    >
      {typeof name === 'string' ? <Glyph name={name} /> : name}
    </button>
  )

  const block = is('heading', { level: 1 })
    ? 'h1'
    : is('heading', { level: 2 })
      ? 'h2'
      : is('heading', { level: 3 })
        ? 'h3'
        : is('heading', { level: 4 })
          ? 'h4'
          : is('codeBlock')
            ? 'code'
            : is('blockquote')
              ? 'quote'
              : 'p'
  function setBlock(v) {
    const c = chain()
    if (is('blockquote') && v !== 'quote') c.lift('blockquote')
    if (v === 'p') c.setParagraph()
    else if (v === 'code') c.setCodeBlock()
    else if (v === 'quote') c.setParagraph().setBlockquote()
    else c.setHeading({ level: Number(v[1]) })
    c.run()
  }
  const ink = editor.getAttributes('textStyle').color || null
  const size = editor.getAttributes('textStyle').fontSize || ''
  const marker = is('highlight') ? editor.getAttributes('highlight').color || '#fff176' : null
  const inTable = is('table')

  return (
    <div className="doc-ribbon" role="toolbar" aria-label={t('Форматирование', 'Formatting')}>
      <div className="rb-group">
        {btn(
          t('Отменить (Ctrl+Z)', 'Undo (Ctrl+Z)'),
          'undo',
          () => chain().undo().run(),
          undefined,
          { disabled: !editor.can().undo() },
        )}
        {btn(
          t('Повторить (Ctrl+Y)', 'Redo (Ctrl+Y)'),
          'redo',
          () => chain().redo().run(),
          undefined,
          { disabled: !editor.can().redo() },
        )}
      </div>
      <div className="rb-group">
        <Select
          className="rb-select rb-style"
          aria-label={t('Стиль абзаца', 'Paragraph style')}
          value={block}
          disabled={disabled}
          onChange={setBlock}
          options={[
            { value: 'p', label: t('Обычный текст', 'Normal text') },
            { value: 'h1', label: t('Заголовок 1', 'Heading 1') },
            { value: 'h2', label: t('Заголовок 2', 'Heading 2') },
            { value: 'h3', label: t('Заголовок 3', 'Heading 3') },
            { value: 'h4', label: t('Заголовок 4', 'Heading 4') },
            { value: 'quote', label: t('Цитата', 'Quote') },
            { value: 'code', label: t('Код', 'Code') },
          ]}
        />
        <Select
          className="rb-select rb-size"
          aria-label={t('Размер шрифта', 'Font size')}
          value={size}
          disabled={disabled}
          onChange={(v) => (v ? chain().setFontSize(v).run() : chain().unsetFontSize().run())}
          options={[
            { value: '', label: t('Авто', 'Auto') },
            ...SIZES.map((s) => ({ value: s, label: s.replace('px', '') })),
          ]}
        />
      </div>
      <div className="rb-group">
        {btn(
          t('Жирный (Ctrl+B)', 'Bold (Ctrl+B)'),
          <b className="rb-letter">Ж</b>,
          () => chain().toggleBold().run(),
          is('bold'),
        )}
        {btn(
          t('Курсив (Ctrl+I)', 'Italic (Ctrl+I)'),
          <i className="rb-letter serif">К</i>,
          () => chain().toggleItalic().run(),
          is('italic'),
        )}
        {btn(
          t('Подчёркнутый (Ctrl+U)', 'Underline (Ctrl+U)'),
          <u className="rb-letter">Ч</u>,
          () => chain().toggleUnderline().run(),
          is('underline'),
        )}
        {btn(
          t('Зачёркнутый', 'Strikethrough'),
          <s className="rb-letter">З</s>,
          () => chain().toggleStrike().run(),
          is('strike'),
        )}
        <Popover
          label={t('Цвет чернил', 'Ink colour')}
          disabled={disabled}
          button={
            <span className="rb-ink">
              <svg
                viewBox="0 0 24 24"
                width="17"
                height="17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 4l5 5-9.5 9.5H6v-4.5z" />
              </svg>
              <span className="rb-swatch-bar" style={{ background: ink || 'var(--text)' }} />
            </span>
          }
        >
          {(close) => (
            <div className="rb-swatches">
              <p className="rb-panel-title">{t('Чернила', 'Ink')}</p>
              <div className="rb-swatch-grid">
                {INKS.map((i) => (
                  <button
                    key={i.ru}
                    type="button"
                    className={`rb-swatch ink ${ink === i.color ? 'on' : ''}`}
                    style={{ '--c': i.color || '#1d1d1f' }}
                    title={t(i.ru, i.en)}
                    aria-label={t(i.ru, i.en)}
                    onClick={() => {
                      i.color ? chain().setColor(i.color).run() : chain().unsetColor().run()
                      close()
                    }}
                  />
                ))}
              </div>
              <label className="rb-custom">
                {t('Свой цвет', 'Custom')}
                <input
                  type="color"
                  value={ink || '#1d1d1f'}
                  onChange={(e) => chain().setColor(e.target.value).run()}
                />
              </label>
            </div>
          )}
        </Popover>
        <Popover
          label={t('Маркер (выделение)', 'Highlighter')}
          disabled={disabled}
          button={
            <span className="rb-ink">
              <svg
                viewBox="0 0 24 24"
                width="17"
                height="17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 15-3 3h5l1.5-1.5M9 15l7.5-7.5a2.1 2.1 0 0 1 3 3L12 18M9 15l3 3" />
              </svg>
              <span className="rb-swatch-bar" style={{ background: marker || '#fff176' }} />
            </span>
          }
        >
          {(close) => (
            <div className="rb-swatches">
              <p className="rb-panel-title">{t('Маркер', 'Highlighter')}</p>
              <div className="rb-swatch-grid">
                {MARKERS.map((m) => (
                  <button
                    key={m.color}
                    type="button"
                    className={`rb-swatch ${marker === m.color ? 'on' : ''}`}
                    style={{ '--c': m.color }}
                    title={t(m.ru, m.en)}
                    aria-label={t(m.ru, m.en)}
                    onClick={() => {
                      chain().setHighlight({ color: m.color }).run()
                      close()
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="rb-panel-action"
                onClick={() => {
                  chain().unsetHighlight().run()
                  close()
                }}
              >
                {t('Убрать выделение', 'Remove highlight')}
              </button>
            </div>
          )}
        </Popover>
        {btn(t('Очистить форматирование', 'Clear formatting'), 'eraser', () =>
          chain().unsetAllMarks().clearNodes().run(),
        )}
      </div>
      <div className="rb-group">
        {btn(
          t('По левому краю', 'Align left'),
          'left',
          () => chain().setTextAlign('left').run(),
          !['center', 'right', 'justify'].some((a) => editor.isActive({ textAlign: a })),
        )}
        {btn(
          t('По центру', 'Centre'),
          'center',
          () => chain().setTextAlign('center').run(),
          editor.isActive({ textAlign: 'center' }),
        )}
        {btn(
          t('По правому краю', 'Align right'),
          'right',
          () => chain().setTextAlign('right').run(),
          editor.isActive({ textAlign: 'right' }),
        )}
        {btn(
          t('По ширине', 'Justify'),
          'justify',
          () => chain().setTextAlign('justify').run(),
          editor.isActive({ textAlign: 'justify' }),
        )}
      </div>
      <div className="rb-group">
        {btn(
          t('Маркированный список', 'Bulleted list'),
          'bullet',
          () => chain().toggleBulletList().run(),
          is('bulletList'),
        )}
        {btn(
          t('Нумерованный список', 'Numbered list'),
          'ordered',
          () => chain().toggleOrderedList().run(),
          is('orderedList'),
        )}
        {btn(
          t('Чек-лист', 'Checklist'),
          'check',
          () => chain().toggleTaskList().run(),
          is('taskList'),
        )}
        {(is('listItem') || is('taskItem')) && (
          <>
            {btn(t('Увеличить отступ', 'Indent'), 'indent', () =>
              chain()
                .sinkListItem(is('taskItem') ? 'taskItem' : 'listItem')
                .run(),
            )}
            {btn(t('Уменьшить отступ', 'Outdent'), 'outdent', () =>
              chain()
                .liftListItem(is('taskItem') ? 'taskItem' : 'listItem')
                .run(),
            )}
          </>
        )}
      </div>
      <div className="rb-group">
        {btn(t('Картинка или фото', 'Picture or photo'), 'image', onPickImage)}
        {btn(
          t('Таблица 3×3', 'Table 3×3'),
          'table',
          () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          inTable,
        )}
        <Popover label={t('Ссылка', 'Link')} disabled={disabled} button={<Glyph name="link" />}>
          {(close) => (
            <form
              className="rb-link"
              onSubmit={(e) => {
                e.preventDefault()
                const url = link.trim()
                if (!url) chain().extendMarkRange('link').unsetLink().run()
                else {
                  const href = /^(https?:\/\/|mailto:)/i.test(url) ? url : 'https://' + url
                  if (editor.state.selection.empty && !is('link'))
                    chain()
                      .insertContent({
                        type: 'text',
                        text: url,
                        marks: [{ type: 'link', attrs: { href } }],
                      })
                      .run()
                  else chain().extendMarkRange('link').setLink({ href }).run()
                }
                setLink('')
                close()
              }}
            >
              <input
                autoFocus
                className="input"
                placeholder="https://…"
                defaultValue={editor.getAttributes('link').href || ''}
                onChange={(e) => setLink(e.target.value)}
                aria-label={t('Адрес ссылки', 'Link address')}
              />
              <button type="submit" className="button button-primary">
                OK
              </button>
            </form>
          )}
        </Popover>
        {btn(
          t('Цитата', 'Quote'),
          'quote',
          () => chain().toggleBlockquote().run(),
          is('blockquote'),
        )}
        {btn(
          t('Блок кода', 'Code block'),
          'code',
          () => chain().toggleCodeBlock().run(),
          is('codeBlock'),
        )}
        {btn(t('Разделитель', 'Divider'), 'hr', () => chain().setHorizontalRule().run())}
      </div>
      <div className="rb-group">
        <button
          type="button"
          className="rb-btn rb-wide"
          title={t('Стикер-заметка на лист', 'Sticky note on the page')}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onAddSticker}
        >
          <Glyph name="sticker" />
          <span>{t('Стикер', 'Sticker')}</span>
        </button>
        <Popover
          label={t('Наклейка', 'Stamp')}
          disabled={disabled}
          button={<span className="rb-emoji">⭐</span>}
        >
          {(close) => (
            <div className="rb-stamps">
              {STAMPS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    onAddStamp(e)
                    close()
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </Popover>
      </div>
      {inTable && (
        <div className="rb-group rb-table" aria-label={t('Таблица', 'Table')}>
          {[
            [t('+ строка', '+ row'), () => chain().addRowAfter().run()],
            [t('+ столбец', '+ column'), () => chain().addColumnAfter().run()],
            [t('− строка', '− row'), () => chain().deleteRow().run()],
            [t('− столбец', '− column'), () => chain().deleteColumn().run()],
            [t('Шапка', 'Header'), () => chain().toggleHeaderRow().run()],
            [t('Объединить', 'Merge'), () => chain().mergeOrSplit().run()],
            [t('Удалить таблицу', 'Delete table'), () => chain().deleteTable().run()],
          ].map(([label, action]) => (
            <button
              key={label}
              type="button"
              className="rb-btn rb-text"
              onMouseDown={(e) => e.preventDefault()}
              onClick={action}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
