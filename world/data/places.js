// Every place of the world. `path` is the address, the same as in the old version.
export const PLACES = [
  { key: 'home', path: '/app', name: ['Главная', 'Home'], place: ['Кабинет в башне', 'Tower study'], motto: ['Сегодня одним взглядом', 'Today at a glance'] },
  { key: 'tasks', path: '/app/tasks', name: ['Задачи', 'Tasks'], place: ['Зал гильдии', 'Guild hall'], motto: ['Что сделать', 'What to do'] },
  { key: 'habits', path: '/app/habits', name: ['Привычки', 'Habits'], place: ['Оранжерея', 'Greenhouse'], motto: ['Что повторять', 'What to repeat'] },
  { key: 'challenges', path: '/app/challenges', name: ['Челленджи', 'Challenges'], place: ['Лабиринт', 'Labyrinth'], motto: ['Что выдержать', 'What to endure'] },
  { key: 'schedule', path: '/app/schedule', name: ['Расписание', 'Schedule'], place: ['Часовая площадь', 'Clock square'], motto: ['Когда и где', 'When and where'] },
  { key: 'calendar', path: '/app/calendar', name: ['Календарь', 'Calendar'], place: ['Обсерватория', 'Observatory'], motto: ['Когда сроки', 'When it is due'] },
  { key: 'board', path: '/app/board', name: ['Доска', 'Board'], place: ['Карта мира', 'World map'], motto: ['Как всё связано', 'How it all connects'] },
  { key: 'learning', path: '/app/learning', name: ['Обучение', 'Learning'], place: ['Бесконечная библиотека', 'Endless library'], motto: ['Что изучаю', 'What I study'] },
  { key: 'notes', path: '/app/notes', name: ['Заметки', 'Notes'], place: ['Архив', 'Archive'], motto: ['Что записать', 'What to write down'] },
  { key: 'diary', path: '/app/diary', name: ['Дневник', 'Diary'], place: ['Комната с камином', 'Hearth room'], motto: ['Что на душе', 'What is on my mind'] },
  { key: 'lab', path: '/app/lab', name: ['Эксперименты', 'Experiments'], place: ['Алхимическая лаборатория', 'Alchemy lab'], motto: ['Что проверил', 'What I tested'] },
  { key: 'brain', path: '/app/brain', name: ['Мозг', 'Brain'], place: ['Пещера памяти', 'Memory cave'], motto: ['Что помнят ИИ', 'What the AIs remember'] },
  { key: 'office', path: '/app/office', name: ['Офис', 'Office'], place: ['Мастерская големов', 'Golem workshop'], motto: ['Кто сейчас работает', 'Who is at work'] },
  { key: 'progress', path: '/app/progress', name: ['Прогресс', 'Progress'], place: ['Зал славы', 'Hall of fame'], motto: ['Как я расту', 'How I grow'] },
  { key: 'profile', path: '/app/profile', name: ['Кабинет', 'Profile'], place: ['Чердак мага', 'Wizard’s attic'], motto: ['Мои настройки', 'My settings'] },
  { key: 'focus', path: '/app/focus', name: ['Фокус', 'Focus'], place: ['Тихая келья', 'Quiet cell'], motto: ['Одно дело за раз', 'One thing at a time'], extra: true },
  { key: 'portals', path: '/app/portals', name: ['Все места', 'All places'], place: ['Холм порталов', 'Hill of portals'], motto: ['Куда пойти', 'Where to go'], extra: true },
]

export const placeByKey = Object.fromEntries(PLACES.map((p) => [p.key, p]))

/** '/app/tasks/anything' → 'tasks'. Unknown addresses lead to null. */
export function placeFor(path) {
  const clean = path.replace(/\/+$/, '') || '/app'
  if (clean === '/app') return placeByKey.home
  return PLACES.find((p) => p.path !== '/app' && (clean === p.path || clean.startsWith(`${p.path}/`))) ?? null
}
