import { query } from './db.js'
import { ApiError } from './api-error.js'
import { text, oneOf, boolean, timezone } from './validation.js'
import { COMBO_XP_SQL } from './quests-server.js'

export const defaultSettings = {
  theme: 'system',
  language: 'ru',
  timezone: 'UTC',
  animations: true,
  reduce_transparency: false,
  daily_quests: true,
  accent: 'graphite',
  style: 'soft', // DEFAULT_STYLE in components/styles.js
  quick_spaces: ['home', 'tasks', 'notes', 'lab'],
}
// the spaces the corner button can fan out; the rest stay under "All"
export const SPACE_KEYS = [
  'home',
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'board',
  'learning',
  'calendar',
  'notes',
  'diary',
  'lab',
  'brain',
  'office',
  'progress',
  'profile',
]
export const QUICK_SPACES_MAX = 6
function quickSpaces(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > QUICK_SPACES_MAX)
    throw new ApiError(400, `quick_spaces must list 1 to ${QUICK_SPACES_MAX} spaces.`)
  const keys = value.map((key) => oneOf(key, SPACE_KEYS, 'quick_spaces'))
  if (new Set(keys).size !== keys.length)
    throw new ApiError(400, 'quick_spaces must not repeat a space.')
  return keys
}
export function validateSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings))
    throw new ApiError(400, 'Invalid settings.')
  const result = {}
  if (settings.theme !== undefined)
    result.theme = oneOf(settings.theme, ['light', 'dark', 'system'], 'theme')
  if (settings.language !== undefined)
    result.language = oneOf(settings.language, ['ru', 'en'], 'language')
  if (settings.timezone !== undefined) result.timezone = timezone(settings.timezone)
  if (settings.animations !== undefined)
    result.animations = boolean(settings.animations, 'animations')
  if (settings.reduce_transparency !== undefined)
    result.reduce_transparency = boolean(settings.reduce_transparency, 'reduce_transparency')
  if (settings.daily_quests !== undefined)
    result.daily_quests = boolean(settings.daily_quests, 'daily_quests')
  if (settings.accent !== undefined)
    result.accent = oneOf(
      settings.accent,
      ['blue', 'indigo', 'teal', 'green', 'orange', 'red', 'pink', 'graphite'],
      'accent',
    )
  // Must match STYLE_KEYS in components/styles.js
  if (settings.style !== undefined)
    result.style = oneOf(settings.style, ['vivid', 'soft', 'plain', 'terminal'], 'style')
  if (settings.quick_spaces !== undefined) result.quick_spaces = quickSpaces(settings.quick_spaces)
  return result
}
export async function profileFor(userId) {
  const { rows } = await query(
    'SELECT id,name,email,image,avatar_id,google_image,created_at,settings FROM users WHERE id=$1',
    [userId],
  )
  const user = rows[0]
  if (!user) throw new ApiError(401, 'Please sign in again.', 'UNAUTHORIZED')
  const [counts, telegram] = await Promise.all([
    query(
      "SELECT (SELECT COUNT(*)::int FROM tasks WHERE user_id=$1) AS tasks,(SELECT COUNT(*)::int FROM tasks WHERE user_id=$1 AND completed) AS completed_tasks,(SELECT COUNT(*)::int FROM habits WHERE user_id=$1) AS habits,(SELECT COUNT(*)::int FROM habit_logs WHERE user_id=$1 AND completed) AS habit_logs,(SELECT COUNT(*)::int FROM challenges WHERE user_id=$1) AS challenges,(SELECT COUNT(*)::int FROM challenge_entries WHERE user_id=$1 AND status='success') AS successful_days,(SELECT COALESCE(SUM(CASE priority WHEN 'high' THEN 50 WHEN 'medium' THEN 25 ELSE 10 END),0)::int FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL) AS task_xp,(SELECT COUNT(*)::int FROM learning_nodes WHERE user_id=$1 AND status='mastered' AND mastered_at IS NOT NULL) AS learning_mastered,(SELECT COALESCE((SELECT xp FROM xp_kept WHERE user_id=$1),0)) AS kept_xp,EXISTS(SELECT 1 FROM room_packs WHERE user_id=$1 AND ready) AS room,(" +
        COMBO_XP_SQL +
        ') AS combo_xp',
      [userId],
    ),
    query('SELECT reminders_1h,reminders_1d FROM tg_connections WHERE user_id=$1', [userId]),
  ])
  const c = counts.rows[0]
  const settings = { ...defaultSettings, ...user.settings }
  delete user.settings
  return {
    user,
    settings,
    room: c.room, // has a 3D room of their own (/room)
    stats: {
      tasks: c.tasks,
      completedTasks: c.completed_tasks,
      habits: c.habits,
      habitLogs: c.habit_logs,
      challenges: c.challenges,
      successfulDays: c.successful_days,
      learning_mastered: c.learning_mastered,
      xp:
        c.task_xp +
        c.kept_xp +
        c.habit_logs * 15 +
        c.successful_days * 20 +
        c.learning_mastered * 30 +
        c.combo_xp,
    },
    telegram: {
      connected: telegram.rows.length > 0,
      configured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN &&
          process.env.TG_WEBHOOK_SECRET &&
          process.env.TELEGRAM_BOT_USERNAME,
      ),
      bot_username: process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '') ?? null,
      reminders_1h: telegram.rows[0]?.reminders_1h ?? true,
      reminders_1d: telegram.rows[0]?.reminders_1d ?? true,
    },
  }
}
export function validateProfile(body) {
  const changes = {}
  if (body.name !== undefined) changes.name = text(body.name, { field: 'name', max: 100 })
  if (body.avatar_id !== undefined)
    changes.avatar_id =
      body.avatar_id === null
        ? null
        : oneOf(body.avatar_id, ['blue', 'green', 'purple', 'orange'], 'avatar')
  if (body.settings !== undefined) changes.settings = validateSettings(body.settings)
  if (!Object.keys(changes).length) throw new ApiError(400, 'Nothing to update.')
  return changes
}
