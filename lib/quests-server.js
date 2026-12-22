import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { addDays, todayInZone, validTimezone } from './dates.js'
import {
  STATS,
  DAILY_COMBO_XP,
  DAILY_SLOTS,
  REROLLS_PER_DAY,
  activityStreak,
  dailyQuests,
  renderQuest,
  rerollQuest,
  statLevel,
} from './quests.js'
import { seasonHistory } from './seasons.js'

export const ACTIVITY_DAYS = 371
const TASK_XP = "CASE priority WHEN 'high' THEN 50 WHEN 'medium' THEN 25 ELSE 10 END"
const COLUMNS =
  'id,title,completed,due_date,due_time,priority,stat,folder_id,source,url,quest_day,quest_slot,quest_template,quest_params,completed_at,created_at,updated_at'

export async function userSettings(userId) {
  const { rows } = await query(
    "SELECT settings->>'timezone' AS timezone, settings->>'language' AS language, settings->>'daily_quests' AS daily_quests FROM users WHERE id=$1",
    [userId],
  )
  return {
    timezone: validTimezone(rows[0]?.timezone) ? rows[0].timezone : 'UTC',
    language: rows[0]?.language === 'en' ? 'en' : 'ru',
    dailyQuests: rows[0]?.daily_quests !== 'false',
  }
}

/** Days on which every daily quest was finished. */
export function comboDaysSql(user) {
  return `SELECT COUNT(*)::int FROM (SELECT quest_day FROM tasks WHERE user_id=${user} AND quest_slot IS NOT NULL GROUP BY quest_day HAVING COUNT(*) >= ${DAILY_SLOTS} AND COUNT(*) FILTER (WHERE NOT completed OR completed_at IS NULL) = 0) combo`
}
/** Daily combos for the profile total; the quests themselves count as tasks. */
export const COMBO_XP_SQL = `(${comboDaysSql('$1')}) * ${DAILY_COMBO_XP}`

/** XP of each stat. A task counts for its stat (Discipline when it has none); habits and
 *  challenges are Discipline, topics mastered in learning maps are Intellect. */
export async function statXp(userId, run = query) {
  const { rows } = await run(
    `SELECT
      (SELECT COALESCE(json_object_agg(stat, xp), '{}'::json) FROM (SELECT COALESCE(stat, 'discipline') AS stat, SUM(${TASK_XP})::int AS xp FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL GROUP BY 1) s) AS tasks,
      (SELECT COALESCE((SELECT xp FROM xp_kept WHERE user_id=$1),0)) AS kept,
      (SELECT COUNT(*)::int FROM habit_logs WHERE user_id=$1 AND completed) AS habits,
      (SELECT COUNT(*)::int FROM challenge_entries WHERE user_id=$1 AND status='success') AS challenge_days,
      (SELECT COUNT(*)::int FROM learning_nodes WHERE user_id=$1 AND status='mastered' AND mastered_at IS NOT NULL) AS mastered,
      (${comboDaysSql('$1')}) AS combos`,
    [userId],
  )
  const r = rows[0],
    xp = Object.fromEntries(STATS.map((s) => [s, r.tasks[s] || 0]))
  xp.discipline += r.kept + r.habits * 15 + r.challenge_days * 20 + r.combos * DAILY_COMBO_XP
  xp.intellect += r.mastered * 30
  return { xp, combos: r.combos }
}

/**
 * Deals today's three daily quests as tasks, once a day. Yesterday's unfinished quests are
 * removed at the same moment, so they don't pile up as overdue tasks. One transaction: a page
 * asks for several things at once, and a request that comes second has to wait for the quests
 * instead of counting the day without them.
 *
 * With daily quests switched off in the settings it deals nothing and removes the open ones.
 * Finished quests stay with their XP, and switching back on deals the same day again.
 */
export async function ensureDailyQuests(userId, settings) {
  const { timezone, language, dailyQuests: enabled } = settings || (await userSettings(userId))
  const today = todayInZone(timezone)
  if (enabled === false) {
    await query(
      `WITH removed AS (DELETE FROM tasks WHERE user_id=$1 AND quest_slot IS NOT NULL AND NOT completed)
       UPDATE quest_days SET dealt=FALSE WHERE user_id=$1 AND day=$2 AND dealt`,
      [userId, today],
    )
    return today
  }
  const { rows } = await query('SELECT dealt FROM quest_days WHERE user_id=$1 AND day=$2', [
    userId,
    today,
  ])
  if (!rows[0]?.dealt) await transaction((client) => dealQuests(client, userId, today, language))
  return today
}

async function dealQuests(client, userId, today, language) {
  const run = (sql, params) => client.query(sql, params)
  const dealt = await run(
    `INSERT INTO quest_days(user_id, day, dealt) VALUES($1, $2, TRUE)
     ON CONFLICT (user_id, day) DO UPDATE SET dealt = TRUE WHERE quest_days.dealt = FALSE
     RETURNING day`,
    [userId, today],
  )
  if (!dealt.rows.length) return
  await run(
    'DELETE FROM tasks WHERE user_id=$1 AND quest_slot IS NOT NULL AND quest_day < $2 AND NOT completed',
    [userId, today],
  )
  const { xp } = await statXp(userId, run)
  // today counts too: quests finished before a switch off and on again must not repeat
  const recent = await run(
    'SELECT quest_template FROM tasks WHERE user_id=$1 AND quest_slot IS NOT NULL AND quest_day >= $2 AND quest_day <= $3',
    [userId, addDays(today, -4), today],
  )
  const quests = dailyQuests({
    userId,
    day: today,
    statXp: xp,
    recent: recent.rows.map((r) => r.quest_template),
  })
  for (const quest of quests) {
    await run(
      // no Telegram or push reminders: a daily quest is not a deadline
      `INSERT INTO tasks(user_id,title,priority,due_date,stat,quest_day,quest_slot,quest_template,quest_params,source,completed,status,notified_1h,notified_1d,pushed_1h,pushed_1d)
       VALUES($1,$2,$3,$4,$5,$4,$6,$7,$8::jsonb,'quest',FALSE,'todo',TRUE,TRUE,TRUE,TRUE)
       ON CONFLICT DO NOTHING`,
      [
        userId,
        renderQuest(quest, language).title,
        quest.priority,
        today,
        quest.stat,
        quest.slot,
        quest.template,
        JSON.stringify(quest.params),
      ],
    )
  }
}

async function activity(userId, timezone, from) {
  const { rows } = await query(
    `WITH events AS (
      SELECT (completed_at AT TIME ZONE $2)::date AS day, ${TASK_XP} AS xp,
             CASE WHEN quest_slot IS NOT NULL THEN 'quests' ELSE 'tasks' END AS kind
        FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL AND completed_at >= $3::date - 1
      UNION ALL SELECT logged_at, 15, 'habits' FROM habit_logs WHERE user_id=$1 AND completed AND logged_at >= $3
      UNION ALL SELECT entry_date, 20, 'challenges' FROM challenge_entries WHERE user_id=$1 AND status='success' AND entry_date >= $3
      UNION ALL SELECT (mastered_at AT TIME ZONE $2)::date, 30, 'learning' FROM learning_nodes
        WHERE user_id=$1 AND status='mastered' AND mastered_at IS NOT NULL AND mastered_at >= $3::date - 1
      UNION ALL SELECT quest_day, ${DAILY_COMBO_XP}, 'combo' FROM tasks WHERE user_id=$1 AND quest_slot IS NOT NULL AND quest_day >= $3
        GROUP BY quest_day HAVING COUNT(*) >= ${DAILY_SLOTS} AND COUNT(*) FILTER (WHERE NOT completed OR completed_at IS NULL) = 0
    )
    SELECT day::text AS day, kind, SUM(xp)::int AS xp, COUNT(*)::int AS n FROM events WHERE day >= $3 GROUP BY day, kind ORDER BY day`,
    [userId, timezone, from],
  )
  const byDay = new Map()
  for (const row of rows) {
    const entry = byDay.get(row.day) || { day: row.day, xp: 0, actions: 0, kinds: {} }
    entry.xp += row.xp
    entry.actions += row.kind === 'combo' ? 0 : row.n
    entry.kinds[row.kind] = (entry.kinds[row.kind] || 0) + row.xp
    byDay.set(row.day, entry)
  }
  return [...byDay.values()]
}

const withLevels = (xp) => Object.fromEntries(STATS.map((stat) => [stat, statLevel(xp[stat] || 0)]))

export async function questBoard(userId) {
  const settings = await userSettings(userId)
  const today = await ensureDailyQuests(userId, settings)
  const from = addDays(today, -(ACTIVITY_DAYS - 1))
  const [daily, tasks, openCount, history, allDays, rerolls, stats, totals] = await Promise.all([
    query(
      `SELECT ${COLUMNS} FROM tasks WHERE user_id=$1 AND quest_day=$2 AND quest_slot IS NOT NULL ORDER BY quest_slot`,
      [userId, today],
    ),
    query(
      `SELECT ${COLUMNS} FROM tasks WHERE user_id=$1 AND quest_slot IS NULL
         AND (NOT completed OR (completed_at IS NOT NULL AND (completed_at AT TIME ZONE $2)::date = $3::date))
       ORDER BY completed, due_date NULLS LAST, created_at DESC LIMIT 12`,
      [userId, settings.timezone, today],
    ),
    query(
      'SELECT COUNT(*)::int AS n FROM tasks WHERE user_id=$1 AND quest_slot IS NULL AND NOT completed',
      [userId],
    ),
    query(
      `SELECT id,title,stat,priority,quest_template,quest_params,(completed_at AT TIME ZONE $2)::date::text AS completed_day
       FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL AND completed_at >= $3::date - 1
       ORDER BY completed_at DESC LIMIT 500`,
      [userId, settings.timezone, from],
    ),
    // everything ever done: seasons need all of it, the heatmap only the last year
    activity(userId, settings.timezone, '2000-01-01'),
    query('SELECT rerolls FROM quest_days WHERE user_id=$1 AND day=$2', [userId, today]),
    statXp(userId),
    query(
      `SELECT COUNT(*) FILTER (WHERE quest_slot IS NOT NULL)::int AS quests, COUNT(*)::int AS tasks
       FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL`,
      [userId],
    ),
  ])
  const days = allDays.filter((entry) => entry.day >= from)
  const { streak, best } = activityStreak(
    days.filter((d) => d.xp > 0).map((d) => d.day),
    today,
  )
  return {
    today,
    timezone: settings.timezone,
    daily_enabled: settings.dailyQuests,
    daily: daily.rows,
    rerolls_left: Math.max(0, REROLLS_PER_DAY - (rerolls.rows[0]?.rerolls || 0)),
    tasks: tasks.rows,
    open_tasks: openCount.rows[0].n,
    stats: withLevels(stats.xp),
    activity: days,
    season: seasonHistory(allDays, today),
    history: history.rows,
    streak,
    best_streak: best,
    totals: { quests: totals.rows[0].quests, tasks: totals.rows[0].tasks, combos: stats.combos },
  }
}

/** Swap one of today's daily quests for another. Once a day, and not after it is done. */
export async function rerollDailyQuest(userId, id) {
  const { timezone, language } = await userSettings(userId)
  const today = todayInZone(timezone)
  return transaction(async (client) => {
    const task = (
      await client.query(`SELECT ${COLUMNS} FROM tasks WHERE id=$1 AND user_id=$2 FOR UPDATE`, [
        id,
        userId,
      ])
    ).rows[0]
    if (!task) throw new ApiError(404, 'Task not found.', 'NOT_FOUND')
    if (task.quest_slot === null || task.quest_day !== today)
      throw new ApiError(409, "Only today's daily quests can be swapped.", 'QUEST_EXPIRED')
    if (task.completed) throw new ApiError(409, 'This quest is already done.', 'QUEST_DONE')
    await client.query(
      'INSERT INTO quest_days(user_id,day,dealt) VALUES($1,$2,TRUE) ON CONFLICT (user_id, day) DO NOTHING',
      [userId, today],
    )
    const used = (
      await client.query('SELECT rerolls FROM quest_days WHERE user_id=$1 AND day=$2 FOR UPDATE', [
        userId,
        today,
      ])
    ).rows[0].rerolls
    if (used >= REROLLS_PER_DAY) throw new ApiError(409, 'No swaps left today.', 'NO_REROLLS')
    const [others, recent] = await Promise.all([
      client.query(
        'SELECT quest_template AS template, stat FROM tasks WHERE user_id=$1 AND quest_day=$2 AND quest_slot IS NOT NULL AND id<>$3',
        [userId, today, id],
      ),
      client.query(
        'SELECT quest_template FROM tasks WHERE user_id=$1 AND quest_slot IS NOT NULL AND quest_day >= $2 AND quest_day < $3',
        [userId, addDays(today, -4), today],
      ),
    ])
    const next = rerollQuest({
      userId,
      day: today,
      slot: task.quest_slot,
      attempt: used,
      current: { template: task.quest_template, stat: task.stat },
      others: others.rows,
      recent: recent.rows.map((r) => r.quest_template),
    })
    const { rows } = await client.query(
      `UPDATE tasks SET title=$3, stat=$4, priority=$5, quest_template=$6, quest_params=$7::jsonb, updated_at=NOW()
       WHERE id=$1 AND user_id=$2 RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        renderQuest(next, language).title,
        next.stat,
        next.priority,
        next.template,
        JSON.stringify(next.params),
      ],
    )
    await client.query('UPDATE quest_days SET rerolls=rerolls+1 WHERE user_id=$1 AND day=$2', [
      userId,
      today,
    ])
    return rows[0]
  })
}
