// The command line of the terminal style. Each command gets a context and returns lines:
// strings, or { text, tone: 'muted'|'accent'|'error'|'ok', href } for links and colour.
import { api } from '@/lib/client'
import { SITES } from '../sites'
import { cwdFor, findSite } from './line'
import { DEFAULT_STYLE, STYLES, STYLE_KEYS } from '../styles'
import { ACCENTS, ACCENT_KEYS } from '../accents'
import { parseQuickAdd } from '@/lib/quick-add'
import { todayInZone } from '@/lib/dates'

export { cwdFor, findSite, parse } from './line'

const pad = (value, size) => String(value).padEnd(size)
const num = (n) => String(n).padStart(2)

function openTasks(tasks) {
  const rank = (task) => task.due_date || '9999'
  return tasks
    .filter((task) => !task.completed)
    .sort((a, b) => rank(a).localeCompare(rank(b)) || (b.priority || 0) - (a.priority || 0))
}

function pick(list, arg, t) {
  const n = Number(arg)
  if (!Number.isInteger(n) || n < 1 || n > list.length)
    throw new Error(t(`нет пункта с номером ${arg ?? ''}`, `no item number ${arg ?? ''}`))
  return list[n - 1]
}

async function saveSettings(ctx, settings) {
  ctx.setProfile(await api('/api/profile', { method: 'PATCH', body: { settings } }))
}

export const COMMANDS = {
  help: {
    about: ['список команд', 'list commands'],
    run(ctx, [name]) {
      const { t } = ctx
      if (name && COMMANDS[name])
        return [
          { text: `${name} ${COMMANDS[name].usage || ''}`, tone: 'accent' },
          t(...COMMANDS[name].about),
        ]
      return [
        { text: t('Команды Chronicle:', 'Chronicle commands:'), tone: 'accent' },
        ...Object.entries(COMMANDS)
          .filter(([, command]) => !command.hidden)
          .map(
            ([key, command]) =>
              `  ${pad(`${key} ${command.usage || ''}`, 30)}${t(...command.about)}`,
          ),
        '',
        {
          text: t(
            'Tab дополняет, ↑ ↓ листают историю, Esc сворачивает, / или Ctrl+` открывает строку',
            'Tab completes, ↑ ↓ walk history, Esc folds, / or Ctrl+` focuses the line',
          ),
          tone: 'muted',
        },
      ]
    },
  },
  ls: {
    about: ['все разделы', 'every space'],
    run({ t }) {
      return SITES.map((site) => ({
        text: `  ${pad(site.key + '/', 13)}${t(...site.name)} - ${t(...site.tagline)}`,
        href: site.href,
      }))
    },
  },
  cd: {
    usage: '<раздел>',
    about: ['перейти в раздел', 'go to a space'],
    run(ctx, [name]) {
      const site = findSite(name)
      if (!site)
        throw new Error(ctx.t(`нет раздела «${name}», см. ls`, `no space "${name}", see ls`))
      ctx.go(site.href)
      return [{ text: `→ ${cwdFor(site.href)}`, tone: 'muted' }]
    },
  },
  open: {
    usage: '<раздел>',
    about: ['то же, что cd', 'same as cd'],
    hidden: true,
    run: (c, a) => COMMANDS.cd.run(c, a),
  },
  pwd: {
    about: ['где я', 'where am I'],
    run: (ctx) => [cwdFor(ctx.pathname)],
  },
  today: {
    about: ['сводка на сегодня', 'today at a glance'],
    async run({ t }) {
      const hub = await api('/api/hub')
      const lines = [{ text: `${t('Сегодня', 'Today')} ${hub.today ?? ''}`, tone: 'accent' }]
      if (hub.tasks)
        lines.push(
          `  ${pad(t('задачи', 'tasks'), 12)}${hub.tasks.open} ${t('открыто', 'open')}, ${hub.tasks.today_open} ${t('на сегодня', 'for today')}, ${t('из них просрочено', 'late')} ${hub.tasks.overdue}`,
        )
      if (hub.habits)
        lines.push(
          `  ${pad(t('привычки', 'habits'), 12)}${hub.habits.done_today}/${hub.habits.scheduled_today}`,
        )
      if (hub.schedule) {
        lines.push(
          `  ${pad(t('расписание', 'schedule'), 12)}${hub.schedule.today_done}/${hub.schedule.today_total}`,
        )
        if (hub.schedule.next)
          lines.push(
            `  ${pad(t('дальше', 'next'), 12)}${hub.schedule.next.start_time} ${hub.schedule.next.title}`,
          )
      }
      if (hub.challenges)
        lines.push(`  ${pad(t('челленджи', 'challenges'), 12)}${hub.challenges.active}`)
      return lines
    },
  },
  tasks: {
    usage: '[add <текст> | done <n> | undo <n> | rm <n>]',
    about: ['задачи: список, добавить, закрыть', 'tasks: list, add, finish'],
    async run(ctx, [sub, ...rest]) {
      const { t, tasks: store } = ctx
      if (!store) throw new Error(t('задачи ещё грузятся', 'tasks are still loading'))
      const list = openTasks(store.tasks)
      if (sub === 'add') {
        const title = rest.join(' ').trim()
        if (!title)
          throw new Error(
            t('напиши текст задачи: tasks add купить хлеб', 'give it a title: tasks add buy bread'),
          )
        // the same shorthand as everywhere: "tasks add лаба завтра 18:00 #Универ"
        const { found, ...task } = parseQuickAdd(title, {
          today: todayInZone(ctx.settings?.timezone),
          folders: store.folders,
        })
        await store.saveTask(task)
        const when = [task.due_date, task.due_time].filter(Boolean).join(' ')
        return [{ text: `+ ${task.title}${found.length && when ? ` (${when})` : ''}`, tone: 'ok' }]
      }
      if (sub === 'done' || sub === 'undo') {
        const done = sub === 'done'
        const source = done ? list : store.tasks.filter((task) => task.completed)
        const task = pick(source, rest[0], t)
        await store.saveTask({ id: task.id, completed: done })
        return [{ text: `${done ? '[x]' : '[ ]'} ${task.title}`, tone: 'ok' }]
      }
      if (sub === 'rm') {
        const task = pick(list, rest[0], t)
        await store.deleteTask(task.id)
        return [{ text: `- ${task.title}`, tone: 'muted' }]
      }
      if (sub && sub !== 'ls') throw new Error(t(`не знаю tasks ${sub}`, `unknown: tasks ${sub}`))
      if (!list.length) return [{ text: t('открытых задач нет', 'no open tasks'), tone: 'muted' }]
      return [
        ...list.map((task, i) => ({
          text: `${num(i + 1)}  [ ] ${pad(task.title, 46)} ${task.due_date ? String(task.due_date).slice(0, 10) : ''}`,
        })),
        {
          text: t('tasks done <n> - закрыть задачу', 'tasks done <n> to finish one'),
          tone: 'muted',
        },
      ]
    },
  },
  habits: {
    usage: '[check <n> | uncheck <n>]',
    about: ['привычки на сегодня', "today's habits"],
    async run({ t }, [sub, arg]) {
      const habits = (await api('/api/habits')).filter((habit) => !habit.archived)
      if (sub === 'check' || sub === 'uncheck') {
        const habit = pick(habits, arg, t)
        await api(`/api/habits/${habit.id}/log`, {
          method: 'PUT',
          body: { date: habit.today, completed: sub === 'check' },
        })
        return [{ text: `${sub === 'check' ? '[x]' : '[ ]'} ${habit.name}`, tone: 'ok' }]
      }
      if (!habits.length) return [{ text: t('привычек пока нет', 'no habits yet'), tone: 'muted' }]
      return [
        ...habits.map((habit, i) => ({
          text: `${num(i + 1)}  ${habit.done_today ? '[x]' : habit.scheduled_today ? '[ ]' : ' - '} ${pad(habit.name, 34)} ${t('серия', 'streak')} ${habit.streak ?? 0}`,
          tone: habit.done_today ? 'ok' : undefined,
        })),
        { text: t('habits check <n> - отметить', 'habits check <n> to check in'), tone: 'muted' },
      ]
    },
  },
  notes: {
    usage: '[new <заголовок> | open <n>]',
    about: ['заметки', 'notes'],
    async run(ctx, [sub, ...rest]) {
      const { t } = ctx
      if (sub === 'new') {
        const note = await api('/api/notes', {
          method: 'POST',
          body: { title: rest.join(' ').trim(), content: '' },
        })
        ctx.go(`/app/notes?note=${note.id}`)
        return [{ text: `+ ${note.title || t('без названия', 'untitled')}`, tone: 'ok' }]
      }
      const notes = await api('/api/notes')
      if (sub === 'open') {
        const note = pick(notes, rest[0], t)
        ctx.go(`/app/notes?note=${note.id}`)
        return [{ text: `→ ${note.title || t('без названия', 'untitled')}`, tone: 'muted' }]
      }
      if (!notes.length) return [{ text: t('заметок нет', 'no notes'), tone: 'muted' }]
      return notes.slice(0, 30).map((note, i) => ({
        text: `${num(i + 1)}  ${note.pinned ? '*' : ' '} ${note.title || t('без названия', 'untitled')}`,
        href: `/app/notes?note=${note.id}`,
      }))
    },
  },
  quests: {
    about: ['задания дня', 'daily quests'],
    async run({ t }) {
      const board = await api('/api/quests')
      const quests = board?.daily || []
      if (!quests.length)
        return [{ text: t('сегодня заданий нет', 'no quests today'), tone: 'muted' }]
      return quests.map((quest, i) => ({
        text: `${num(i + 1)}  ${quest.completed ? '[x]' : '[ ]'} ${quest.title}`,
        tone: quest.completed ? 'ok' : undefined,
      }))
    },
  },
  style: {
    usage: '[vivid | soft | plain | terminal]',
    about: ['сменить стиль интерфейса', 'switch the interface style'],
    async run(ctx, [name]) {
      const { t } = ctx
      if (!name)
        return STYLES.map((style) => ({
          text: `  ${style.key === ctx.style ? '*' : ' '} ${pad(style.key, 10)}${t(...style.about)}`,
          tone: style.key === ctx.style ? 'accent' : undefined,
        }))
      if (!STYLE_KEYS.includes(name)) throw new Error(t(`нет стиля ${name}`, `no style ${name}`))
      await saveSettings(ctx, { style: name })
      return [{ text: `style → ${name}`, tone: 'ok' }]
    },
  },
  theme: {
    usage: '[light | dark | system]',
    about: ['светлая или тёмная тема', 'light or dark theme'],
    async run(ctx, [name]) {
      if (!['light', 'dark', 'system'].includes(name)) return [`theme: ${ctx.settings.theme}`]
      await saveSettings(ctx, { theme: name })
      return [{ text: `theme → ${name}`, tone: 'ok' }]
    },
  },
  accent: {
    usage: '[цвет]',
    about: ['цвет акцента', 'accent colour'],
    async run(ctx, [name]) {
      if (!ACCENT_KEYS.includes(name))
        return ACCENTS.map(
          ([key, ru, en]) =>
            `  ${key === ctx.settings.accent ? '*' : ' '} ${pad(key, 10)}${ctx.t(ru, en)}`,
        )
      await saveSettings(ctx, { accent: name })
      return [{ text: `accent → ${name}`, tone: 'ok' }]
    },
  },
  lang: {
    usage: '[ru | en]',
    about: ['язык', 'language'],
    async run(ctx, [name]) {
      if (!['ru', 'en'].includes(name)) return [`lang: ${ctx.settings.language}`]
      await saveSettings(ctx, { language: name })
      return [{ text: `lang → ${name}`, tone: 'ok' }]
    },
  },
  whoami: {
    about: ['кто я', 'who am I'],
    run: ({ user }) => [`${user?.name || 'user'}${user?.email ? ` <${user.email}>` : ''}`],
  },
  date: {
    about: ['дата и время', 'date and time'],
    run: ({ settings, language }) => [
      new Date().toLocaleString(language === 'en' ? 'en-GB' : 'ru-RU', {
        timeZone: settings.timezone,
        dateStyle: 'full',
        timeStyle: 'short',
      }),
    ],
  },
  echo: {
    usage: '<текст>',
    about: ['повторить текст', 'print text'],
    run: (_c, args) => [args.join(' ')],
  },
  history: {
    about: ['прошлые команды', 'past commands'],
    run: ({ history }) => history.map((line, i) => `${String(i + 1).padStart(4)}  ${line}`),
  },
  clear: {
    about: ['очистить экран (Ctrl+L)', 'clear the screen (Ctrl+L)'],
    run: (ctx) => (ctx.clear(), []),
  },
  neofetch: {
    about: ['о системе', 'about this system'],
    async run({ t, user, style, settings }) {
      const hub = await api('/api/hub').catch(() => ({}))
      const logo = [
        '   ______  ',
        '  / ____/  ',
        ' / /       ',
        '/ /___     ',
        '\\____/     ',
        '           ',
      ]
      const info = [
        `${(user?.name || 'user').toLowerCase()}@chronicle`,
        '-----------------',
        `OS:      Chronicle 3`,
        `Style:   ${style} · ${settings.theme} · ${settings.accent}`,
        `${pad(t('Задачи:', 'Tasks:'), 9)}${hub.tasks ? `${hub.tasks.open} ${t('открыто', 'open')}` : '-'}`,
        `${pad(t('Привычки:', 'Habits:'), 9)}${hub.habits ? `${hub.habits.done_today}/${hub.habits.scheduled_today}` : '-'}`,
      ]
      return logo.map((line, i) => ({
        text: line + (info[i] || ''),
        tone: i === 0 ? 'accent' : undefined,
      }))
    },
  },
  exit: {
    about: ['выйти из терминала в обычный вид', 'leave the terminal for the default look'],
    async run(ctx) {
      await saveSettings(ctx, { style: DEFAULT_STYLE })
      return [{ text: 'logout', tone: 'muted' }]
    },
  },
  logout: {
    about: ['выйти из аккаунта', 'sign out'],
    async run(ctx) {
      await ctx.signOut()
      return []
    },
  },
  sudo: {
    hidden: true,
    about: ['', ''],
    run: ({ t }) => [
      {
        text: t('у тебя и так все права :)', 'you already have every permission :)'),
        tone: 'muted',
      },
    ],
  },
}

export const COMMAND_NAMES = Object.keys(COMMANDS)

/** what Tab completes to: a command, a space for cd, or a sub-command */
export function complete(input) {
  const parts = input.split(/\s+/)
  if (parts.length === 1)
    return COMMAND_NAMES.filter((name) => name.startsWith(parts[0]) && !COMMANDS[name].hidden)
  const [name, ...rest] = parts
  const last = rest[rest.length - 1] || ''
  const words =
    name === 'cd' || name === 'open'
      ? SITES.map((site) => site.key)
      : name === 'style'
        ? STYLE_KEYS
        : name === 'theme'
          ? ['light', 'dark', 'system']
          : name === 'accent'
            ? ACCENT_KEYS
            : name === 'tasks'
              ? ['add', 'done', 'undo', 'rm']
              : name === 'habits'
                ? ['check', 'uncheck']
                : name === 'notes'
                  ? ['new', 'open']
                  : name === 'help'
                    ? COMMAND_NAMES
                    : []
  return rest.length === 1
    ? words.filter((word) => word.startsWith(last)).map((word) => `${name} ${word}`)
    : []
}
