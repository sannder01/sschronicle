'use client'
// The hill of portals: every place of Chronicle stands as a carved stone arch on the meadow,
// with a live preview of the destination glowing inside.
import { PLACES } from '../../data/places'
import { useSky } from '../../data/sky'
import { useWaiting } from '../../ui/Hud'
import { useRouter } from '../../ui/router'
import { Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Prop, useTall } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './portals.css'

const SHOTS = {
  hill: {
    focus: 0.95,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [640, 1344, 2048] },
  },
}
const ART_OF = {
  home: 'home_day',
  tasks: 'tasks_board',
  habits: 'habits_greenhouse',
  challenges: 'challenges_hall',
  schedule: 'schedule_day',
  calendar: 'calendar_observatory',
  board: 'map_table',
  learning: 'learning_hall',
  notes: 'notes_archive_wide',
  diary: 'diary_room',
  lab: 'lab_room',
  brain: 'brain_cave',
  office: 'office_workshop',
  progress: 'progress_hall',
  profile: 'profile_attic',
  focus: 'focus_cell',
}

export default function Portals() {
  const sky = useSky()
  useBed('hill')
  return (
    <Room shots={SHOTS} light={[0.5, 0.35]} className={`hill time-${sky.time}`}>
      <Plate name="portals_hill" variant={sky.dark ? 'portals_night' : 'portals_hill'} ms={2400}>
        <Motes kind={sky.dark ? 'fireflies' : 'petals'} box={[200, 100, 2480, 1380]} near={[0.7, 1.3]} power={0.55} />
        <Light at={[1344, 520]} kind="magic" color={sky.dark ? [0.55, 0.8, 1] : [1, 0.92, 0.72]} reach={1600} power={0.4} />
        <Hill />
      </Plate>
    </Room>
  )
}

function Hill() {
  const { t } = useWorld()
  const tall = useTall()
  const router = useRouter()
  const waiting = useWaiting()
  const list = PLACES.filter((p) => p.key !== 'portals')

  return (
    <>
      <Spot at={[1344, tall ? 165 : 135]} near={0.9} className="hill-banner">
        <h1>{t('Холм порталов', 'Hill of portals')}</h1>
        <p>{t('За каждой аркой живёт своё место Chronicle', 'Behind every stone arch lives a place of Chronicle')}</p>
      </Spot>

      <Spot rect={tall ? [1028, 240, 1660, 1345] : [240, 240, 2448, 1410]} near={1.06} className="hill-grid-spot" as="nav" aria-label={t('Все разделы мира', 'All places of the world')}>
        <div className="hill-grid">
          {list.map((place) => {
            const art = ART_OF[place.key] ?? 'home_day'
            const badge = waiting[place.key]
            return (
              <a
                key={place.key}
                href={router.href(place.path)}
                className="portal-card"
                onClick={() => sound.play('whoosh')}
              >
                <span className="portal-window">
                  {/* eslint-disable-next-line @next/next/no-img-element -- baked avif plate thumbnails */}
                  <img src={`/world/art/${art}-s.avif`} alt="" className="portal-art" loading="lazy" decoding="async" />
                  <Prop name="arch" className="portal-arch" />
                  {badge > 0 && <small className="portal-badge">{badge > 99 ? '99+' : badge}</small>}
                </span>
                <span className="portal-caption">
                  <b>{t(...place.name)}</b>
                  <em>{t(...place.place)}</em>
                </span>
              </a>
            )
          })}
        </div>
      </Spot>
    </>
  )
}
