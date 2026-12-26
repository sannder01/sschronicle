import { addDays, daysBetween, weekday } from '@/lib/dates'
import { isOverdueTask, isTodayTask } from '@/lib/today'

const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** The summary of a day, counted from the same invented records the places show. */
export default function hub({ db, serve, today }) {
  serve({
    'GET /api/hub': () => {
      const day = today()
      db.deal()
      const open = db.tasks.filter((t) => !t.completed)
      const now = new Date().getHours() * 60 + new Date().getMinutes()
      const week = db.week.filter((e) => e.weekday === weekday(day) + 1).sort((a, b) => a.start_min - b.start_min)
      const done = db.weekDone.filter((d) => d.day === day)
      const next = week.find((e) => e.start_min > now)
      const habits = db.habitList()
      const planned = habits.filter((h) => h.scheduled_today)
      const notes = (db.notes ?? []).filter((n) => !n.deleted_at).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      const pages = Object.keys(db.diary ?? {}).sort()
      const lab = [...(db.experiments ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      const maps = (db.maps ?? []).filter((m) => !m.archived_at)
      const nodes = (db.nodes ?? []).filter((n) => maps.some((m) => m.id === n.map_id))
      return {
        today: day,
        tasks: {
          open: open.length,
          due_today: open.filter((t) => t.due_date === day).length,
          overdue: open.filter((t) => isOverdueTask(t, day)).length,
          done_today: db.tasks.filter((t) => t.completed_at?.slice(0, 10) === day).length,
          today_open: open.filter((t) => isTodayTask(t, day)).length,
          recent: open.filter((t) => t.quest_slot == null && !isOverdueTask(t, day)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
            .map((t) => ({ id: t.id, title: t.title, priority: t.priority, due_date: t.due_date, today: isTodayTask(t, day) })),
        },
        habits: { total: habits.length, scheduled_today: planned.length, done_today: planned.filter((h) => h.done_today).length, list: planned.map((h) => ({ id: h.id, name: h.name, color: h.color, done: h.done_today })) },
        challenges: { active: db.challenges?.filter((c) => !c.archived_at && c.current && daysBetween(c.current.start_date, day) < c.current.duration).length ?? 2 },
        schedule: {
          today_total: week.filter((e) => e.checkable).length, today_done: done.length, classes_left: week.filter((e) => e.kind === 'study' && e.end_min > now).length,
          next: next ? { title: next.title, start_time: clock(next.start_min), end_time: clock(next.end_min) } : null,
        },
        learning: { maps: maps.length || 2, topics: nodes.length || 40, mastered: nodes.length ? nodes.filter((n) => n.status === 'mastered').length : 12 },
        notes: { count: notes.length, last: notes[0] ? { id: notes[0].id, title: notes[0].title, updated_at: notes[0].updated_at } : null },
        diary: { entries: pages.length, last_day: pages.at(-1) ?? null, today_written: pages.includes(day) },
        experiments: { published: lab.filter((e) => e.status === 'published').length || 1, drafts: lab.filter((e) => e.status === 'draft').length || 2, last: lab[0] ? { id: lab[0].id, title: lab[0].title, status: lab[0].status, updated_at: lab[0].updated_at } : null },
        reviews: [{ id: 1, title: 'Оптика', due: 7, days_left: daysBetween(day, addDays(day, 5)) }],
      }
    },
  })
}
