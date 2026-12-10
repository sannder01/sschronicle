'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { api } from '@/lib/client'
import { PHOTO_TYPES, prepareDiaryPhoto } from '@/lib/diary/photos.mjs'
import { normalizeTags, readingMinutes } from '@/lib/experiments/format.mjs'
import { useApp } from '../AppContext'
import { Button, ErrorState, LoadingState } from '../ui'
import Icon from '../Icon'
import { OUTCOMES, readingLabel } from './shared'
import PublishDialog from './PublishDialog'
import './lab.css'

const MAX_IMAGES = 6
const SAFE_LINK = /^(https?:\/\/|mailto:)/i
const SAFE_IMAGE = /^data:image\/(jpeg|png|webp);base64,/
const LANGUAGE = /^[a-z0-9+#.-]{1,24}$/i

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      isAllowedUri: (url) => SAFE_LINK.test(url),
    },
  }),
  Image.configure({ allowBase64: true }),
]

/** Drops what the server would refuse (foreign images, extra images, odd links), so saving never gets stuck. */
function cleanDocument(node, state = { images: 0 }) {
  if (!node || typeof node !== 'object') return null
  if (node.type === 'image') {
    const src = node.attrs?.src
    if (typeof src !== 'string' || !SAFE_IMAGE.test(src) || state.images >= MAX_IMAGES) return null
    state.images++
    return { type: 'image', attrs: { src, alt: node.attrs?.alt || null } }
  }
  if (node.type === 'text') {
    if (!node.marks) return node
    return {
      ...node,
      marks: node.marks.filter(
        (mark) => mark.type !== 'link' || SAFE_LINK.test(mark.attrs?.href || ''),
      ),
    }
  }
  const next = { ...node }
  if (node.type === 'codeBlock' && node.attrs?.language && !LANGUAGE.test(node.attrs.language))
    next.attrs = { ...node.attrs, language: null }
  if (!node.content) return next
  const content = node.content.map((child) => cleanDocument(child, state)).filter(Boolean)
  if (
    ['bulletList', 'orderedList', 'blockquote', 'listItem'].includes(node.type) &&
    !content.length
  )
    return null
  if (node.type === 'listItem' && !['paragraph', 'image'].includes(content[0]?.type))
    content.unshift({ type: 'paragraph' })
  if (node.type === 'doc' && !content.length) content.push({ type: 'paragraph' })
  next.content = content
  return next
}

function countImages(node) {
  if (!node) return 0
  return (
    (node.type === 'image' ? 1 : 0) + (node.content || []).reduce((n, c) => n + countImages(c), 0)
  )
}

function imageFiles(transfer) {
  return [...(transfer?.files || [])].filter((file) => PHOTO_TYPES.includes(file.type))
}

function useAutoHeight(ref, value) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [ref, value])
}

export default function ExperimentEditor({ id }) {
  const { t } = useApp(),
    [item, setItem] = useState(null),
    [error, setError] = useState(null)
  const load = () => {
    setError(null)
    api(`/api/experiments/${id}`).then(setItem).catch(setError)
  }
  useEffect(load, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (error)
    return error.status === 404 ? (
      <div className="lab-missing">
        <h1>{t('Эксперимент не найден', 'Experiment not found')}</h1>
        <Link className="button button-secondary" href="/app/lab">
          {t('Ко всем экспериментам', 'All experiments')}
        </Link>
      </div>
    ) : (
      <ErrorState error={error} onRetry={load} t={t} />
    )
  if (!item) return <LoadingState />
  return <Workspace key={item.id} initial={item} />
}

function Workspace({ initial }) {
  const { t, notify, user } = useApp(),
    router = useRouter(),
    id = initial.id,
    [item, setItem] = useState(initial),
    [title, setTitle] = useState(initial.title),
    [summary, setSummary] = useState(initial.summary),
    [tags, setTags] = useState(initial.tags),
    [tagDraft, setTagDraft] = useState(''),
    [tagError, setTagError] = useState(''),
    [outcome, setOutcome] = useState(initial.outcome),
    [state, setState] = useState('saved'),
    [conflict, setConflict] = useState(null),
    [publishOpen, setPublishOpen] = useState(false),
    [publishing, setPublishing] = useState(false),
    [link, setLink] = useState(null),
    titleRef = useRef(null),
    summaryRef = useRef(null),
    fileRef = useRef(null),
    editorRef = useRef(null),
    versionRef = useRef(initial.version),
    pending = useRef({}),
    chain = useRef(Promise.resolve()),
    timer = useRef(0),
    stateRef = useRef('saved')
  stateRef.current = state
  useAutoHeight(titleRef, title)
  useAutoHeight(summaryRef, summary)

  // ---------- Saving: one request at a time, always with the latest version ----------
  const save = useCallback(
    (extra) => {
      clearTimeout(timer.current)
      const run = async () => {
        const body = { ...pending.current, ...extra }
        if (!Object.keys(body).length) return null
        pending.current = {}
        setState('saving')
        try {
          const saved = await api(`/api/experiments/${id}`, {
            method: 'PATCH',
            body: { ...body, version: versionRef.current },
          })
          versionRef.current = saved.version
          setItem(saved)
          setState(Object.keys(pending.current).length ? 'dirty' : 'saved')
          return saved
        } catch (cause) {
          // eslint-disable-next-line no-unused-vars
          const { status: _status, ...edits } = body
          pending.current = { ...edits, ...pending.current }
          if (cause.status === 409) {
            setConflict(cause.data?.current || null)
            setState('conflict')
          } else setState('error')
          throw cause
        }
      }
      const next = chain.current.then(run, run)
      chain.current = next.catch(() => {})
      return next
    },
    [id],
  )
  const queue = useCallback(
    (patch) => {
      Object.assign(pending.current, patch)
      if (stateRef.current === 'conflict') return
      setState('dirty')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => save().catch(() => {}), 900)
    },
    [save],
  )

  // Leaving the page: warn while something is unsaved, flush when the editor closes.
  useEffect(() => {
    const warn = (event) => {
      if (['dirty', 'saving', 'error', 'conflict'].includes(stateRef.current))
        event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (stateRef.current === 'dirty') save().catch(() => {})
    }
  }, [save])

  // ---------- Images: compressed in the browser like diary photos ----------
  const insertFiles = useCallback(
    async (files, position) => {
      const editor = editorRef.current
      if (!editor) return
      const room = MAX_IMAGES - countImages(editor.getJSON()),
        accepted = files.slice(0, Math.max(0, room))
      if (accepted.length < files.length)
        notify(
          t('Не больше 6 картинок в одном эксперименте.', 'Up to 6 images per experiment.'),
          'error',
        )
      for (const file of accepted) {
        try {
          const photo = await prepareDiaryPhoto(file)
          const content = { type: 'image', attrs: { src: photo.src, alt: null } }
          if (position == null) editor.chain().focus().insertContent(content).run()
          else editor.chain().focus().insertContentAt(position, content).run()
        } catch (cause) {
          notify(
            cause.message === 'PHOTO_TYPE'
              ? t('Подходят JPEG, PNG и WebP.', 'Use JPEG, PNG or WebP.')
              : t(
                  'Картинка слишком большая: до 20 МБ и 40 Мп.',
                  'Image too large: up to 20 MB and 40 MP.',
                ),
            'error',
          )
        }
      }
    },
    [notify, t],
  )

  const editor = useEditor({
    extensions,
    content: initial.document,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'lab-prose lab-editor-prose',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('Текст эксперимента', 'Experiment text'),
        'data-placeholder': t(
          'Что проверяли, как, что получилось и что из этого следует…',
          'What you tested, how, what happened and what follows…',
        ),
      },
      // images come only through upload, paste or drop of files, never from foreign URLs
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*>/gi, ''),
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData)
        if (!files.length) return false
        insertFiles(files)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false
        const files = imageFiles(event.dataTransfer)
        if (!files.length) return false
        event.preventDefault()
        insertFiles(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate: ({ editor: current }) => queue({ document: cleanDocument(current.getJSON()) }),
  })
  editorRef.current = editor

  // ---------- Fields ----------
  function addTag() {
    const value = tagDraft.trim()
    if (!value) return
    try {
      const next = normalizeTags([...tags, value])
      setTags(next)
      setTagDraft('')
      setTagError('')
      queue({ tags: next })
    } catch {
      setTagError(
        tags.length >= 5
          ? t('Не больше 5 тегов.', 'Up to 5 tags.')
          : t(
              'Тег: до 32 символов — буквы, цифры, пробел и - + # . _',
              'Tag: up to 32 characters — letters, digits, space and - + # . _',
            ),
      )
    }
  }
  function removeTag(name) {
    const next = tags.filter((tag) => tag !== name)
    setTags(next)
    queue({ tags: next })
  }

  // ---------- Conflicts ----------
  function takeTheirs() {
    if (!conflict) return
    pending.current = {}
    versionRef.current = conflict.version
    setItem(conflict)
    setTitle(conflict.title)
    setSummary(conflict.summary)
    setTags(conflict.tags)
    setOutcome(conflict.outcome)
    editor?.commands.setContent(conflict.document, { emitUpdate: false })
    setConflict(null)
    setState('saved')
  }
  function keepMine() {
    if (!conflict) return
    versionRef.current = conflict.version
    setConflict(null)
    setState('dirty')
    save().catch(() => {})
  }

  // ---------- Publishing ----------
  async function publish() {
    setPublishing(true)
    try {
      await save({ status: 'published' })
      setPublishOpen(false)
      notify(t('Опубликовано. Ссылка готова.', 'Published. The link is ready.'))
    } catch (cause) {
      if (cause.code === 'EMPTY_EXPERIMENT') {
        setPublishOpen(false)
        notify(
          t(
            'Для публикации нужны название и текст.',
            'A title and some text are needed to publish.',
          ),
          'error',
        )
        save().catch(() => {})
      } else notify(t('Не удалось опубликовать.', 'Could not publish.'), 'error')
    } finally {
      setPublishing(false)
    }
  }
  async function unpublish() {
    try {
      await save({ status: 'draft' })
      notify(t('Снято с публикации.', 'Unpublished.'))
    } catch {
      notify(t('Не удалось сохранить.', 'Could not save.'), 'error')
    }
  }
  async function done(event) {
    event.preventDefault()
    try {
      await save()
    } catch {
      return
    }
    router.push(`/app/lab/${id}`)
  }

  // ---------- Links ----------
  function openLink() {
    setLink(editor?.getAttributes('link').href || '')
  }
  function applyLink(event) {
    event.preventDefault()
    let href = link.trim()
    if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href)) href = `https://${href}`
    const chainLink = editor.chain().focus().extendMarkRange('link')
    if (!href) chainLink.unsetLink().run()
    else if (SAFE_LINK.test(href)) chainLink.setLink({ href }).run()
    else {
      notify(
        t(
          'Ссылка должна начинаться с http(s):// или mailto:',
          'Links must start with http(s):// or mailto:',
        ),
        'error',
      )
      return
    }
    setLink(null)
  }

  const words = editor ? readingMinutes(editor.getJSON()) : item.reading_minutes,
    images = editor ? countImages(editor.getJSON()) : 0,
    published = item.status === 'published',
    stateLabel = {
      saved: t('Сохранено', 'Saved'),
      dirty: t('Есть изменения…', 'Editing…'),
      saving: t('Сохраняем…', 'Saving…'),
      error: t('Не сохранено', 'Not saved'),
      conflict: t('Конфликт версий', 'Version conflict'),
    }[state]

  const tool = (key, label, action, active, icon, text) => (
    <button
      key={key}
      type="button"
      className={`lab-tool ${active ? 'active' : ''}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : Boolean(active)}
      title={label}
      disabled={!editor}
    >
      {icon ? <Icon name={icon} size={17} /> : <span className="lab-tool-text">{text}</span>}
    </button>
  )

  return (
    <div className="lab lab-editor">
      <div className="lab-editor-bar">
        <Link className="lab-back" href={`/app/lab/${id}`} onClick={done}>
          <Icon name="back" size={16} />
          {t('Готово', 'Done')}
        </Link>
        <span className={`lab-save-state is-${state}`} aria-live="polite">
          <span className="lab-save-dot" aria-hidden="true" />
          {stateLabel}
          {state === 'error' && (
            <button type="button" onClick={() => save().catch(() => {})}>
              {t('Повторить', 'Retry')}
            </button>
          )}
        </span>
        <div className="lab-editor-actions">
          {published ? (
            <>
              <a
                className="button button-secondary"
                href={`/lab/${item.slug}`}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="external" size={16} />
                <span className="lab-hide-sm">{t('Открыть', 'Open')}</span>
              </a>
              <Button variant="secondary" onClick={unpublish}>
                {t('Снять', 'Unpublish')}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => setPublishOpen(true)}>
              <Icon name="globe" size={16} />
              {t('Опубликовать', 'Publish')}
            </Button>
          )}
        </div>
      </div>

      {conflict && (
        <div className="lab-conflict" role="alert">
          <p>
            {t(
              'Этот эксперимент изменили в другой вкладке или на другом устройстве.',
              'This experiment was changed in another tab or device.',
            )}
          </p>
          <div>
            <Button variant="secondary" onClick={takeTheirs}>
              {t('Взять их версию', 'Use theirs')}
            </Button>
            <Button variant="primary" onClick={keepMine}>
              {t('Сохранить мою', 'Keep mine')}
            </Button>
          </div>
        </div>
      )}

      <div className="lab-paper">
        <div
          className="lab-outcome-picker"
          role="radiogroup"
          aria-label={t('Итог эксперимента', 'Result')}
        >
          {[null, ...Object.keys(OUTCOMES)].map((key) => (
            <button
              key={key || 'none'}
              type="button"
              role="radio"
              aria-checked={outcome === key}
              className={outcome === key ? 'selected' : ''}
              onClick={() => {
                setOutcome(key)
                queue({ outcome: key })
              }}
            >
              {key && <span className={`lab-outcome-dot lab-outcome--${key}`} aria-hidden="true" />}
              {key ? t(...OUTCOMES[key]) : t('Без итога', 'No result yet')}
            </button>
          ))}
        </div>
        <textarea
          ref={titleRef}
          className="lab-title-input"
          rows={1}
          maxLength={160}
          value={title}
          placeholder={t('Название эксперимента', 'Experiment title')}
          aria-label={t('Название эксперимента', 'Experiment title')}
          onChange={(event) => {
            const value = event.target.value.replace(/\n/g, ' ')
            setTitle(value)
            queue({ title: value })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              summaryRef.current?.focus()
            }
          }}
        />
        <textarea
          ref={summaryRef}
          className="lab-lead-input"
          rows={1}
          maxLength={400}
          value={summary}
          placeholder={t('Коротко: что проверяли и зачем', 'In short: what you tested and why')}
          aria-label={t('Лид', 'Lead')}
          onChange={(event) => {
            setSummary(event.target.value)
            queue({ summary: event.target.value })
          }}
        />
        <div className="lab-tag-input">
          {tags.map((tag) => (
            <span key={tag} className="lab-chip selected">
              #{tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={t(`Убрать тег ${tag}`, `Remove tag ${tag}`)}
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
          {tags.length < 5 && (
            <input
              value={tagDraft}
              onChange={(event) => {
                setTagDraft(event.target.value)
                setTagError('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ',') {
                  event.preventDefault()
                  addTag()
                } else if (event.key === 'Backspace' && !tagDraft && tags.length)
                  removeTag(tags.at(-1))
              }}
              onBlur={addTag}
              placeholder={
                tags.length
                  ? t('Ещё тег', 'Another tag')
                  : t('Теги: roblox, blender, ai…', 'Tags: roblox, blender, ai…')
              }
              aria-label={t('Новый тег', 'New tag')}
            />
          )}
        </div>
        {tagError && <p className="form-error lab-tag-error">{tagError}</p>}

        <div
          className="lab-format-bar"
          role="toolbar"
          aria-label={t('Форматирование', 'Formatting')}
        >
          {editor && (
            <>
              {tool(
                'h2',
                t('Заголовок', 'Heading'),
                () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
                editor.isActive('heading', { level: 2 }),
                null,
                'H2',
              )}
              {tool(
                'h3',
                t('Подзаголовок', 'Subheading'),
                () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
                editor.isActive('heading', { level: 3 }),
                null,
                'H3',
              )}
              <span className="lab-tool-sep" />
              {tool(
                'bold',
                t('Жирный', 'Bold'),
                () => editor.chain().focus().toggleBold().run(),
                editor.isActive('bold'),
                'bold',
              )}
              {tool(
                'italic',
                t('Курсив', 'Italic'),
                () => editor.chain().focus().toggleItalic().run(),
                editor.isActive('italic'),
                'italic',
              )}
              {tool(
                'code',
                t('Код в строке', 'Inline code'),
                () => editor.chain().focus().toggleCode().run(),
                editor.isActive('code'),
                'code',
              )}
              {tool('link', t('Ссылка', 'Link'), openLink, editor.isActive('link'), 'link')}
              <span className="lab-tool-sep" />
              {tool(
                'list',
                t('Список', 'List'),
                () => editor.chain().focus().toggleBulletList().run(),
                editor.isActive('bulletList'),
                'list',
              )}
              {tool(
                'olist',
                t('Нумерованный список', 'Numbered list'),
                () => editor.chain().focus().toggleOrderedList().run(),
                editor.isActive('orderedList'),
                'olist',
              )}
              {tool(
                'quote',
                t('Цитата', 'Quote'),
                () => editor.chain().focus().toggleBlockquote().run(),
                editor.isActive('blockquote'),
                'quote',
              )}
              {tool(
                'codeblock',
                t('Блок кода', 'Code block'),
                () => editor.chain().focus().toggleCodeBlock().run(),
                editor.isActive('codeBlock'),
                null,
                '{ }',
              )}
              {tool(
                'hr',
                t('Разделитель', 'Divider'),
                () => editor.chain().focus().setHorizontalRule().run(),
                undefined,
                'minus',
              )}
              {tool(
                'image',
                t('Картинка', 'Image'),
                () => fileRef.current?.click(),
                undefined,
                'image',
              )}
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            multiple
            hidden
            onChange={(event) => {
              insertFiles([...event.target.files])
              event.target.value = ''
            }}
          />
        </div>
        {link !== null && (
          <form className="lab-link-row" onSubmit={applyLink}>
            <input
              autoFocus
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://"
              aria-label={t('Адрес ссылки', 'Link address')}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setLink(null)
              }}
            />
            <Button variant="primary" type="submit">
              {t('Готово', 'Apply')}
            </Button>
            <Button variant="ghost" type="button" onClick={() => setLink(null)}>
              {t('Отмена', 'Cancel')}
            </Button>
          </form>
        )}
        <EditorContent editor={editor} className="lab-editor-content" />
        <p className="lab-editor-foot">
          {readingLabel(words, t)} · {t('картинок', 'images')} {images}/{MAX_IMAGES}
        </p>
      </div>

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onConfirm={publish}
        busy={publishing}
        t={t}
        userName={user?.name}
      />
    </div>
  )
}
