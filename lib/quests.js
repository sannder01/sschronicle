import { addDays } from './dates.js'

export const STATS = ['intellect', 'outlook', 'spirit', 'body', 'discipline', 'creativity']
export const STAT_INFO = {
  intellect: { ru: 'Интеллект', en: 'Intellect', icon: '◆' },
  outlook: { ru: 'Кругозор', en: 'Outlook', icon: '◎' },
  spirit: { ru: 'Дух', en: 'Spirit', icon: '☾' },
  body: { ru: 'Тело', en: 'Body', icon: '▲' },
  discipline: { ru: 'Дисциплина', en: 'Discipline', icon: '■' },
  creativity: { ru: 'Творчество', en: 'Creativity', icon: '✦' },
}
export const DIFFICULTIES = ['easy', 'medium', 'hard']
export const XP_BY_DIFFICULTY = { easy: 15, medium: 30, hard: 50 }
/** Finishing all three daily quests of a day adds this to Discipline. */
export const DAILY_COMBO_XP = 25
export const DAILY_SLOTS = 3
export const REROLLS_PER_DAY = 1

const LISTS = {
  biology: [
    ['Митоз и мейоз', 'Mitosis and meiosis'],
    ['Строение клетки', 'The structure of a cell'],
    ['ДНК и РНК', 'DNA and RNA'],
    ['Фотосинтез', 'Photosynthesis'],
    ['Иммунная система', 'The immune system'],
    ['Естественный отбор', 'Natural selection'],
    ['Нервная система и нейроны', 'The nervous system and neurons'],
    ['Микробиом кишечника', 'The gut microbiome'],
    ['Законы Менделя', "Mendel's laws"],
    ['Как работает сердце', 'How the heart works'],
    ['Вирусы и бактерии: в чём разница', 'Viruses vs bacteria'],
    ['Гормоны и эндокринная система', 'Hormones and the endocrine system'],
    ['Как устроен сон', 'How sleep works'],
    ['Митохондрии', 'Mitochondria'],
  ],
  history: [
    ['Казахское ханство', 'The Kazakh Khanate'],
    ['Великий шёлковый путь', 'The Silk Road'],
    ['Монгольская империя', 'The Mongol Empire'],
    ['Падение Римской империи', 'The fall of the Roman Empire'],
    ['Промышленная революция', 'The Industrial Revolution'],
    ['Холодная война', 'The Cold War'],
    ['Французская революция', 'The French Revolution'],
    ['Эпоха Возрождения', 'The Renaissance'],
    ['Распад СССР', 'The collapse of the USSR'],
    ['Древний Египет', 'Ancient Egypt'],
    ['Космическая гонка', 'The Space Race'],
    ['Золотая Орда', 'The Golden Horde'],
    ['Эпоха великих географических открытий', 'The Age of Discovery'],
  ],
  science: [
    ['Чёрные дыры', 'Black holes'],
    ['Квантовая запутанность', 'Quantum entanglement'],
    ['Теория относительности', 'Relativity'],
    ['Энтропия', 'Entropy'],
    ['Как работает GPS', 'How GPS works'],
    ['Термоядерный синтез', 'Nuclear fusion'],
    ['Почему небо голубое', 'Why the sky is blue'],
    ['Как работает аккумулятор', 'How a battery works'],
    ['Как летает самолёт', 'How a plane flies'],
    ['Тёмная материя', 'Dark matter'],
    ['Как работает видеокарта', 'How a GPU works'],
  ],
  economy: [
    ['Инфляция', 'Inflation'],
    ['Как работает фондовый рынок', 'How the stock market works'],
    ['Сложный процент', 'Compound interest'],
    ['Блокчейн', 'Blockchain'],
    ['Спрос и предложение', 'Supply and demand'],
    ['Что такое ВВП', 'What GDP is'],
    ['Как банки создают деньги', 'How banks create money'],
    ['Юнит-экономика стартапа', 'Startup unit economics'],
  ],
  philosophy: [
    ['Стоицизм', 'Stoicism'],
    ['Дихотомия контроля', 'The dichotomy of control'],
    ['Сократовский метод', 'The Socratic method'],
    ['Экзистенциализм', 'Existentialism'],
    ['Бритва Оккама', "Occam's razor"],
    ['Миф о Сизифе', 'The myth of Sisyphus'],
  ],
  psychology: [
    ['Когнитивные искажения', 'Cognitive biases'],
    ['Эффект Даннинга — Крюгера', 'The Dunning–Kruger effect'],
    ['Дофамин и мотивация', 'Dopamine and motivation'],
    ['Как формируются привычки', 'How habits form'],
    ['Синдром самозванца', 'Impostor syndrome'],
    ['Состояние потока', 'The flow state'],
  ],
  country: [
    ['Исландия', 'Iceland'],
    ['Япония', 'Japan'],
    ['Бутан', 'Bhutan'],
    ['Новая Зеландия', 'New Zealand'],
    ['Перу', 'Peru'],
    ['Монголия', 'Mongolia'],
    ['Норвегия', 'Norway'],
    ['Марокко', 'Morocco'],
    ['Чили', 'Chile'],
    ['Южная Корея', 'South Korea'],
    ['Узбекистан', 'Uzbekistan'],
    ['Эфиопия', 'Ethiopia'],
  ],
  cs: [
    ['Big O и сложность алгоритмов', 'Big O and complexity'],
    ['Как работает HTTPS', 'How HTTPS works'],
    ['Рекурсия', 'Recursion'],
    ['Хеш-таблицы', 'Hash tables'],
    ['Сортировка слиянием', 'Merge sort'],
    ['Как устроен процессор', 'How a CPU works'],
    ['Как Git хранит коммиты', 'How Git stores commits'],
    ['SQL JOIN', 'SQL JOINs'],
    ['Бинарный поиск', 'Binary search'],
    ['Как работает DNS', 'How DNS works'],
    ['Замыкания в JavaScript', 'Closures in JavaScript'],
    ['Event loop в JavaScript', 'The JavaScript event loop'],
  ],
  miniProject: [
    ['генератор паролей', 'a password generator'],
    ['игра «угадай число»', 'a guess-the-number game'],
    ['конвертер валют', 'a currency converter'],
    ['таймер помодоро', 'a pomodoro timer'],
    ['калькулятор стипендии', 'a GPA calculator'],
    ['список дел в консоли', 'a console to-do list'],
  ],
  language: [
    ['казахском', 'Kazakh'],
    ['японском', 'Japanese'],
    ['испанском', 'Spanish'],
    ['корейском', 'Korean'],
    ['немецком', 'German'],
  ],
  genre: [
    ['джаз', 'jazz'],
    ['классика', 'classical'],
    ['босса-нова', 'bossa nova'],
    ['синтвейв', 'synthwave'],
    ['фолк', 'folk'],
    ['лоу-фай хип-хоп', 'lo-fi hip hop'],
    ['домбра и кюй', 'dombra kuy'],
  ],
  drawSubject: [
    ['свою комнату', 'your room'],
    ['кружку на столе', 'the mug on your desk'],
    ['вид из окна', 'the view from your window'],
    ['вымышленного монстра', 'an imaginary monster'],
    ['свою руку', 'your own hand'],
    ['город будущего', 'a city of the future'],
  ],
  photoTheme: [
    ['тени', 'shadows'],
    ['геометрия', 'geometry'],
    ['красный цвет', 'the colour red'],
    ['отражения', 'reflections'],
    ['текстуры', 'textures'],
    ['одиночество', 'solitude'],
    ['вечерний город', 'the city at night'],
  ],
  storyPrompt: [
    [
      'последний человек в Астане проснулся и видит сообщение',
      'the last person in the city wakes up to a message',
    ],
    [
      'кот, который умеет говорить, но только по четвергам',
      'a cat that can talk, but only on Thursdays',
    ],
    ['ты нашёл свой дневник из будущего', 'you find your diary from the future'],
    ['в комп-клубе один ПК ведёт себя странно', 'one PC in a gaming club behaves strangely'],
  ],
  pixelSubject: [
    ['меч', 'a sword'],
    ['зелье', 'a potion'],
    ['гриб', 'a mushroom'],
    ['сундук', 'a chest'],
    ['свой аватар', 'your avatar'],
  ],
  pageTheme: [
    ['любимая игра', 'your favourite game'],
    ['кофейня мечты', 'a dream coffee shop'],
    ['личное резюме', 'a personal résumé'],
    ['фан-страница группы', 'a band fan page'],
  ],
}

/** Each template: key, stat, difficulty, ru/en title with {slots}, and a short reason. */
export const QUESTS = [
  // Intellect
  q(
    'chess',
    'intellect',
    'medium',
    'Сыграй {n} партии в шахматы и разбери одну свою ошибку',
    'Play {n} games of chess and review one of your mistakes',
    'Тренирует расчёт на несколько ходов вперёд',
    'Trains calculating several moves ahead',
    { n: [2, 3, 3, 5] },
  ),
  q(
    'leetcode',
    'intellect',
    'medium',
    'Реши {n} задачи на LeetCode или Codewars',
    'Solve {n} problems on LeetCode or Codewars',
    'Алгоритмическое мышление качается только практикой',
    'Algorithmic thinking only grows with practice',
    { n: [2, 3] },
  ),
  q(
    'cs-topic',
    'intellect',
    'medium',
    'Разберись в теме: {cs}',
    'Learn the topic: {cs}',
    'Попробуй потом объяснить её без подсказок',
    'Then try to explain it without notes',
    { cs: 'cs' },
  ),
  q(
    'feynman',
    'intellect',
    'medium',
    'Объясни вслух, как другу, тему: {cs}',
    'Explain out loud, as if to a friend: {cs}',
    'Метод Фейнмана: где запнулся, там и пробел',
    'The Feynman method: where you stumble is the gap',
    { cs: 'cs' },
  ),
  q(
    'sudoku',
    'intellect',
    'easy',
    'Реши судоку средней сложности без подсказок',
    'Solve a medium sudoku without hints',
    'Разминка для логики и внимания',
    'A warm-up for logic and focus',
  ),
  q(
    'mental-math',
    'intellect',
    'easy',
    '15 минут устного счёта без калькулятора',
    '15 minutes of mental arithmetic, no calculator',
    'Рабочая память любит нагрузку',
    'Working memory likes a load',
  ),
  q(
    'book-chapter',
    'intellect',
    'medium',
    'Прочитай главу нон-фикшн книги и запиши 3 главные мысли',
    'Read a chapter of a non-fiction book and write down 3 key ideas',
    'Запись своими словами закрепляет в 2 раза лучше',
    'Writing it in your own words makes it stick',
  ),
  q(
    'mini-project',
    'intellect',
    'hard',
    'Напиши с нуля маленькую программу: {project}',
    'Write a small program from scratch: {project}',
    'Без копипасты и без ИИ: только ты и документация',
    'No copy-paste, no AI: just you and the docs',
    { project: 'miniProject' },
  ),
  q(
    'english-words',
    'intellect',
    'easy',
    'Выучи 10 английских слов и составь с ними предложения',
    'Learn 10 new English words and use each in a sentence',
    'Слова запоминаются, когда ими пользуешься',
    'Words stick when you use them',
  ),
  // Outlook
  q(
    'biology',
    'outlook',
    'medium',
    'Изучи тему по биологии: {topic}',
    'Study a biology topic: {topic}',
    'Найди одно видео и одну статью, сравни',
    'Find one video and one article and compare them',
    { topic: 'biology' },
  ),
  q(
    'history',
    'outlook',
    'medium',
    'Изучи тему по истории: {topic}',
    'Study a history topic: {topic}',
    'Ищи, почему это случилось, а не только даты',
    'Look for why it happened, not just dates',
    { topic: 'history' },
  ),
  q(
    'science',
    'outlook',
    'medium',
    'Разберись, как это устроено: {topic}',
    'Figure out how this works: {topic}',
    'Если сможешь нарисовать схему, значит понял',
    'If you can draw a diagram, you got it',
    { topic: 'science' },
  ),
  q(
    'economy',
    'outlook',
    'medium',
    'Разберись в экономике: {topic}',
    'Learn some economics: {topic}',
    'Пригодится, когда появятся свои деньги и проекты',
    'Useful once you have your own money and projects',
    { topic: 'economy' },
  ),
  q(
    'philosophy',
    'outlook',
    'medium',
    'Изучи философскую идею: {topic}',
    'Study a philosophical idea: {topic}',
    'Подумай, где это есть в твоей жизни',
    'Think where it shows up in your life',
    { topic: 'philosophy' },
  ),
  q(
    'country',
    'outlook',
    'easy',
    'Узнай 5 интересных фактов о стране: {country}',
    'Find 5 interesting facts about {country}',
    'Карта мира в голове становится подробнее',
    'The world map in your head gets sharper',
    { country: 'country' },
  ),
  q(
    'wiki-random',
    'outlook',
    'easy',
    'Нажми «Случайная статья» в Википедии 5 раз и прочитай самую интересную',
    'Hit "Random article" on Wikipedia 5 times and read the best one',
    'Случайность выводит из своего пузыря',
    'Randomness gets you out of your bubble',
  ),
  q(
    'documentary',
    'outlook',
    'medium',
    'Посмотри документалку или лекцию на 30+ минут на незнакомую тему',
    'Watch a 30+ minute documentary or lecture on an unfamiliar topic',
    'Новая область = новые связи в голове',
    'A new field means new connections',
  ),
  q(
    'phrases',
    'outlook',
    'easy',
    'Выучи 5 полезных фраз на {language}',
    'Learn 5 useful phrases in {language}',
    'Язык открывает культуру изнутри',
    'A language opens a culture from the inside',
    { language: 'language' },
  ),
  q(
    'psychology',
    'outlook',
    'medium',
    'Разберись в психологии: {topic}',
    'Learn some psychology: {topic}',
    'Понять свой мозг = управлять им',
    'Understanding your brain helps you steer it',
    { topic: 'psychology' },
  ),
  // Spirit
  q(
    'park-walk',
    'spirit',
    'easy',
    'Погуляй в парке 30 минут без наушников',
    'Walk in a park for 30 minutes without headphones',
    'Природа снижает уровень стресса уже за 20 минут',
    'Nature lowers stress in about 20 minutes',
  ),
  q(
    'breathing',
    'spirit',
    'easy',
    '10 минут медитации или дыхания 4-7-8',
    '10 minutes of meditation or 4-7-8 breathing',
    'Успокаивает накручивание',
    'Calms an overthinking mind',
  ),
  q(
    'gratitude',
    'spirit',
    'easy',
    'Запиши в дневник 3 вещи, за которые благодарен сегодня',
    'Write 3 things you are grateful for today in your diary',
    'Мозг учится замечать хорошее',
    'Your brain learns to notice the good',
  ),
  q(
    'no-phone',
    'spirit',
    'medium',
    'Час без телефона: просто побудь с собой',
    'One hour without your phone, just be with yourself',
    'Скука рождает идеи',
    'Boredom breeds ideas',
  ),
  q(
    'old-friend',
    'spirit',
    'easy',
    'Напиши или позвони старому другу просто так',
    'Text or call an old friend for no reason',
    'Связи с людьми лучший антидепрессант',
    'Connection is the best antidepressant',
  ),
  q(
    'worry-list',
    'spirit',
    'medium',
    'Выпиши на бумагу всё, что тревожит, и отметь, что из этого ты контролируешь',
    'Write down everything that worries you and mark what you control',
    'Тревога слабеет, когда её видно',
    'Worry shrinks once you can see it',
  ),
  q(
    'sleep',
    'spirit',
    'medium',
    'Ляг спать до 00:00, последние 30 минут без экрана',
    'Go to bed before midnight, no screens for the last 30 minutes',
    'Сон чинит и настроение, и память',
    'Sleep repairs mood and memory',
  ),
  q(
    'kindness',
    'spirit',
    'easy',
    'Сделай что-то доброе для близкого без повода',
    'Do something kind for someone close, for no reason',
    'Доброта возвращается хорошим настроением',
    'Kindness comes back as a good mood',
  ),
  q(
    'sunset',
    'spirit',
    'easy',
    'Посмотри на закат или небо 10 минут и ничего не делай',
    'Watch the sunset or the sky for 10 minutes and do nothing',
    'Пауза перезагружает голову',
    'A pause reboots your head',
  ),
  q(
    'detox',
    'spirit',
    'easy',
    'Отпишись от 10 каналов, которые не дают ничего хорошего',
    'Unfollow 10 accounts that give you nothing good',
    'Меньше шума, больше своих мыслей',
    'Less noise, more of your own thoughts',
  ),
  // Body
  q(
    'pushups',
    'body',
    'medium',
    '{n} отжиманий за день, можно подходами',
    '{n} push-ups today, in sets if you like',
    'Сила растёт от регулярности, а не от рекордов',
    'Strength grows from consistency, not records',
    { n: [30, 50, 80] },
  ),
  q(
    'steps',
    'body',
    'medium',
    'Пройди {n} шагов',
    'Walk {n} steps',
    'Самая недооценённая тренировка',
    'The most underrated workout',
    { n: [8000, 10000, 12000] },
  ),
  q(
    'stretch',
    'body',
    'easy',
    'Растяжка 15 минут',
    '15 minutes of stretching',
    'Спина скажет спасибо после дня за компом',
    'Your back will thank you after a day at the PC',
  ),
  q(
    'plank',
    'body',
    'easy',
    'Планка: суммарно {n} минуты за день',
    'Plank for {n} minutes in total today',
    'Кор держит осанку',
    'Your core holds your posture',
    { n: [3, 4, 5] },
  ),
  q(
    'water',
    'body',
    'easy',
    'Выпей 2 литра воды за день',
    'Drink 2 litres of water today',
    'Лёгкое обезвоживание бьёт по концентрации',
    'Mild dehydration hurts focus',
  ),
  q(
    'cold-shower',
    'body',
    'medium',
    'Закончи душ минутой холодной воды',
    'End your shower with a minute of cold water',
    'Бодрит лучше кофе',
    'Wakes you up better than coffee',
  ),
  q(
    'run',
    'body',
    'hard',
    'Пробежка {n} км',
    'Run {n} km',
    'Кардио прокачивает и мозг тоже',
    'Cardio trains your brain too',
    { n: [2, 3, 5] },
  ),
  q(
    'clean-food',
    'body',
    'medium',
    'Целый день без фастфуда и сладкого',
    'A whole day without fast food or sweets',
    'Энергия ровнее, без скачков',
    'Steadier energy, no crashes',
  ),
  q(
    'squats',
    'body',
    'medium',
    '50 приседаний и 20 выпадов',
    '50 squats and 20 lunges',
    'Ноги самые большие мышцы тела',
    'Legs are the biggest muscles you have',
  ),
  // Discipline
  q(
    'first-alarm',
    'discipline',
    'easy',
    'Встань по первому будильнику',
    'Get up at the first alarm',
    'Первая победа дня задаёт тон',
    'The first win of the day sets the tone',
  ),
  q(
    'five-minutes',
    'discipline',
    'easy',
    'Правило 5 минут: начни самое неприятное дело дня',
    'The 5-minute rule: start the task you dread most',
    'Тяжело только начать',
    'Starting is the only hard part',
  ),
  q(
    'deep-work',
    'discipline',
    'hard',
    '2 часа глубокой работы: 4 помидора по 25 минут',
    '2 hours of deep work: 4 pomodoros of 25 minutes',
    'Глубокая работа даёт 80% результата',
    'Deep work produces most of the results',
  ),
  q(
    'no-games',
    'discipline',
    'medium',
    'Ни одной игры, пока не сделана главная задача дня',
    'No games until the main task of the day is done',
    'Сначала дело, потом катка',
    'Work first, then the match',
  ),
  q(
    'old-task',
    'discipline',
    'medium',
    'Закрой одну задачу, которую давно откладываешь',
    'Finish one task you have been putting off',
    'Хвосты съедают силы в фоне',
    'Loose ends drain energy in the background',
  ),
  q(
    'tidy',
    'discipline',
    'easy',
    '15 минут уборки: стол и комната',
    '15 minutes of tidying: desk and room',
    'Порядок снаружи = порядок в голове',
    'Outer order, inner calm',
  ),
  q(
    'plan-tomorrow',
    'discipline',
    'easy',
    'Вечером запиши 3 главные задачи на завтра',
    'In the evening, write down 3 key tasks for tomorrow',
    'Утром не придётся решать, что делать',
    'No deciding what to do in the morning',
  ),
  q(
    'no-social',
    'discipline',
    'medium',
    'Без соцсетей и шортсов до обеда',
    'No social media or shorts until lunch',
    'Утро для своих целей, а не для ленты',
    'Mornings are for your goals, not the feed',
  ),
  q(
    'homework-today',
    'discipline',
    'medium',
    'Сделай домашку в тот же день, когда её задали',
    'Do your homework on the day it is set',
    'Пока тема свежая, это в 2 раза быстрее',
    'While it is fresh, it takes half the time',
  ),
  // Creativity
  q(
    'draw',
    'creativity',
    'easy',
    'Нарисуй за 15 минут: {subject}',
    'Draw in 15 minutes: {subject}',
    'Не важно как, важно что руками',
    'It is not about skill, it is about making',
    { subject: 'drawSubject' },
  ),
  q(
    'photo',
    'creativity',
    'medium',
    'Сними 10 фото на тему «{theme}»',
    'Take 10 photos on the theme "{theme}"',
    'Тема учит видеть по-новому',
    'A theme teaches you to see differently',
    { theme: 'photoTheme' },
  ),
  q(
    'story',
    'creativity',
    'medium',
    'Напиши рассказ на 200 слов: {prompt}',
    'Write a 200-word story: {prompt}',
    'Короткая форма учит выбирать главное',
    'Short forms teach you to pick what matters',
    { prompt: 'storyPrompt' },
  ),
  q(
    'landing',
    'creativity',
    'hard',
    'Сверстай мини-страницу на тему: {theme}',
    'Build a mini page about: {theme}',
    'Сделай без шаблонов, свой дизайн',
    'No templates, your own design',
    { theme: 'pageTheme' },
  ),
  q(
    'ideas',
    'creativity',
    'easy',
    'Придумай 10 идей для своего проекта, даже глупых',
    'Come up with 10 ideas for your own project, silly ones too',
    'Из 10 идей одна обычно стоящая',
    'One idea in ten is usually worth it',
  ),
  q(
    'edit',
    'creativity',
    'medium',
    'Смонтируй 15-секундный ролик из того, что снял за неделю',
    'Edit a 15-second clip from what you shot this week',
    'Монтаж это ритм и выбор',
    'Editing is rhythm and choice',
  ),
  q(
    'pixel',
    'creativity',
    'medium',
    'Нарисуй пиксель-арт 32×32: {subject}',
    'Draw 32×32 pixel art: {subject}',
    'Ограничения рождают стиль',
    'Limits create style',
    { subject: 'pixelSubject' },
  ),
  q(
    'new-genre',
    'creativity',
    'easy',
    'Послушай целый альбом в жанре, который не слушал: {genre}',
    'Listen to a whole album in a genre you never tried: {genre}',
    'Насмотренность и наслушанность питают идеи',
    'Taste feeds ideas',
    { genre: 'genre' },
  ),
]
function q(key, stat, difficulty, ru, en, whyRu, whyEn, slots = {}) {
  return { key, stat, difficulty, ru, en, whyRu, whyEn, slots }
}

export const questByKey = (key) => QUESTS.find((t) => t.key === key) || null

/** A small, stable 32-bit hash so the same user and day always get the same quests. */
export function hashSeed(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (random, list) => list[Math.floor(random() * list.length)]

function rollParams(template, random) {
  const params = {}
  for (const [name, source] of Object.entries(template.slots)) {
    params[name] = Array.isArray(source)
      ? pick(random, source)
      : Math.floor(random() * LISTS[source].length)
  }
  return params
}

/** Title and reason in one language. Unknown templates fall back to the stored title. */
export function renderQuest(quest, language = 'ru') {
  const template = quest.template ? questByKey(quest.template) : null
  if (!template) return { title: quest.title, why: quest.note || '' }
  const en = language === 'en'
  const title = (en ? template.en : template.ru).replace(/\{(\w+)\}/g, (match, name) => {
    const source = template.slots[name],
      value = quest.params?.[name]
    if (source === undefined || value === undefined) return match
    if (Array.isArray(source)) return Number(value).toLocaleString(en ? 'en-US' : 'ru-RU')
    const item = LISTS[source]?.[value]
    return item ? item[en ? 1 : 0] : match
  })
  return { title, why: en ? template.whyEn : template.whyRu }
}

function makeQuest(template, random, slot) {
  const params = rollParams(template, random)
  const quest = {
    slot,
    template: template.key,
    params,
    stat: template.stat,
    difficulty: template.difficulty,
    xp: XP_BY_DIFFICULTY[template.difficulty],
  }
  return { ...quest, title: renderQuest(quest, 'ru').title }
}

function chooseTemplate(stat, random, avoid) {
  const all = QUESTS.filter((t) => t.stat === stat)
  const fresh = all.filter((t) => !avoid.has(t.key))
  return pick(random, fresh.length ? fresh : all)
}

/** The stat with the least XP; ties are broken by the day's random order. */
export function weakestStat(statXp = {}, random = Math.random) {
  const order = [...STATS].sort(() => random() - 0.5)
  return order.reduce((best, stat) => ((statXp[stat] || 0) < (statXp[best] || 0) ? stat : best))
}

/**
 * Three daily quests: slot 0 trains the weakest stat, the others two different random stats.
 * `recent` holds template keys from the last few days so the same quest does not repeat.
 */
export function dailyQuests({ userId, day, statXp = {}, recent = [] }) {
  const random = rng(hashSeed(`${userId}:${day}`))
  const avoid = new Set(recent)
  const weak = weakestStat(statXp, random)
  const others = STATS.filter((s) => s !== weak).sort(() => random() - 0.5)
  return [weak, others[0], others[1]].map((stat, slot) => {
    const template = chooseTemplate(stat, random, avoid)
    avoid.add(template.key)
    return makeQuest(template, random, slot)
  })
}

/** A replacement for one daily quest: a stat the other slots don't use, and a new template. */
export function rerollQuest({ userId, day, slot, attempt, current, others = [], recent = [] }) {
  const random = rng(hashSeed(`${userId}:${day}:${slot}:reroll:${attempt}`))
  const used = new Set(others.map((o) => o.stat))
  const stats = STATS.filter((s) => !used.has(s) && s !== current.stat)
  const stat = pick(random, stats.length ? stats : STATS)
  const avoid = new Set([...recent, current.template, ...others.map((o) => o.template)])
  return makeQuest(chooseTemplate(stat, random, avoid), random, slot)
}

/** Level 1 starts at 0 XP; level L starts at 25·L·(L−1) XP (50, 150, 300, 500…). */
export function statLevel(xp) {
  const value = Math.max(0, Math.floor(xp || 0))
  const level = 1 + Math.floor((Math.sqrt(1 + (8 * value) / 50) - 1) / 2)
  const start = 25 * level * (level - 1),
    next = 25 * (level + 1) * level
  return { level, xp: value, start, next, progress: (value - start) / (next - start) }
}

/** Days in a row with any activity, counting back from today (or yesterday if today is empty). */
export function activityStreak(days, today) {
  const active = new Set(days)
  let day = active.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (active.has(day)) {
    streak += 1
    day = addDays(day, -1)
  }
  let best = 0,
    run = 0,
    previous = null
  for (const d of [...active].sort()) {
    run = previous && addDays(previous, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    previous = d
  }
  return { streak, best }
}

export function customQuestInput(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 200 || title.includes('\0')) return { error: 'title' }
  if (!STATS.includes(body.stat)) return { error: 'stat' }
  const difficulty = body.difficulty ?? 'medium'
  if (!DIFFICULTIES.includes(difficulty)) return { error: 'difficulty' }
  const note = typeof body.note === 'string' ? body.note.trim() : ''
  if (note.length > 500 || note.includes('\0')) return { error: 'note' }
  return { title, stat: body.stat, difficulty, note, xp: XP_BY_DIFFICULTY[difficulty] }
}
