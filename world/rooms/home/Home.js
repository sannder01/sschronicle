'use client'
// The study in the tower: the day in one look. The circle on the floor is the clock of the day, the nearest
// things to do hang as scrolls, habits are candles, every thing around leads to its place.
import { useEffect, useMemo, useRef, useState } from 'react'
import { displayDate, weekday } from '@/lib/dates'
import { useData } from '../../data/store'
import { useDay } from '../../data/day'
import { useHabits } from '../../data/habits'
import { useSky } from '../../data/sky'
import { useTasks } from '../../data/tasks'
import { clock, count, DAYS_LONG, span } from '../../data/words'
import { callSpell } from '../../ui/Hud'
import { Flames, Hot, Light, Motes, Plate, Room, Spot, useRoom } from '../../ui/scene'
import { useBed } from '../../ui/sound'
import { Prop, useTall } from '../../ui/things'
import { useNow, useWorld } from '../../ui/World'
import { Candles } from './Candles'
import { Dial } from './Dial'
import { DayRing, FLOOR } from './ring'
import { Scrolls } from './Scrolls'
import './home.css'

const SHOTS = {
  room: { focus: 0.95, phone: { rect: [218, 0, 872, 1512], fit: 'cover', look: true, frames: [545, 1344, 2262] } },
}
const WINDOWS = [[627, 212, 934, 872], [1188, 188, 1500, 872], [1745, 212, 2075, 872]]
const LANTERNS = [[1011, 312], [1685, 312]]
// the iron stand: [x, y] of every wick, the top one first
const STAND = [[2319, 657], [2271, 724], [2341, 732], [2367, 724], [2238, 792], [2286, 792], [2357, 794], [2401, 794]]
const SKIES = { night: 'home_night', dusk: 'home_dusk', dawn: 'home_dawn' }
const LANDS = { winter: 'home_day', spring: 'home_spring', summer: 'home_summer', autumn: 'home_autumn' }
const AIR = { winter: ['snow', { count: 90 }], spring: ['petals', { count: 14 }], autumn: ['leaves', { count: 12 }] }

export default function Home() {
  const sky = useSky()
  const picture = SKIES[sky.time] ?? LANDS[sky.season]
  useBed(sky.dark ? 'towerNight' : 'tower')
  return (
    <Room shots={SHOTS} light={[0.5, 0.35]} className={`home time-${sky.time}`}>
      <Plate name="home_day" variant={picture} ms={2600}>
        <Air sky={sky} />
        <Study sky={sky} />
      </Plate>
    </Room>
  )
}

function Air({ sky }) {
  const air = AIR[sky.season]
  const glow = { night: 1, dusk: 0.75, dawn: 0.6, day: 0 }[sky.time]
  return (
    <>
      <Motes kind="dust" box={[500, 200, 2200, 1200]} near={[0.9, 1.7]} power={sky.dark ? 0.25 : 0.5} />
      {air && WINDOWS.map((box) => <Motes key={box[0]} kind={air[0]} box={box} near={[0.42, 0.5]} {...air[1]} />)}
      {sky.season === 'summer' && sky.dark && <Motes kind="fireflies" box={[640, 600, 2060, 880]} near={[0.42, 0.5]} />}
      {LANTERNS.map((at) => (
        <Light key={at[0]} at={at} kind="candle" color={[1, 0.62, 0.26]} reach={620} power={0.12 + glow * 0.5} />
      ))}
      <Flames list={STAND.map((at, i) => ({ at, size: i ? [15, 34] : [19, 44] }))} heats={STAND.map((_, i) => (i && !glow ? 0 : 1))} halo={2.2} lift={0.09} />
      <Flames list={[{ at: [1670, 520], size: [22, 48], near: 1.12 }]} heat={0.85} halo={2} tint="fire" />
      <Light at={[1670, 520]} kind="fire" color={[1, 0.56, 0.22]} reach={460} power={0.22 + glow * 0.45} near={1.12} />
      <Light at={[2319, 700]} kind="candle" color={[1, 0.6, 0.26]} reach={760} power={0.2 + glow * 0.55} />
      <Light at={[2012, 590]} kind="magic" color={[0.35, 0.7, 1]} reach={360} power={0.3 + glow * 0.4} />
    </>
  )
}

function Study({ sky }) {
  const { t, today, lang, profile } = useWorld()
  const { minutes } = useNow()
  const tall = useTall()
  const tasks = useTasks()
  const habits = useHabits()
  const day = useDay(today, tasks.list)
  const { data: hub } = useData('/api/hub', { stale: 30000 })
  const [raised, setRaised] = useState(false)

  const now = useMemo(() => habits.list.filter((h) => h.scheduled_today), [habits.list])
  const done = now.filter((h) => h.done_today).length
  const words = useMemo(() => {
    const { diary, notes, learning, reviews, tasks: work, challenges, experiments } = hub ?? {}
    const due = (reviews ?? []).reduce((sum, r) => sum + r.due, 0)
    const expTotal = experiments ? (experiments.published ?? 0) + (experiments.drafts ?? 0) : 0
    return {
      diary: diary && (diary.today_written ? t('Сегодня уже записано', 'Today is written') : t('Сегодняшняя страница пуста', 'Today’s page is empty')),
      notes: notes?.last ? `«${notes.last.title || t('Без названия', 'Untitled')}»` : notes?.count ? count(notes.count, t, ['заметка', 'заметки', 'заметок'], ['note', 'notes']) : '',
      note: notes?.last?.id,
      learning: due ? t(`Повторить ${count(due, t, ['карточку', 'карточки', 'карточек'], ['card', 'cards'])}`, `${due} to review`) : learning?.topics ? t(`Освоено ${learning.mastered} из ${learning.topics}`, `Mastered ${learning.mastered} of ${learning.topics}`) : '',
      progress: profile?.stats && `${profile.stats.xp.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')} XP`,
      habits: now.length ? t(`Сегодня ${done} из ${now.length}`, `Today ${done} of ${now.length}`) : '',
      calendar: work?.overdue > 0 ? t(`Просрочено ${work.overdue}`, `${work.overdue} overdue`) : '',
      challenges: challenges?.active ? t(`Активных: ${challenges.active}`, `${challenges.active} active`) : t('Лабиринт дней', 'Labyrinth of days'),
      lab: experiments?.last ? `«${experiments.last.title || t('Черновик', 'Draft')}»` : expTotal ? count(expTotal, t, ['опыт', 'опыта', 'опытов'], ['experiment', 'experiments']) : t('Алхимическая лаборатория', 'Alchemy lab'),
    }
  }, [hub, profile, t, lang, now.length, done])

  return (
    <>
      <DayRing list={day.list} sparks={day.sparks} minutes={minutes} power={now.length ? done / now.length : 0} all={now.length > 0 && done === now.length} light={{ day: 1.05, night: 1.35, dusk: 1.25, dawn: 1.15 }[sky.time]} />
      <Light at={[1344, 1180]} near={1.6} kind="magic" color={[0.3, 0.6, 1]} reach={820} power={0.12 + (sky.dark ? 0.3 : 0)} />
      <Date day={today} />
      <Hot label={t('Круг дня', 'The circle of the day')} hint={t('Весь день по часам', 'The whole day by the clock')} quad={FLOOR} onPress={() => setRaised(true)} color={[0.4, 0.7, 1]} glow={[1344, 1220]} reach={700} power={0.35} ribbon={false} className="home-dais" />
      <Now day={day} tall={tall} />
      <Candles habits={habits} tall={tall} />
      <Scrolls tasks={tasks} tall={tall} />

      <Hot label={t('Обучение', 'Learning')} hint={words.learning} rect={[300, 820, 640, 1140]} glow={[450, 900]} href="/app/learning" ribbon="top" />
      <Hot label={t('Привычки', 'Habits')} hint={words.habits} rect={[1150, 740, 1310, 900]} glow={[1230, 820]} href="/app/habits" color={[0.7, 1, 0.55]} />
      <Hot label={t('Мозг', 'Brain')} hint={t('Кристаллы памяти ИИ', 'AI memory crystals')} at={[1430, 872]} size={[64, 138]} near={0.9} href="/app/brain" color={[0.48, 0.84, 1]} ribbon="top" className="home-prop home-crystal">
        <Prop name="crystal-3" />
      </Hot>
      <Hot label={t('Календарь', 'Calendar')} hint={words.calendar} rect={[925, 890, 1072, 1062]} href="/app/calendar" />
      <Hot label={t('Заметки', 'Notes')} hint={words.notes} rect={[1630, 890, 1870, 1062]} href={words.note ? `/app/notes?folder=all&note=${words.note}` : '/app/notes'} />
      <Hot label={t('Челленджи', 'Challenges')} hint={words.challenges} at={[1670, 695]} size={[64, 184]} near={1.1} href="/app/challenges" color={[1, 0.62, 0.25]} ribbon="top" className="home-prop">
        <Prop name="torch" />
      </Hot>
      <Hot label={t('Эксперименты', 'Experiments')} hint={words.lab} at={[1862, 874]} size={[82, 128]} near={0.9} href="/app/lab" color={[0.4, 0.78, 1]} ribbon="top" className="home-prop home-flask">
        <Prop name="flask-blue" />
      </Hot>
      <Hot label={t('Все места', 'All places')} hint={t('Холм порталов', 'Hill of portals')} rect={[1360, 540, 1494, 770]} href="/app/portals" color={[0.7, 0.85, 1]} />
      <Hot label={t('Заклинание', 'Spell')} hint={t('Добавить или найти', 'Add or find')} rect={[1950, 550, 2075, 1085]} glow={[2012, 590]} onPress={callSpell} color={[0.45, 0.8, 1]} power={1.1} ribbon="top" />
      <Hot label={t('Офис', 'Office')} hint={t('Мастерская големов', 'Golem workshop')} at={[2148, 956]} size={[96, 108]} near={1.48} href="/app/office" color={[1, 0.78, 0.42]} ribbon="top" className="home-prop">
        <Prop name="stone-stand" />
      </Hot>
      <Hot label={t('Кабинет', 'Profile')} hint={t('Настройки и старая версия', 'Settings and old version')} at={[2206, 515]} size={[118, 204]} near={1.14} href="/app/profile" color={[1, 0.85, 0.56]} ribbon="top" className="home-prop home-mirror">
        <Prop name="mirror" />
      </Hot>
      <Hot label={t('Фокус', 'Focus')} hint={t('Одно дело за раз', 'One thing at a time')} rect={[2205, 600, 2338, 915]} glow={[2319, 690]} href="/app/focus" ribbon="top" />
      <Hot label={t('Прогресс', 'Progress')} hint={words.progress} rect={[2345, 160, 2606, 860]} glow={[2450, 420]} reach={520} href="/app/progress" ribbon={false} className="home-tapestry" />
      <Hot label={t('Дневник', 'Diary')} hint={words.diary} at={[2320, 1046]} size={[228, 194]} near={1.62} href={`/app/diary?day=${today}`} ribbon="top" className="home-diary">
        <Prop name="diary-lying" />
      </Hot>
      <Hot label={t('Доска', 'Board')} hint={t('Карта связей', 'Map of links')} at={[2165, 1135]} size={[170, 102]} near={1.68} href="/app/board" ribbon="top" className="home-prop">
        <Prop name="map-roll" />
      </Hot>
      {raised && <Dial day={day} onClose={() => setRaised(false)} />}
      <Owl />
    </>
  )
}

/** The date is carved into the stones over the middle window. */
function Date({ day }) {
  const { t, lang } = useWorld()
  const left = t(...DAYS_LONG[weekday(day)])
  const right = displayDate(day, lang, { day: 'numeric', month: 'long' })
  const size = (text) => Math.min(43, 392 / text.length)
  return (
    <Spot as="time" dateTime={day} rect={[1090, 76, 1598, 400]} className="home-date" aria-label={`${left}, ${right}`}>
      <svg viewBox="1090 76 508 324" aria-hidden="true">
        <path id="arch-left" d="M1119 392C1128 300 1190 196 1338 118" />
        <path id="arch-right" d="M1350 118C1498 196 1560 300 1569 392" />
        {['shade', 'stone'].map((layer) => (
          <g key={layer} className={layer} textAnchor="middle">
            <text fontSize={size(left)}>
              <textPath href="#arch-left" startOffset="50%">
                {left}
              </textPath>
            </text>
            <text fontSize={size(right)}>
              <textPath href="#arch-right" startOffset="50%">
                {right}
              </textPath>
            </text>
          </g>
        ))}
      </svg>
    </Spot>
  )
}

/** What is going on now and what comes next: words of light over the circle. */
function Now({ day, tall }) {
  const { t, user } = useWorld()
  const hour = Math.floor(day.minutes / 60)
  const hello = hour < 5 ? t('Доброй ночи', 'Good night') : hour < 12 ? t('Доброе утро', 'Good morning') : hour < 18 ? t('Добрый день', 'Good afternoon') : t('Добрый вечер', 'Good evening')
  const name = user?.name?.trim().split(/\s+/)[0]
  const { now, next } = day
  const [title, about, then] = !day.ready
    ? ['', '', '']
    : now
      ? [now.title, [`${t('До', 'Until')} ${clock(now.end)}`, `${t('ещё', 'left')} ${span(now.end - day.minutes, t)}`, now.room].filter(Boolean).join(', '), next && `${t('Дальше', 'Next')} ${clock(next.start)} ${next.title}`]
      : next
        ? [`${t('Свободно до', 'Free until')} ${clock(next.start)}`, `${t('Дальше', 'Next')} ${[next.title, next.room].filter(Boolean).join(', ')}`]
        : day.list.length
          ? [t('На сегодня всё', 'That is all for today'), t('В расписании больше ничего нет', 'Nothing else on the schedule')]
          : [t('Свободный день', 'A free day'), t('В расписании на сегодня пусто', 'Nothing on the schedule today')]
  return (
    <Spot at={tall ? [545, 885] : [1344, 1048]} near={1.45} className="home-now">
      <p>
        {hello}
        {name ? `, ${name}` : ''}
      </p>
      <div aria-live="polite" data-ready={day.ready}>
        <h1>{title}</h1>
        <p>{about}</p>
        {then && <p className="home-then">{then}</p>}
      </div>
    </Spot>
  )
}

/** After a minute and a half of silence an owl comes to sit on the desk, and flies away when somebody wakes up. */
function Owl() {
  const { room } = useRoom()
  const [here, setHere] = useState(false)
  const timer = useRef(0)
  useEffect(() => {
    if (document.documentElement.dataset.motion === 'off') return
    const wait = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => !document.hidden && !document.querySelector('dialog[open]') && setHere(true), 90000)
    }
    const wake = () => {
      setHere(false)
      wait()
    }
    wait()
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    return () => {
      clearTimeout(timer.current)
      events.forEach((e) => window.removeEventListener(e, wake))
    }
  }, [room])
  return (
    <Spot at={[2180, 985]} size={[150, 190]} near={1.6} className="owl" data-here={here} aria-hidden="true">
      <Prop name="owl-sit" />
    </Spot>
  )
}
