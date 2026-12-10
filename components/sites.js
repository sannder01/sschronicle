// Every section of Chronicle is its own small site with its own purpose.
// Colours live in components/shell/shell.css ([data-site] and .app-icon--<key>).
export const SITES = [
  {
    key: 'home',
    href: '/app',
    icon: 'home',
    name: ['Главная', 'Home'],
    tagline: ['Сегодня одним взглядом', 'Today at a glance'],
    about: [
      'Виджеты всех разделов: что сделать, что дальше по расписанию и где вы остановились.',
      'Widgets for every space: what to do, what is next and where you left off.',
    ],
  },
  {
    key: 'tasks',
    href: '/app/tasks',
    icon: 'tasks',
    name: ['Задачи', 'Tasks'],
    tagline: ['Что сделать', 'What to do'],
    about: [
      'Дела с приоритетами, сроками и вложенными папками. Сегодня, предстоящие, поиск.',
      'To-dos with priorities, due dates and nested folders. Today, upcoming, search.',
    ],
  },
  {
    key: 'habits',
    href: '/app/habits',
    icon: 'habits',
    name: ['Привычки', 'Habits'],
    tagline: ['Что повторять', 'What to repeat'],
    about: [
      'Маленькие действия по дням недели, серии и честная история отметок.',
      'Small actions on chosen weekdays, streaks and an honest history.',
    ],
  },
  {
    key: 'challenges',
    href: '/app/challenges',
    icon: 'challenges',
    name: ['Челленджи', 'Challenges'],
    tagline: ['Что выдержать', 'What to endure'],
    about: [
      'Испытания на N дней: шаблоны, попытки и счёт успешных дней.',
      'N-day challenges: templates, attempts and a count of good days.',
    ],
  },
  {
    key: 'schedule',
    href: '/app/schedule',
    icon: 'schedule',
    name: ['Расписание', 'Schedule'],
    tagline: ['Когда и где', 'When and where'],
    about: [
      'Распорядок недели, который повторяется сам, с отметками «сделано» на сегодня.',
      'A weekly routine that repeats itself, with today’s done marks.',
    ],
  },
  {
    key: 'board',
    href: '/app/board',
    icon: 'board',
    name: ['Доска', 'Board'],
    tagline: ['Как всё связано', 'How it all connects'],
    about: [
      'Живой граф папок и задач: связи, поиск и подсветка соседей.',
      'A living graph of folders and tasks: links, search and neighbours.',
    ],
  },
  {
    key: 'learning',
    href: '/app/learning',
    icon: 'learning',
    name: ['Обучение', 'Learning'],
    tagline: ['Что изучаю', 'What I am learning'],
    about: [
      'Карты тем с зависимостями, статусами и AI-помощником.',
      'Topic maps with dependencies, statuses and an AI assistant.',
    ],
  },
  {
    key: 'calendar',
    href: '/app/calendar',
    icon: 'calendar',
    name: ['Календарь', 'Calendar'],
    tagline: ['Когда сроки', 'When things are due'],
    about: [
      'Весь месяц сразу: задачи по датам и быстрые правки.',
      'The whole month: tasks by date and quick edits.',
    ],
  },
  {
    key: 'notes',
    href: '/app/notes',
    icon: 'notes',
    name: ['Заметки', 'Notes'],
    tagline: ['Что записать', 'What to write down'],
    about: [
      'Папки, закрепление, чек-листы и редактор с форматированием.',
      'Folders, pins, checklists and a formatting editor.',
    ],
  },
  {
    key: 'diary',
    href: '/app/diary',
    icon: 'diary',
    name: ['Дневник', 'Diary'],
    tagline: ['Что на душе', 'What is on your mind'],
    about: [
      'Страница на каждый день: настроение, карточки, рисунки и фото.',
      'A page for every day: mood, cards, drawings and photos.',
    ],
  },
  {
    key: 'lab',
    href: '/app/lab',
    icon: 'lab',
    name: ['Эксперименты', 'Experiments'],
    tagline: ['Что проверил', 'What I tested'],
    about: [
      'Статьи об экспериментах: гипотеза, ход, код и результат. Публикуйте, когда готово.',
      'Write-ups of experiments: hypothesis, steps, code and result. Publish when ready.',
    ],
  },
  {
    key: 'progress',
    href: '/app/progress',
    icon: 'progress',
    name: ['Прогресс', 'Progress'],
    tagline: ['Как я расту', 'How I grow'],
    about: [
      'Опыт и ранги за задачи, привычки, челленджи и освоенные темы.',
      'XP and ranks for tasks, habits, challenges and mastered topics.',
    ],
  },
  {
    key: 'profile',
    href: '/app/profile',
    icon: 'profile',
    name: ['Кабинет', 'Profile'],
    tagline: ['Мои настройки', 'My settings'],
    about: [
      'Имя, тема, цвет, язык, Telegram, экспорт и безопасность.',
      'Name, theme, colour, language, Telegram, export and security.',
    ],
  },
]

export const SITE_BY_KEY = Object.fromEntries(SITES.map((site) => [site.key, site]))

/** The site a path belongs to: /app -> home, /app/tasks/... -> tasks. */
export function siteForPath(pathname = '') {
  const key = pathname.split('/')[2]
  return SITE_BY_KEY[key] || SITE_BY_KEY.home
}

/** Full-height work surfaces: the desktop dock hides until the pointer reaches the bottom edge. */
export function isWorkspacePath(pathname = '') {
  return (
    /^\/app\/(notes|board)(\/|$)/.test(pathname) ||
    /^\/app\/learning\/[^/]+/.test(pathname) ||
    /^\/app\/lab\/[^/]+\/edit/.test(pathname)
  )
}

/** Phones show these in the bottom bar; everything else is one tap away in "All". */
export const MOBILE_KEYS = ['home', 'tasks', 'notes', 'lab']
