// Every section of Chronicle is its own small site with its own purpose.
// Colours live in components/shell/shell.css ([data-site] and .app-icon--<key>).
export const SITES = [
  {
    key: 'home',
    href: '/app',
    icon: 'home',
    name: ['Главная', 'Home'],
    tagline: ['Сегодня одним взглядом', 'Today at a glance'],
    about: ['Сводка по всем разделам на сегодня', 'A summary of every space for today'],
  },
  {
    key: 'tasks',
    href: '/app/tasks',
    icon: 'tasks',
    name: ['Задачи', 'Tasks'],
    tagline: ['Что сделать', 'What to do'],
    about: [
      'Дела с приоритетами, сроками и вложенными папками',
      'To-dos with priorities, due dates and nested folders',
    ],
  },
  {
    key: 'habits',
    href: '/app/habits',
    icon: 'habits',
    name: ['Привычки', 'Habits'],
    tagline: ['Что повторять', 'What to repeat'],
    about: [
      'Действия по дням недели, серии и история отметок',
      'Actions on chosen weekdays, streaks and a history of check-ins',
    ],
  },
  {
    key: 'challenges',
    href: '/app/challenges',
    icon: 'challenges',
    name: ['Челленджи', 'Challenges'],
    tagline: ['Что выдержать', 'What to endure'],
    about: [
      'Испытания на N дней с шаблонами, попытками и счётом успешных дней',
      'N-day challenges with templates, attempts and a count of good days',
    ],
  },
  {
    key: 'schedule',
    href: '/app/schedule',
    icon: 'schedule',
    name: ['Расписание', 'Schedule'],
    tagline: ['Когда и где', 'When and where'],
    about: [
      'Распорядок недели, который повторяется сам, и отметки на сегодня',
      'A weekly routine that repeats itself, with check marks for today',
    ],
  },
  {
    key: 'board',
    href: '/app/board',
    icon: 'board',
    name: ['Доска', 'Board'],
    tagline: ['Как всё связано', 'How it all connects'],
    about: [
      'Граф папок и задач со связями и поиском',
      'A graph of folders and tasks with links and search',
    ],
  },
  {
    key: 'learning',
    href: '/app/learning',
    icon: 'learning',
    name: ['Обучение', 'Learning'],
    tagline: ['Что изучаю', 'What I am learning'],
    about: [
      'Карты тем с зависимостями, статусами и AI-помощником',
      'Topic maps with dependencies, statuses and an AI assistant',
    ],
  },
  {
    key: 'calendar',
    href: '/app/calendar',
    icon: 'calendar',
    name: ['Календарь', 'Calendar'],
    tagline: ['Когда сроки', 'When things are due'],
    about: [
      'Задачи по датам на весь месяц и быстрые правки',
      'Tasks by date for the whole month, with quick edits',
    ],
  },
  {
    key: 'notes',
    href: '/app/notes',
    icon: 'notes',
    name: ['Заметки', 'Notes'],
    tagline: ['Что записать', 'What to write down'],
    about: [
      'Папки, закрепление, чек-листы и редактор с форматированием',
      'Folders, pins, checklists and a formatting editor',
    ],
  },
  {
    key: 'diary',
    href: '/app/diary',
    icon: 'diary',
    name: ['Дневник', 'Diary'],
    tagline: ['Что на душе', 'What is on your mind'],
    about: [
      'Страница на каждый день с настроением, карточками, рисунками и фото',
      'A page for every day with mood, cards, drawings and photos',
    ],
  },
  {
    key: 'lab',
    href: '/app/lab',
    icon: 'lab',
    name: ['Эксперименты', 'Experiments'],
    tagline: ['Что проверил', 'What I tested'],
    about: [
      'Отчёты об экспериментах с кодом и картинками, публикация по желанию',
      'Write-ups of experiments with code and images, published only if you want',
    ],
  },
  {
    key: 'brain',
    href: '/app/brain',
    icon: 'brain',
    name: ['Мозг', 'Brain'],
    tagline: ['Что помнят ИИ', 'What the AIs remember'],
    about: [
      'Общие файлы ИИ-агентов на всех устройствах и схема, кто за что отвечает',
      'Files shared by AI agents on every device and a map of who does what',
    ],
  },
  {
    key: 'office',
    href: '/app/office',
    icon: 'office',
    name: ['Офис', 'Office'],
    tagline: ['Кто сейчас работает', 'Who is working now'],
    about: [
      'Пиксельный офис: какие ИИ-агенты работают, ждут ответа или отдыхают',
      'A pixel office: which AI agents work, wait for an answer or rest',
    ],
  },
  {
    key: 'progress',
    href: '/app/progress',
    icon: 'progress',
    name: ['Прогресс', 'Progress'],
    tagline: ['Как я расту', 'How I grow'],
    about: [
      'Опыт и ранги за задачи, привычки, челленджи и освоенные темы',
      'XP and ranks for tasks, habits, challenges and mastered topics',
    ],
  },
  {
    key: 'profile',
    href: '/app/profile',
    icon: 'profile',
    name: ['Кабинет', 'Profile'],
    tagline: ['Мои настройки', 'My settings'],
    about: [
      'Имя, тема, цвет, язык, Telegram, экспорт и безопасность',
      'Name, theme, colour, language, Telegram, export and security',
    ],
  },
]

/** Only for those who uploaded a 3D room of their own: `profile.room`. A full window without a header. */
export const ROOM_SITE = {
  key: 'room',
  href: '/room',
  icon: 'room',
  name: ['Комната', 'Room'],
  tagline: ['Моя комната в 3D', 'My room in 3D'],
  about: [
    'Походить по своей комнате и посмотреться в зеркало. Видна только вам',
    'Walk around your own room and look in the mirror. Only you can see it',
  ],
}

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
