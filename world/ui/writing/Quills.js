'use client'
// The pen case: everything for writing lies in one wooden tray. It never takes the cursor out of the text.
import { useRef, useState } from 'react'
import { useEditorState } from '@tiptap/react'
import { Button, Icon, Line, Pick, Pocket } from '../things'
import { cx } from '../scene'
import { useWorld } from '../context'
import { IMAGE_TYPES } from './images'
import { isLink } from './pen'
import { STAMPS } from './Stickers'

export const INK_COLORS = [
  [null, 'Обычные', 'Default'], ['#1f4fd1', 'Синие', 'Blue'], ['#d92d20', 'Красные', 'Red'], ['#16833a', 'Зелёные', 'Green'], ['#7a3fd6', 'Фиолетовые', 'Purple'],
  ['#e06c00', 'Оранжевые', 'Orange'], ['#c2185b', 'Малиновые', 'Crimson'], ['#8a5a2b', 'Коричневые', 'Brown'], ['#0e7c86', 'Бирюзовые', 'Teal'], ['#6b7280', 'Серые', 'Grey'],
]
export const MARKER_COLORS = [
  ['#fff176', 'Жёлтый', 'Yellow'], ['#b9f6ca', 'Зелёный', 'Green'], ['#ffc1e3', 'Розовый', 'Pink'], ['#b3e5fc', 'Голубой', 'Blue'], ['#ffd6a5', 'Оранжевый', 'Orange'], ['#e1c4ff', 'Сиреневый', 'Lilac'],
]
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40]
const ALIGN = [['left', 'alignLeft', 'По левому краю', 'Align left'], ['center', 'alignCenter', 'По центру', 'Centre'], ['right', 'alignRight', 'По правому краю', 'Align right'], ['justify', 'alignJustify', 'По ширине', 'Justify']]

const read = ({ editor }) => {
  if (!editor || editor.isDestroyed) return null
  const has = (name) => !!editor.schema.nodes[name] || !!editor.schema.marks[name]
  const is = (name, attrs) => has(name) && editor.isActive(name, attrs)
  const level = [1, 2, 3, 4].find((n) => editor.isActive('heading', { level: n }))
  const style = has('textStyle') ? editor.getAttributes('textStyle') : {}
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
    align: ALIGN.find(([name]) => editor.isActive({ textAlign: name }))?.[0] ?? 'left',
    bullet: is('bulletList'),
    ordered: is('orderedList'),
    checks: is('taskList'),
    item: is('taskItem') ? 'taskItem' : is('listItem') ? 'listItem' : null,
    table: is('table'),
    link: is('link') ? (editor.getAttributes('link').href ?? '') : null,
  }
}

/**
 * plain: only what notes can keep. onPicture(files), onNote(), onStamp(emoji): without them the tool is not in the case.
 * before, children: tools of the place itself, at the beginning and at the end.
 */
export function Quills(props) {
  // another editor, another case: what is pressed is read anew
  return <Case key={props.editor?.instanceId ?? 'none'} {...props} />
}

function Case({ editor, plain, off, onPicture, onNote, onStamp, before, children, className }) {
  const { t } = useWorld()
  const files = useRef(null)
  const now = useEditorState({ editor, selector: read }) ?? {}
  const blind = off || !editor
  const chain = () => editor.chain().focus()
  const tool = (icon, label, run, on, disabled) => (
    <button key={icon} type="button" className="quill" title={label} aria-label={label} aria-pressed={on === undefined ? undefined : !!on} disabled={blind || disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      <Icon name={icon} />
    </button>
  )
  const block = (v) => {
    const c = chain()
    if (now.block === 'quote' && v !== 'quote') c.lift('blockquote')
    if (v === 'p') c.setParagraph()
    else if (v === 'code') c.setCodeBlock()
    else if (v === 'quote') c.setParagraph().setBlockquote()
    else c.setHeading({ level: Number(v[1]) })
    c.run()
  }
  return (
    <div className={cx('quills', className)} role="toolbar" aria-label={t('Футляр с перьями', 'Pen case')}>
      <div className="quills-row">
        {before}
        <span className="quills-part">
          {tool('undo', t('Отменить (Ctrl+Z)', 'Undo (Ctrl+Z)'), () => chain().undo().run(), undefined, !now.undo)}
          {tool('redo', t('Повторить (Ctrl+Y)', 'Redo (Ctrl+Y)'), () => chain().redo().run(), undefined, !now.redo)}
        </span>
        <span className="quills-part">
          {plain ? (
            tool('heading', t('Заголовок', 'Heading'), () => (now.block === 'h2' ? chain().setParagraph() : chain().setHeading({ level: 2 })).run(), now.block !== 'p')
          ) : (
            <>
              <Pick
                label={t('Стиль абзаца', 'Paragraph style')}
                value={now.block ?? 'p'}
                disabled={blind}
                onChange={block}
                options={[
                  { value: 'p', label: t('Обычный текст', 'Normal text') },
                  ...[1, 2, 3, 4].map((n) => ({ value: `h${n}`, label: t(`Заголовок ${n}`, `Heading ${n}`) })),
                  { value: 'quote', label: t('Цитата', 'Quote') },
                  { value: 'code', label: t('Код', 'Code') },
                ]}
              />
              <Pick
                label={t('Размер букв', 'Letter size')}
                value={now.size ?? ''}
                disabled={blind}
                onChange={(v) => (v ? chain().setFontSize(`${v}px`) : chain().unsetFontSize()).run()}
                options={[{ value: '', label: t('Авто', 'Auto') }, ...SIZES.map((n) => ({ value: n, label: String(n) }))]}
              />
            </>
          )}
        </span>
        <span className="quills-part">
          {tool('bold', t('Жирный (Ctrl+B)', 'Bold (Ctrl+B)'), () => chain().toggleBold().run(), now.bold)}
          {tool('italic', t('Курсив (Ctrl+I)', 'Italic (Ctrl+I)'), () => chain().toggleItalic().run(), now.italic)}
          {!plain && tool('underline', t('Подчёркнутый (Ctrl+U)', 'Underline (Ctrl+U)'), () => chain().toggleUnderline().run(), now.underline)}
          {!plain && tool('strike', t('Зачёркнутый', 'Strikethrough'), () => chain().toggleStrike().run(), now.strike)}
        </span>
        {!plain && (
          <span className="quills-part">
            <Pocket label={t('Цвет чернил', 'Ink colour')} disabled={blind} button={<Mark icon="pen" color={now.ink ?? '#efe0bf'} />}>
              {(close) => (
                <Drops
                  title={t('Чернила', 'Ink')}
                  list={INK_COLORS.map(([color, ru, en]) => [color, t(ru, en)])}
                  value={now.ink}
                  round
                  onPick={(color) => {
                    ;(color ? chain().setColor(color) : chain().unsetColor()).run()
                    close()
                  }}
                >
                  <label className="drops-own">
                    <input type="color" value={now.ink ?? '#33241a'} onChange={(e) => chain().setColor(e.target.value).run()} />
                    {t('Свой цвет', 'Custom')}
                  </label>
                </Drops>
              )}
            </Pocket>
            <Pocket label={t('Маркер', 'Highlighter')} disabled={blind} button={<Mark icon="highlight" color={now.marker ?? '#fff176'} />}>
              {(close) => (
                <Drops
                  title={t('Маркер', 'Highlighter')}
                  list={MARKER_COLORS.map(([color, ru, en]) => [color, t(ru, en)])}
                  value={now.marker}
                  onPick={(color) => {
                    chain().setHighlight({ color }).run()
                    close()
                  }}
                >
                  <Button
                    icon="eraser"
                    onClick={() => {
                      chain().unsetHighlight().run()
                      close()
                    }}
                  >
                    {t('Убрать выделение', 'Remove highlight')}
                  </Button>
                </Drops>
              )}
            </Pocket>
            {tool('eraser', t('Очистить форматирование', 'Clear formatting'), () => chain().unsetAllMarks().clearNodes().run())}
            <Pocket label={t('Выравнивание', 'Alignment')} disabled={blind} icon={ALIGN.find(([name]) => name === now.align)?.[1] ?? 'alignLeft'}>
              {(close) => (
                <span className="drops-row">
                  {ALIGN.map(([name, icon, ru, en]) =>
                    tool(
                      icon,
                      t(ru, en),
                      () => {
                        chain().setTextAlign(name).run()
                        close()
                      },
                      now.align === name,
                    ),
                  )}
                </span>
              )}
            </Pocket>
          </span>
        )}
        <span className="quills-part">
          {tool('list', t('Маркированный список', 'Bulleted list'), () => chain().toggleBulletList().run(), now.bullet)}
          {tool('ordered', t('Нумерованный список', 'Numbered list'), () => chain().toggleOrderedList().run(), now.ordered)}
          {tool('checks', t('Список с галочками', 'Checklist'), () => chain().toggleTaskList().run(), now.checks)}
          {now.item && tool('indent', t('Увеличить отступ', 'Indent'), () => chain().sinkListItem(now.item).run())}
          {now.item && tool('outdent', t('Уменьшить отступ', 'Outdent'), () => chain().liftListItem(now.item).run())}
        </span>
        {!plain && (
          <span className="quills-part">
            <Pocket label={t('Ссылка', 'Link')} disabled={blind} button={<Icon name="link" />} aria-pressed={now.link != null}>
              {(close) => <LinkForm key={now.link ?? 'new'} editor={editor} href={now.link} close={close} />}
            </Pocket>
            {onPicture && tool('image', t('Картинка или фото', 'Picture or photo'), () => files.current.click())}
            {now.table ? (
              <TableTools editor={editor} chain={chain} t={t} />
            ) : (
              tool('table', t('Таблица 3×3', 'Table 3×3'), () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), false)
            )}
            {tool('minus', t('Разделитель', 'Divider'), () => chain().setHorizontalRule().run())}
          </span>
        )}
        {(onNote || onStamp) && (
          <span className="quills-part">
            {onNote && tool('note', t('Записка на лист', 'Sticky note'), onNote)}
            {onStamp && (
              <Pocket label={t('Наклейка', 'Stamp')} disabled={blind} icon="smile">
                {(close) => (
                  <span className="stamps">
                    {STAMPS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          onStamp(emoji)
                          close()
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </span>
                )}
              </Pocket>
            )}
          </span>
        )}
        {children && <span className="quills-part">{children}</span>}
      </div>
      {onPicture && (
        <input
          ref={files}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          multiple
          hidden
          onChange={(e) => {
            onPicture([...e.target.files])
            e.target.value = ''
          }}
        />
      )}
    </div>
  )
}

const Mark = ({ icon, color }) => (
  <span className="quill-mark">
    <Icon name={icon} />
    <i style={{ background: color }} />
  </span>
)

function Drops({ title, list, value, onPick, round, children }) {
  return (
    <span className="drops">
      <b>{title}</b>
      <span className="drops-grid">
        {list.map(([color, name]) => (
          <button key={name} type="button" title={name} aria-label={name} aria-pressed={value === color} data-round={round || undefined} style={{ '--own': color ?? '#2b2a3d' }} onClick={() => onPick(color)} />
        ))}
      </span>
      {children}
    </span>
  )
}

function LinkForm({ editor, href, close }) {
  const { t } = useWorld()
  const [text, setText] = useState(href ?? '')
  return (
    <form
      className="drops drops-link"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const raw = text.trim()
        const url = !raw || isLink(raw) ? raw : `https://${raw}`
        const c = editor.chain().focus()
        if (!url) c.extendMarkRange('link').unsetLink().run()
        else if (editor.state.selection.empty && href == null) c.insertContent([{ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href: url } }] }, { type: 'text', text: ' ' }]).run()
        else c.extendMarkRange('link').setLink({ href: url }).run()
        close()
      }}
    >
      <Line autoFocus type="text" inputMode="url" value={text} placeholder="https://" aria-label={t('Адрес ссылки', 'Link address')} onChange={(e) => setText(e.target.value)} />
      <span className="drops-row">
        <Button type="submit" tone="wax" icon="check">
          {t('Готово', 'Done')}
        </Button>
        {href && (
          <>
            <Button icon="external" label={t('Открыть', 'Open')} as="a" href={isLink(href) ? href : undefined} target="_blank" rel="noopener noreferrer" />
            <Button
              icon="unlink"
              label={t('Убрать ссылку', 'Remove link')}
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run()
                close()
              }}
            />
          </>
        )}
      </span>
    </form>
  )
}

function TableTools({ editor, chain, t }) {
  return (
    <Pocket label={t('Таблица', 'Table')} button={<Icon name="table" />} aria-pressed>
      {(close) => (
        <span className="drops drops-table">
          {[
            [t('+ строка', '+ row'), 'addRowAfter'],
            [t('+ столбец', '+ column'), 'addColumnAfter'],
            [t('− строка', '− row'), 'deleteRow'],
            [t('− столбец', '− column'), 'deleteColumn'],
            [t('Шапка', 'Header'), 'toggleHeaderRow'],
            [t('Объединить или разделить', 'Merge or split'), 'mergeOrSplit'],
            [t('Удалить таблицу', 'Delete table'), 'deleteTable'],
          ].map(([label, name]) => (
            <button
              key={name}
              type="button"
              disabled={!editor.can()[name]()}
              onClick={() => {
                chain()[name]().run()
                if (name === 'deleteTable') close()
              }}
            >
              {label}
            </button>
          ))}
        </span>
      )}
    </Pocket>
  )
}
