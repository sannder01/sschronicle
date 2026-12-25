// The words for statuses, shared by the list, the picture and its description.
export const STATE_WORDS = {
  working: ['Работает', 'Working'],
  waiting: ['Ждёт ответа', 'Waiting for you'],
  idle: ['Отдыхает', 'Resting'],
}
const ACTION_WORDS = {
  think: ['Думает', 'Thinking'],
  read: ['Читает', 'Reading'],
  write: ['Пишет', 'Writing'],
  run: ['Запускает команды', 'Running commands'],
  web: ['Ищет в интернете', 'Searching the web'],
  team: ['Раздаёт задачи', 'Delegating'],
}
const AI_NAMES = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' }

export const doing = (agent, t) =>
  t(...((agent.state === 'working' && ACTION_WORDS[agent.action]) || STATE_WORDS[agent.state]))

/** Two agents of one AI get numbers in the order they came: Claude 1, Claude 2. */
export function withNames(agents, t) {
  const total = {},
    index = {}
  for (const { ai } of agents) total[ai] = (total[ai] || 0) + 1
  return agents.map((agent) => {
    const name = AI_NAMES[agent.ai] || t('ИИ-агент', 'AI agent')
    index[agent.ai] = (index[agent.ai] || 0) + 1
    return { ...agent, name: total[agent.ai] > 1 ? `${name} ${index[agent.ai]}` : name }
  })
}

export function lasting(since, language, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - new Date(since)) / 60000)),
    en = language === 'en'
  if (minutes < 1) return en ? 'just now' : 'только что'
  if (minutes < 60) return minutes + (en ? ' min' : ' мин')
  return Math.floor(minutes / 60) + (en ? ' h' : ' ч')
}
