'use client'
// What lies under the book: a quiet row of tools for the words, or for the pen when he draws. The
// rare ones are behind a button. A press never takes the cursor out of the text.
import { useEffect, useRef, useState } from 'react'
import { useEditorState } from '@tiptap/react'
import Icon from '@/components/Icon'
import { Glyph, INKS, MARKERS } from '@/components/learning/docs/Ribbon'
import { STAMPS } from '@/components/learning/docs/Stickers'
import { INK, INK_NAMES, isFull, NIBS } from './Drawing'

const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40],
  ALIGN = [
    ['left', 'По левому краю', 'Align left'],
    ['center', 'По центру', 'Centre'],
    ['right', 'По правому краю', 'Align right'],
    ['justify', 'По ширине', 'Justify'],
  ],
  PAPERS = [
    ['ruled', 'Линии', 'Lines'],
    ['grid', 'Клетка', 'Grid'],
    ['plain', 'Чистый лист', 'Plain'],
  ],
  HANDS = [
    ['pen', 'Ручкой', 'Handwriting'],
    ['print', 'Печатный', 'Print'],
  ],
  /** A press must not take the focus from the text. */
  stay = (event) => event.target.localName !== 'input' && event.preventDefault()

/** A button with a panel over it. `children(close)` is what the panel shows. */
export function Pop({ label, button, disabled, className = '', children }) {
  const anchor = useRef(null),
    panel = useRef(null),
    was = useRef(false),
    [open, setOpen] = useState(false)
  useEffect(() => {
    const one = panel.current,
      toggle = (event) => setOpen(event.newState === 'open')
    one.addEventListener('toggle', toggle)
    return () => one.removeEventListener('toggle', toggle)
  }, [])
  const close = () => panel.current?.matches(':popover-open') && panel.current.hidePopover()
  useEffect(() => {
    if (!open) return
    const one = panel.current,
      box = anchor.current.getBoundingClientRect(),
      left = box.left + box.width / 2 - one.offsetWidth / 2
    one.style.left = `${Math.max(8, Math.min(left, innerWidth - one.offsetWidth - 8))}px`
    one.style.bottom = `${innerHeight - box.top + 10}px`
  }, [open])
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={className}
        title={label}
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={stay}
        onPointerDown={() => (was.current = panel.current.matches(':popover-open'))}
        onClick={() => !was.current && panel.current.showPopover()}
      >
        {button}
      </button>
      <div
        ref={panel}
        popover="auto"
        className="diary-pop"
        role="dialog"
        aria-label={label}
        onMouseDown={stay}
      >
        {open && children(close)}
      </div>
    </>
  )
}

const read = ({ editor }) => {
  if (!editor || editor.isDestroyed) return null
  const is = (name, attrs) => editor.isActive(name, attrs),
    level = [1, 2, 3, 4].find((n) => is('heading', { level: n })),
    style = editor.getAttributes('textStyle')
  return {
    undo: editor.can().undo(),
    redo: editor.can().redo(),
    block: level ? `h${level}` : is('codeBlock') ? 'code' : is('blockquote') ? 'quote' : 'p',
    bold: is('bold'),
    italic: is('italic'),
    underline: is('underline'),
    strike: is('strike'),
    ink: style.color ?? null,
    size: parseInt(style.fontSize, 10) || null,
    marker: is('highlight') ? (editor.getAttributes('highlight').color ?? '#fff176') : null,
    align: ALIGN.find(([name]) => is({ textAlign: name }))?.[0] ?? 'left',
    bullet: is('bulletList'),
    ordered: is('orderedList'),
    checks: is('taskList'),
    item: is('taskItem') ? 'taskItem' : is('listItem') ? 'listItem' : null,
    table: is('table'),
    link: is('link') ? (editor.getAttributes('link').href ?? '') : null,
    empty: editor.state.selection.empty,
  }
}

/**
 * `words`: `{ editor, addPictures }` of the open page, or null while there is none. `onSticker()`
 * sticks a note, `onSticker(emoji)` a stamp. `look`: `{ paper, hand }`, `setLook(change)`.
 */
export function WordTools({ words, onSticker, look, setLook, t }) {
  const editor = words?.editor ?? null,
    files = useRef(null),
    now = useEditorState({ editor, selector: read }) ?? {},
    off = !editor,
    chain = () => editor.chain().focus()
  const tool = (glyph, label, run, on, disabled) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on === undefined ? undefined : !!on}
      disabled={off || disabled}
      onMouseDown={stay}
      onClick={run}
    >
      {typeof glyph === 'string' ? <Glyph name={glyph} size={18} /> : glyph}
    </button>
  )
  const block = (to) => {
    const c = chain()
    if (now.block === 'quote' && to !== 'quote') c.lift('blockquote')
    if (to === 'p') c.setParagraph()
    else if (to === 'code') c.setCodeBlock()
    else if (to === 'quote') c.setParagraph().setBlockquote()
    else c.setHeading({ level: Number(to[1]) })
    c.run()
  }
  return (
    <div className="diary-tools" role="toolbar" aria-label={t('Письмо', 'Writing')}>
      <div>
        {tool(
          'undo',
          t('Отменить (Ctrl+Z)', 'Undo (Ctrl+Z)'),
          () => chain().undo().run(),
          undefined,
          !now.undo,
        )}
        {tool(
          'redo',
          t('Повторить (Ctrl+Y)', 'Redo (Ctrl+Y)'),
          () => chain().redo().run(),
          undefined,
          !now.redo,
        )}
      </div>
      <div>
        {tool(
          <b>{t('Ж', 'B')}</b>,
          t('Жирный (Ctrl+B)', 'Bold (Ctrl+B)'),
          () => chain().toggleBold().run(),
          now.bold,
        )}
        {tool(
          <i>{t('К', 'I')}</i>,
          t('Курсив (Ctrl+I)', 'Italic (Ctrl+I)'),
          () => chain().toggleItalic().run(),
          now.italic,
        )}
        {tool(
          <u>{t('Ч', 'U')}</u>,
          t('Подчёркнутый (Ctrl+U)', 'Underline (Ctrl+U)'),
          () => chain().toggleUnderline().run(),
          now.underline,
        )}
        {tool(
          <s>{t('З', 'S')}</s>,
          t('Зачёркнутый', 'Strikethrough'),
          () => chain().toggleStrike().run(),
          now.strike,
        )}
        <Pop
          label={t('Цвет чернил', 'Ink colour')}
          disabled={off}
          button={<i className="diary-drop" style={{ '--own': now.ink ?? '#f1efec' }} />}
        >
          {(close) => (
            <>
              <Drops
                list={INKS}
                value={now.ink}
                t={t}
                onPick={(color) => {
                  ;(color ? chain().setColor(color) : chain().unsetColor()).run()
                  close()
                }}
              />
              <label className="diary-own">
                {t('Свой цвет', 'Your own')}
                <input
                  type="color"
                  value={now.ink ?? '#23263a'}
                  onChange={(event) => chain().setColor(event.target.value).run()}
                />
              </label>
            </>
          )}
        </Pop>
        <Pop
          label={t('Маркер', 'Highlighter')}
          disabled={off}
          button={
            <i className="diary-drop diary-stroke" style={{ '--own': now.marker ?? '#fff176' }} />
          }
        >
          {(close) => (
            <>
              <Drops
                list={MARKERS}
                value={now.marker}
                t={t}
                onPick={(color) => {
                  chain().setHighlight({ color }).run()
                  close()
                }}
              />
              <button
                type="button"
                disabled={!now.marker}
                onClick={() => {
                  chain().unsetHighlight().run()
                  close()
                }}
              >
                {t('Убрать выделение', 'Remove highlight')}
              </button>
            </>
          )}
        </Pop>
      </div>
      <div>
        {tool(
          'bullet',
          t('Маркированный список', 'Bulleted list'),
          () => chain().toggleBulletList().run(),
          now.bullet,
        )}
        {tool(
          'check',
          t('Чек-лист', 'Checklist'),
          () => chain().toggleTaskList().run(),
          now.checks,
        )}
        <Pop
          label={t('Ещё для текста', 'More for the text')}
          disabled={off}
          button={<Icon name="more" size={18} />}
        >
          {(close) => <More {...{ now, chain, block, tool, close, t }} />}
        </Pop>
      </div>
      <div>
        {tool('image', t('Картинка в текст', 'Picture in the text'), () => files.current.click())}
        {tool('sticker', t('Приклеить записку', 'Stick a note'), () => onSticker())}
        <Pop
          label={t('Наклейка', 'Stamp')}
          disabled={off}
          button={<Glyph name="stamp" size={18} />}
        >
          {(close) => (
            <div className="diary-stamps">
              {STAMPS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSticker(emoji)
                    close()
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </Pop>
        <Pop
          label={t('Бумага и почерк', 'Paper and hand')}
          disabled={off}
          button={<Icon name="file" size={18} />}
        >
          {() => (
            <>
              <Row
                title={t('Бумага', 'Paper')}
                list={PAPERS}
                value={look.paper}
                t={t}
                onPick={(paper) => setLook({ paper })}
              />
              <Row
                title={t('Почерк', 'Hand')}
                list={HANDS}
                value={look.hand}
                t={t}
                onPick={(hand) => setLook({ hand })}
              />
            </>
          )}
        </Pop>
      </div>
      <input
        ref={files}
        type="file"
        hidden
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label={t('Выбрать картинки', 'Choose pictures')}
        onChange={(event) => {
          words?.addPictures([...event.target.files])
          event.target.value = ''
        }}
      />
    </div>
  )
}

function Drops({ list, value, onPick, t }) {
  return (
    <div className="diary-drops">
      {list.map(({ color, ru, en }) => (
        <button
          key={ru}
          type="button"
          style={{ '--own': color ?? '#23263a' }}
          title={t(ru, en)}
          aria-label={t(ru, en)}
          aria-pressed={value === color}
          onClick={() => onPick(color)}
        />
      ))}
    </div>
  )
}

function Row({ title, list, value, onPick, t }) {
  return (
    <div className="diary-row" role="group" aria-label={title}>
      <span>{title}</span>
      {list.map(([key, ...name]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}>
          {t(...name)}
        </button>
      ))}
    </div>
  )
}

/** The rest of what the text can be: styles, sizes, sides, lists, a table, a link. */
function More({ now, chain, block, tool, close, t }) {
  const [url, setUrl] = useState(now.link ?? '')
  const link = (event) => {
    event.preventDefault()
    const text = url.trim(),
      href = /^(https?:\/\/|mailto:)/i.test(text) ? text : `https://${text}`,
      c = chain()
    if (!text) c.extendMarkRange('link').unsetLink()
    else if (now.link === null && now.empty)
      c.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })
    else c.extendMarkRange('link').setLink({ href })
    c.run()
    close()
  }
  return (
    <div className="diary-more">
      <Row
        title={t('Строка', 'Line')}
        list={[
          ['p', 'Текст', 'Text'],
          ['h1', 'Заголовок 1', 'Heading 1'],
          ['h2', '2', '2'],
          ['h3', '3', '3'],
          ['h4', '4', '4'],
        ]}
        value={now.block}
        onPick={block}
        t={t}
      />
      <Row
        title={t('Размер', 'Size')}
        list={[['', 'Обычный', 'Normal'], ...SIZES.map((n) => [n, `${n}`, `${n}`])]}
        value={now.size ?? ''}
        onPick={(n) => (n ? chain().setFontSize(`${n}px`) : chain().unsetFontSize()).run()}
        t={t}
      />
      <div className="diary-row">
        {ALIGN.map(([side, ru, en]) =>
          tool(side, t(ru, en), () => chain().setTextAlign(side).run(), now.align === side),
        )}
        {tool(
          'ordered',
          t('Нумерованный список', 'Numbered list'),
          () => chain().toggleOrderedList().run(),
          now.ordered,
        )}
        {tool(
          'indent',
          t('Увеличить отступ', 'Indent'),
          () => chain().sinkListItem(now.item).run(),
          undefined,
          !now.item,
        )}
        {tool(
          'outdent',
          t('Уменьшить отступ', 'Outdent'),
          () => chain().liftListItem(now.item).run(),
          undefined,
          !now.item,
        )}
      </div>
      <div className="diary-row">
        {tool(
          'quote',
          t('Цитата', 'Quote'),
          () => block(now.block === 'quote' ? 'p' : 'quote'),
          now.block === 'quote',
        )}
        {tool(
          'code',
          t('Код', 'Code'),
          () => block(now.block === 'code' ? 'p' : 'code'),
          now.block === 'code',
        )}
        {tool('hr', t('Разделитель', 'Divider'), () => chain().setHorizontalRule().run())}
        {tool(
          'table',
          t('Таблица 3 на 3', 'Table 3 by 3'),
          () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          now.table,
        )}
        {tool('eraser', t('Очистить оформление', 'Clear formatting'), () =>
          chain().unsetAllMarks().clearNodes().run(),
        )}
      </div>
      {now.table && (
        <div className="diary-row diary-table" role="group" aria-label={t('Таблица', 'Table')}>
          {[
            [t('+ строка', '+ row'), () => chain().addRowAfter().run()],
            [t('+ столбец', '+ column'), () => chain().addColumnAfter().run()],
            [t('Без строки', 'Delete row'), () => chain().deleteRow().run()],
            [t('Без столбца', 'Delete column'), () => chain().deleteColumn().run()],
            [t('Шапка', 'Header'), () => chain().toggleHeaderRow().run()],
            [t('Объединить', 'Merge'), () => chain().mergeOrSplit().run()],
            [t('Удалить таблицу', 'Delete table'), () => chain().deleteTable().run()],
          ].map(([name, run]) => (
            <button key={name} type="button" onClick={run}>
              {name}
            </button>
          ))}
        </div>
      )}
      <form className="diary-row" onSubmit={link}>
        <input
          type="text"
          value={url}
          placeholder={t('Адрес ссылки', 'Link address')}
          aria-label={t('Адрес ссылки', 'Link address')}
          onChange={(event) => setUrl(event.target.value)}
        />
        <button type="submit" disabled={!url.trim() && now.link === null}>
          {!url.trim() && now.link !== null
            ? t('Убрать ссылку', 'Unlink')
            : t('Вставить', 'Insert')}
        </button>
      </form>
    </div>
  )
}

/** The pen of the drawing. */
export function PenTools({ pen, setPen, strokes, onChange, t }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return undefined
    const timer = setTimeout(() => setSure(false), 3500)
    return () => clearTimeout(timer)
  }, [sure])
  return (
    <div className="diary-tools" role="toolbar" aria-label={t('Рисунок', 'Drawing')}>
      <div role="radiogroup" aria-label={t('Цвет пера', 'Pen colour')}>
        {Object.entries(INK).map(([color, own]) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={pen.color === color}
            title={t(...INK_NAMES[color])}
            aria-label={t(...INK_NAMES[color])}
            onClick={() => setPen({ color })}
          >
            <i className="diary-drop" style={{ '--own': own }} />
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label={t('Толщина пера', 'Pen width')}>
        {NIBS.map(([width, ru, en]) => (
          <button
            key={width}
            type="button"
            role="radio"
            aria-checked={pen.width === width}
            title={t(ru, en)}
            aria-label={t(ru, en)}
            onClick={() => setPen({ width })}
          >
            <i className="diary-nib" style={{ height: width + 1 }} />
          </button>
        ))}
      </div>
      <div>
        <button
          type="button"
          title={t('Отменить штрих', 'Undo the stroke')}
          aria-label={t('Отменить штрих', 'Undo the stroke')}
          disabled={!strokes.length}
          onClick={() => onChange(strokes.slice(0, -1))}
        >
          <Glyph name="undo" size={18} />
        </button>
        <button
          type="button"
          data-sure={sure || undefined}
          disabled={!strokes.length}
          onClick={() => {
            if (sure) onChange([])
            setSure(!sure)
          }}
        >
          {sure ? t('Точно стереть?', 'Really clear?') : t('Стереть всё', 'Clear all')}
        </button>
      </div>
      <div>
        <button type="button" onClick={() => setPen({ on: false })}>
          {t('Готово', 'Done')}
        </button>
      </div>
      {isFull(strokes) && (
        <p role="status">
          {t('Места больше нет: отмените несколько штрихов.', 'No room left: undo some strokes.')}
        </p>
      )}
    </div>
  )
}
