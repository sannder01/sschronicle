'use client'
// A room with a hearth on a winter evening. The diary lies on the table; it is opened and written in.
import { useEffect, useRef, useState } from 'react'
import { validDate } from '@/lib/dates'
import { useSky } from '../../data/sky'
import { useRouter } from '../../ui/router'
import { Flow, Hot, Light, Motes, Plate, Room, useRoom } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Prop } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { Book } from './Book'
import { Pages } from './Pages'
import './diary.css'

const SHOTS = {
  room: { phone: { rect: [1690, 0, 2344, 1512], fit: 'cover', look: true, frames: [640, 1344, 2017] } },
  desk: { plate: 'desk', rect: [0, 0, 2500, 1512], fit: 'cover', look: false, lean: 0, focus: 1, soft: 1.2, dim: 0.86, close: true, ms: 900, door: { main: [1650, 990, 2330, 1420] } },
}
const FIRE = [[652, 1066], [648, 950], [592, 930], [588, 880], [622, 822], [660, 804], [702, 830], [752, 900], [756, 1040], [748, 1066]]

function Hearth() {
  const [shelf, setShelf] = useState(false)
  const { season } = useSky()
  const { t, today } = useWorld()
  const router = useRouter()
  return (
    <>
      <Flow poly={FIRE} burn={0.8} soft={34} />
      <Light at={[745, 1000]} kind="fire" color={[1, 0.55, 0.2]} reach={1100} power={0.8} />
      <Motes kind="embers" box={[620, 700, 880, 1080]} near={[1, 1.2]} />
      <Motes kind={season === 'winter' ? 'snow' : 'leaves'} box={[2050, 340, 2410, 890]} near={[0.5, 0.55]} />
      <Motes kind="dust" box={[300, 200, 2400, 1300]} near={[0.9, 1.7]} />
      <Hot
        label={t('Мои страницы', 'My pages')}
        hint={t('Все записи по месяцам', 'Every entry, month by month')}
        rect={[1093, 330, 1690, 1110]}
        ribbon="top"
        onPress={() => {
          sound.play('drawer')
          setShelf(true)
        }}
      />
      {shelf && <Pages day={today} onClose={() => setShelf(false)} />}
      <Hot
        label={t('Дневник', 'Diary')}
        hint={t('Открыть сегодняшнюю страницу', 'Open today’s page')}
        at={[1985, 1412]}
        size={[530, 452]}
        ribbon="top"
        glow={[1985, 1200]}
        className="diary-closed"
        onPress={() => {
          sound.play('book')
          router.go(`/app/diary?day=${today}`)
        }}
      >
        <Prop name="diary-lying" />
      </Hot>
    </>
  )
}

function Table() {
  return (
    <>
      <Flow poly={[[194, 176], [214, 170], [240, 206], [254, 252], [250, 286], [218, 284], [204, 240]]} burn={0.26} soft={16} />
      <Light at={[226, 236]} kind="candle" color={[1, 0.66, 0.32]} reach={900} power={0.5} near={1.6} />
    </>
  )
}

function Scene() {
  const { params } = useRouter()
  const { today } = useWorld()
  const { go, shot } = useRoom()
  const asked = params.get('day')
  const day = asked === null ? null : validDate(asked) && !asked.startsWith('0000') ? asked : today
  const last = useRef(day)
  if (day) last.current = day
  useBed('hearth')
  useEffect(() => {
    if (day && shot !== 'desk') go('desk')
  }, [day, shot, go])
  return (
    <>
      <Plate name="diary_room">
        <Hearth />
      </Plate>
      <Plate id="desk" name="desk_oak">
        <Table />
        <Book day={day} onClosed={() => go('room')} />
      </Plate>
    </>
  )
}

export default function Diary() {
  const { params } = useRouter()
  return (
    <Room shots={SHOTS} start={params.has('day') ? 'desk' : 'room'} light={[0.28, 0.6]}>
      <Scene />
    </Room>
  )
}
