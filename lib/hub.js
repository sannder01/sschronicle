import { query } from './db.js'
import { todayInZone, weekday } from './dates.js'

export function formatHubSummary({
  today,
  tasks,
  taskList,
  habits,
  habitList,
  challenges,
  schedule,
  learning,
  notes,
  diary,
  experiments,
  scheduleNext,
}) {
  return {
    today,
    tasks: tasks && {
      open: tasks.open,
      due_today: tasks.due_today,
      overdue: tasks.overdue,
      done_today: tasks.done_today,
      // what is left for today, late ones included: Home cheers when the last of them is done
      today_open: tasks.today_open ?? 0,
      // the newest open tasks that are not late, to tick from Home
      recent: (taskList || []).map((task) => ({
        id: task.id,
        title: task.title,
        priority: task.priority,
        due_date: task.due_date,
        today: Boolean(task.today),
      })),
    },
    habits: habits && {
      total: habits.total,
      scheduled_today: habits.scheduled_today,
      done_today: habits.done_today,
      // today's habits with their marks, to tick off from Home
      list: (habitList || []).map((habit) => ({
        id: habit.id,
        name: habit.name,
        done: habit.done,
      })),
    },
    challenges: challenges && { active: challenges.active },
    schedule: schedule && {
      today_total: schedule.total,
      today_done: schedule.done,
      next: scheduleNext && {
        title: scheduleNext.title,
        start_time: `${String(Math.floor(scheduleNext.start_min / 60)).padStart(2, '0')}:${String(scheduleNext.start_min % 60).padStart(2, '0')}`,
        end_time:
          scheduleNext.end_min == null
            ? null
            : `${String(Math.floor(scheduleNext.end_min / 60)).padStart(2, '0')}:${String(scheduleNext.end_min % 60).padStart(2, '0')}`,
      },
    },
    learning: learning && {
      maps: learning.maps,
      topics: learning.topics,
      mastered: learning.mastered,
    },
    notes: notes && { count: notes.count, last: notes.last },
    diary: diary && {
      entries: diary.entries,
      last_day: diary.last_day,
      today_written: diary.today_written ?? false,
    },
    experiments: experiments && {
      published: experiments.published,
      drafts: experiments.drafts,
      last: experiments.last,
    },
  }
}

export async function hubSummary(userId) {
  let zone = 'UTC'
  try {
    const { rows } = await query(
      "SELECT COALESCE(settings->>'timezone','UTC') AS timezone FROM users WHERE id=$1",
      [userId],
    )
    zone = rows[0]?.timezone || 'UTC'
  } catch (e) {
    console.error('[HUB]', e?.code || 'Error')
  }
  let today
  try {
    today = todayInZone(zone)
  } catch {
    zone = 'UTC'
    today = todayInZone(zone)
  }
  const run = async (key, sql, params = [userId]) => {
    try {
      return (await query(sql, params)).rows[0]
    } catch (e) {
      console.error('[HUB:' + key + ']', e?.code || 'Error')
      return null
    }
  }
  const runAll = async (key, sql, params) => {
    try {
      return (await query(sql, params)).rows
    } catch (e) {
      console.error('[HUB:' + key + ']', e?.code || 'Error')
      return null
    }
  }
  const localNow = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
  const wd = weekday(today) + 1
  const scheduledToday = `(frequency<>'custom' OR days IS NULL OR jsonb_array_length(days)=0 OR days @> jsonb_build_array($2::int))`
  const [
    tasks,
    habits,
    challenges,
    schedule,
    learning,
    notes,
    diary,
    experiments,
    taskList,
    habitList,
  ] = await Promise.all([
    run(
      'tasks',
      `SELECT COUNT(*) FILTER(WHERE NOT completed)::int open,COUNT(*) FILTER(WHERE NOT completed AND due_date=$2)::int due_today,COUNT(*) FILTER(WHERE NOT completed AND due_date<$2)::int overdue,COUNT(*) FILTER(WHERE NOT completed AND (due_date<=$2 OR plan_date<=$2))::int today_open,COUNT(*) FILTER(WHERE completed AND (completed_at AT TIME ZONE $3)::date=$2)::int done_today FROM tasks WHERE user_id=$1`,
      [userId, today, zone],
    ),
    run(
      'habits',
      `SELECT COUNT(*)::int total,COUNT(*) FILTER(WHERE frequency<>'custom' OR days IS NULL OR jsonb_array_length(days)=0 OR days @> jsonb_build_array($2::int))::int scheduled_today,COUNT(*) FILTER(WHERE (frequency<>'custom' OR days IS NULL OR jsonb_array_length(days)=0 OR days @> jsonb_build_array($2::int)) AND EXISTS(SELECT 1 FROM habit_logs l WHERE l.habit_id=h.id AND l.logged_at=$3 AND l.completed))::int done_today FROM habits h WHERE user_id=$1`,
      [userId, weekday(today), today],
    ),
    run(
      'challenges',
      `SELECT COUNT(DISTINCT c.id)::int active FROM challenge_attempts a JOIN challenges c ON c.id=a.challenge_id WHERE a.user_id=$1 AND c.archived_at IS NULL AND a.start_date<=$2 AND a.start_date+a.duration>$2`,
      [userId, today],
    ),
    run(
      'schedule',
      `SELECT COUNT(*) FILTER(WHERE e.checkable)::int total,COUNT(*) FILTER(WHERE e.checkable AND d.entry_id IS NOT NULL)::int done,MIN(e.start_min) FILTER(WHERE e.start_min>$3)::int next_start FROM timetable_entries e LEFT JOIN timetable_done d ON d.entry_id=e.id AND d.day=$2 WHERE e.user_id=$1 AND e.weekday=$4`,
      [userId, today, Number(localNow.slice(0, 2)) * 60 + Number(localNow.slice(3)), wd],
    ),
    run(
      'learning',
      `SELECT COUNT(DISTINCT m.id) FILTER(WHERE m.archived_at IS NULL)::int maps,COUNT(n.id) FILTER(WHERE m.archived_at IS NULL)::int topics,COUNT(n.id) FILTER(WHERE m.archived_at IS NULL AND n.status='mastered')::int mastered FROM learning_maps m LEFT JOIN learning_nodes n ON n.map_id=m.id AND n.user_id=$1 WHERE m.user_id=$1`,
      [userId],
    ),
    run(
      'notes',
      `SELECT COUNT(*)::int count,(SELECT json_build_object('id',id,'title',title,'updated_at',updated_at) FROM notes WHERE user_id=$1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1) last FROM notes WHERE user_id=$1 AND deleted_at IS NULL`,
    ),
    run(
      'diary',
      `SELECT COUNT(*)::int entries,MAX(entry_date)::text last_day,BOOL_OR(entry_date=$2)::boolean today_written FROM diary_entries WHERE user_id=$1`,
      [userId, today],
    ),
    run(
      'experiments',
      `SELECT COUNT(*) FILTER(WHERE status='published')::int published,COUNT(*) FILTER(WHERE status='draft')::int drafts,(SELECT json_build_object('id',id,'title',title,'status',status,'updated_at',updated_at) FROM experiments WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 1) last FROM experiments WHERE user_id=$1`,
    ),
    runAll(
      'task_list',
      `SELECT id,title,priority,due_date::text due_date,COALESCE(due_date<=$2 OR plan_date<=$2,false) today FROM tasks
         WHERE user_id=$1 AND NOT completed AND quest_day IS NULL AND (due_date IS NULL OR due_date>=$2)
         ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 5`,
      [userId, today],
    ),
    runAll(
      'habit_list',
      `SELECT h.id,h.name,EXISTS(SELECT 1 FROM habit_logs l WHERE l.habit_id=h.id AND l.logged_at=$3 AND l.completed) done FROM habits h
         WHERE user_id=$1 AND ${scheduledToday} AND (h.start_date IS NULL OR h.start_date<=$3) ORDER BY h.sort_order,h.id LIMIT 8`,
      [userId, weekday(today), today],
    ),
  ])
  const scheduleNext =
    schedule?.next_start == null
      ? null
      : await run(
          'schedule_next',
          `SELECT title,start_min,end_min FROM timetable_entries WHERE user_id=$1 AND weekday=$2 AND start_min=$3 ORDER BY id LIMIT 1`,
          [userId, wd, schedule.next_start],
        )
  return formatHubSummary({
    today,
    tasks,
    taskList,
    habits,
    habitList,
    challenges,
    schedule,
    learning,
    notes,
    diary,
    experiments,
    scheduleNext,
  })
}
