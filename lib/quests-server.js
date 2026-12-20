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
  rerollQuest,
  statLevel,
} from './quests.js'

export const ACTIVITY_DAYS = 371
const COLUMNS =
  'id,day,source,slot,template,params,title,note,stat,difficulty,xp,completed_at IS NOT NULL AS done,completed_day,created_at'

export async function questTimezone(userId) {
  const { rows } = await query("SELECT settings->>'timezone' AS timezone FROM users WHERE id=$1", [
    userId,
  ])
  return validTimezone(rows[0]?.timezone) ? rows[0].timezone : 'UTC'
}

/** XP of each stat. Quests count for their own stat; tasks, habits and challenges are Discipline,
 *  topics mastered in learning maps are Intellect, and a day with all daily quests is a combo. */
export async function statXp(userId, db = { query }) {
  const { rows } = await db.query(
    `SELECT
      (SELECT COALESCE(json_object_agg(stat, xp), '{}'::json) FROM (SELECT stat, SUM(xp)::int xp FROM quests WHERE user_id=$1 AND completed_at IS NOT NULL GROUP BY stat) s) AS quests,
      (SELECT COALESCE(SUM(CASE priority WHEN 'high' THEN 50 WHEN 'medium' THEN 25 ELSE 10 END),0)::int FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL) AS tasks,
      (SELECT COUNT(*)::int FROM habit_logs WHERE user_id=$1 AND completed) AS habits,
      (SELECT COUNT(*)::int FROM challenge_entries WHERE user_id=$1 AND status='success') AS challenge_days,
      (SELECT COUNT(*)::int FROM learning_nodes WHERE user_id=$1 AND status='mastered' AND mastered_at IS NOT NULL) AS mastered,
      (${comboDaysSql('$1')}) AS combos`,
    [userId],
  )
  const r = rows[0],
    xp = Object.fromEntries(STATS.map((s) => [s, r.quests[s] || 0]))
  xp.discipline += r.tasks + r.habits * 15 + r.challenge_days * 20 + r.combos * DAILY_COMBO_XP
  xp.intellect += r.mastered * 30
  return { xp, combos: r.combos }
}

/** Days on which every daily quest was finished. */
export function comboDaysSql(user, extra = '') {
  return `SELECT COUNT(*)::int FROM (SELECT day FROM quests WHERE user_id=${user} AND source='daily' ${extra} GROUP BY day HAVING COUNT(*) >= ${DAILY_SLOTS} AND COUNT(*) FILTER (WHERE completed_at IS NULL) = 0) combo`
}

/** XP from quests for the profile total (daily combos included). */
export const QUEST_XP_SQL = `(SELECT COALESCE(SUM(xp),0)::int FROM quests WHERE user_id=$1 AND completed_at IS NOT NULL) + (${comboDaysSql('$1')}) * ${DAILY_COMBO_XP}`

async function ensureDaily(userId, day, xp) {
  const existing = await query(
    "SELECT COUNT(*)::int n FROM quests WHERE user_id=$1 AND day=$2 AND source='daily'",
    [userId, day],
  )
  if (existing.rows[0].n >= DAILY_SLOTS) return
  const recent = (
    await query(
      "SELECT template FROM quests WHERE user_id=$1 AND source='daily' AND day >= $2 AND day < $3",
      [userId, addDays(day, -4), day],
    )
  ).rows.map((r) => r.template)
  for (const quest of dailyQuests({ userId, day, statXp: xp, recent })) {
    await query(
      `INSERT INTO quests(user_id,day,source,slot,template,params,title,stat,difficulty,xp)
       VALUES($1,$2,'daily',$3,$4,$5::jsonb,$6,$7,$8,$9)
       ON CONFLICT (user_id, day, slot) WHERE source = 'daily' DO NOTHING`,
      [
        userId,
        day,
        quest.slot,
        quest.template,
        JSON.stringify(quest.params),
        quest.title,
        quest.stat,
        quest.difficulty,
        quest.xp,
      ],
    )
  }
}

async function activity(userId, timezone, from) {
  const { rows } = await query(
    `WITH events AS (
      SELECT (completed_at AT TIME ZONE $2)::date AS day, CASE priority WHEN 'high' THEN 50 WHEN 'medium' THEN 25 ELSE 10 END AS xp, 'tasks' AS kind
        FROM tasks WHERE user_id=$1 AND completed AND completed_at IS NOT NULL AND completed_at >= $3::date - 1
      UNION ALL SELECT logged_at, 15, 'habits' FROM habit_logs WHERE user_id=$1 AND completed AND logged_at >= $3
      UNION ALL SELECT entry_date, 20, 'challenges' FROM challenge_entries WHERE user_id=$1 AND status='success' AND entry_date >= $3
      UNION ALL SELECT (mastered_at AT TIME ZONE $2)::date, 30, 'learning' FROM learning_nodes
        WHERE user_id=$1 AND status='mastered' AND mastered_at IS NOT NULL AND mastered_at >= $3::date - 1
      UNION ALL SELECT completed_day, xp, 'quests' FROM quests WHERE user_id=$1 AND completed_at IS NOT NULL AND completed_day >= $3
      UNION ALL SELECT day, ${DAILY_COMBO_XP}, 'combo' FROM quests WHERE user_id=$1 AND source='daily' AND day >= $3
        GROUP BY day HAVING COUNT(*) >= ${DAILY_SLOTS} AND COUNT(*) FILTER (WHERE completed_at IS NULL) = 0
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
  const timezone = await questTimezone(userId)
  const today = todayInZone(timezone)
  const before = await statXp(userId)
  await ensureDaily(userId, today, before.xp)
  const from = addDays(today, -(ACTIVITY_DAYS - 1))
  const [daily, custom, history, days, rerolls, all] = await Promise.all([
    query(
      `SELECT ${COLUMNS} FROM quests WHERE user_id=$1 AND day=$2 AND source='daily' ORDER BY slot`,
      [userId, today],
    ),
    query(
      `SELECT ${COLUMNS} FROM quests WHERE user_id=$1 AND source='custom' AND (completed_at IS NULL OR completed_day=$2) ORDER BY completed_at IS NOT NULL, created_at DESC LIMIT 100`,
      [userId, today],
    ),
    query(
      `SELECT ${COLUMNS} FROM quests WHERE user_id=$1 AND completed_at IS NOT NULL AND completed_day >= $2 ORDER BY completed_at DESC LIMIT 400`,
      [userId, from],
    ),
    activity(userId, timezone, from),
    query('SELECT rerolls FROM quest_days WHERE user_id=$1 AND day=$2', [userId, today]),
    query(
      `SELECT COUNT(*)::int AS done, COUNT(*) FILTER (WHERE source='custom')::int AS custom FROM quests WHERE user_id=$1 AND completed_at IS NOT NULL`,
      [userId],
    ),
  ])
  const { streak, best } = activityStreak(
    days.filter((d) => d.xp > 0).map((d) => d.day),
    today,
  )
  return {
    today,
    timezone,
    daily: daily.rows,
    rerolls_left: Math.max(0, REROLLS_PER_DAY - (rerolls.rows[0]?.rerolls || 0)),
    custom: custom.rows,
    stats: withLevels(before.xp),
    activity: days,
    history: history.rows,
    streak,
    best_streak: best,
    totals: { quests: all.rows[0].done, custom: all.rows[0].custom, combos: before.combos },
  }
}

async function ownQuest(db, userId, id, lock = false) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM quests WHERE id=$1 AND user_id=$2${lock ? ' FOR UPDATE' : ''}`,
    [id, userId],
  )
  if (!rows[0]) throw new ApiError(404, 'Quest not found.', 'NOT_FOUND')
  return rows[0]
}

/** Mark a quest done or not done. Daily quests only count on their own day. */
export async function setQuestDone(userId, id, done) {
  const today = todayInZone(await questTimezone(userId))
  const quest = await ownQuest({ query }, userId, id)
  if (quest.source === 'daily' && quest.day !== today)
    throw new ApiError(409, 'Daily quests can only be changed on their day.', 'QUEST_EXPIRED')
  const { rows } = await query(
    done
      ? `UPDATE quests SET completed_at=COALESCE(completed_at, NOW()), completed_day=COALESCE(completed_day, $3) WHERE id=$1 AND user_id=$2 RETURNING ${COLUMNS}`
      : `UPDATE quests SET completed_at=NULL, completed_day=NULL WHERE id=$1 AND user_id=$2 RETURNING ${COLUMNS}`,
    done ? [id, userId, today] : [id, userId],
  )
  return rows[0]
}

export async function createCustomQuest(userId, input) {
  const today = todayInZone(await questTimezone(userId))
  const count = await query(
    "SELECT COUNT(*)::int n FROM quests WHERE user_id=$1 AND source='custom' AND completed_at IS NULL",
    [userId],
  )
  if (count.rows[0].n >= 100)
    throw new ApiError(409, 'Finish or delete some quests first.', 'TOO_MANY_QUESTS')
  const { rows } = await query(
    `INSERT INTO quests(user_id,day,source,title,note,stat,difficulty,xp) VALUES($1,$2,'custom',$3,$4,$5,$6,$7) RETURNING ${COLUMNS}`,
    [userId, today, input.title, input.note, input.stat, input.difficulty, input.xp],
  )
  return rows[0]
}

export async function deleteCustomQuest(userId, id) {
  const quest = await ownQuest({ query }, userId, id)
  if (quest.source !== 'custom')
    throw new ApiError(409, 'Daily quests cannot be deleted; reroll one instead.', 'QUEST_DAILY')
  await query('DELETE FROM quests WHERE id=$1 AND user_id=$2', [id, userId])
}

/** Swap one of today's daily quests for another. Once a day, and not after it is done. */
export async function rerollDailyQuest(userId, id) {
  const timezone = await questTimezone(userId)
  const today = todayInZone(timezone)
  return transaction(async (client) => {
    const quest = await ownQuest(client, userId, id, true)
    if (quest.source !== 'daily' || quest.day !== today)
      throw new ApiError(409, "Only today's daily quests can be rerolled.", 'QUEST_EXPIRED')
    if (quest.done) throw new ApiError(409, 'This quest is already done.', 'QUEST_DONE')
    await client.query(
      'INSERT INTO quest_days(user_id,day) VALUES($1,$2) ON CONFLICT (user_id, day) DO NOTHING',
      [userId, today],
    )
    const used = (
      await client.query('SELECT rerolls FROM quest_days WHERE user_id=$1 AND day=$2 FOR UPDATE', [
        userId,
        today,
      ])
    ).rows[0].rerolls
    if (used >= REROLLS_PER_DAY) throw new ApiError(409, 'No rerolls left today.', 'NO_REROLLS')
    const others = (
      await client.query(
        "SELECT template,stat FROM quests WHERE user_id=$1 AND day=$2 AND source='daily' AND id<>$3",
        [userId, today, id],
      )
    ).rows
    const recent = (
      await client.query(
        "SELECT template FROM quests WHERE user_id=$1 AND source='daily' AND day >= $2 AND day < $3",
        [userId, addDays(today, -4), today],
      )
    ).rows.map((r) => r.template)
    const next = rerollQuest({
      userId,
      day: today,
      slot: quest.slot,
      attempt: used,
      current: quest,
      others,
      recent,
    })
    const { rows } = await client.query(
      `UPDATE quests SET template=$3, params=$4::jsonb, title=$5, stat=$6, difficulty=$7, xp=$8 WHERE id=$1 AND user_id=$2 RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        next.template,
        JSON.stringify(next.params),
        next.title,
        next.stat,
        next.difficulty,
        next.xp,
      ],
    )
    await client.query('UPDATE quest_days SET rerolls=rerolls+1 WHERE user_id=$1 AND day=$2', [
      userId,
      today,
    ])
    return rows[0]
  })
}
