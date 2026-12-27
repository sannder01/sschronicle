'use client'
// The academy gate at dawn: the bronze seal on the doors is the Google sign-in.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { signIn } from 'next-auth/react'
import { Circle } from '../../ui/Magic'
import { FrameContext, Hot, Light, Motes, Plate, Room, Spot, StageContext } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Icon } from '../../ui/things'
import { Stage } from '../../engine/stage'
import { Router } from '../../ui/router'
import '../../ui/world.css'
import '../../ui/things.css'
import './gate.css'

const SHOTS = {
  gate: {
    focus: 0.96,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [1017, 1344, 1671] },
  },
}
const NEXT_OK = /^\/oauth\/authorize\?[^\\]*$/

export default function Gate({ next = '', error = '' }) {
  const safeNext = NEXT_OK.test(next) ? next : '/app'
  return (
    <StandaloneCanvas from="/auth">
      <Room shots={SHOTS} light={[0.5, 0.56]} className="gate">
        <Plate name="gate_dawn">
          <Motes kind="dust" box={[250, 120, 2440, 1420]} near={[0.7, 1.3]} power={0.5} />
          <Motes kind="petals" box={[250, 80, 2440, 1380]} near={[0.8, 1.2]} count={14} />
          <Light at={[1344, 988]} kind="magic" color={[1, 0.85, 0.52]} reach={980} power={0.62} />
          <GateInner callbackUrl={safeNext} authError={error} />
        </Plate>
      </Room>
    </StandaloneCanvas>
  )
}

function GateInner({ callbackUrl, authError }) {
  const [opening, setOpening] = useState(false)
  const [localError, setLocalError] = useState('')
  useBed('hill')

  const message =
    localError ||
    (authError === 'OAuthAccountNotLinked'
      ? 'Этот адрес уже связан с другим способом входа, войдите через исходный Google-аккаунт.'
      : authError
        ? 'Вход не завершён, проверьте Google-аккаунт и попробуйте снова.'
        : '')

  const enter = async () => {
    if (opening) return
    setOpening(true)
    setLocalError('')
    sound.play('whoosh')
    try {
      await signIn('google', { callbackUrl })
    } catch {
      setLocalError('Не удалось открыть вход через Google, попробуйте ещё раз.')
      setOpening(false)
    }
  }

  return (
    <>
      <Spot at={[1344, 240]} near={0.92} className="gate-title">
        <h1>Chronicle</h1>
        <p>Личный планировщик, внутри которого живёшь</p>
      </Spot>

      {/* The bronze magic seal on the academy doors */}
      <Hot
        label={opening ? 'Врата открываются…' : 'Войти через Google'}
        hint="Коснитесь печати на вратах"
        rect={[1230, 878, 1458, 1106]}
        glow={[1344, 988]}
        color={[1, 0.84, 0.45]}
        power={1.1}
        ribbon="top"
        className={`gate-seal ${opening ? 'gate-opening' : ''}`}
        onPress={enter}
      >
        <Circle seed="gate" star={8} runes={32} turn={48} className="gate-circle" />
        <span className="gate-seal-core">
          <Icon name="key" size="2.1em" />
        </span>
      </Hot>

      {/* Main action ribbon below the seal */}
      <Spot at={[1344, 1265]} near={1.18} className="gate-actions">
        {message && (
          <p className="gate-error" role="alert">
            {message}
          </p>
        )}
        <button type="button" className="gate-enter" disabled={opening} onClick={enter}>
          <Icon name="sparkles" />
          <span>{opening ? 'Открываем врата…' : 'Войти через Google'}</span>
        </button>
        <nav className="gate-links" aria-label="Другие пути">
          <Link href="/world-demo">
            <Icon name="compass" />
            <span>Посмотреть демо-мир</span>
          </Link>
          <Link href="/lab">
            <Icon name="flask" />
            <span>Открытая лаборатория</span>
          </Link>
          <a href="/api/version?to=classic&from=/auth">
            <Icon name="back" />
            <span>Старая версия</span>
          </a>
        </nav>
      </Spot>
    </>
  )
}

/** Light standalone WebGL wrapper for non-/app world pages (Gate, Public Lab, OAuth). */
export function StandaloneCanvas({ children, className = '', from = '/auth' }) {
  const canvas = useRef(null)
  const root = useRef(null)
  const [stage, setStage] = useState(null)
  const [state, setState] = useState('dark')
  const keep = useRef(null)

  useEffect(() => {
    clearTimeout(keep.current?.farewell)
    let one = keep.current
    if (!one) {
      try {
        const level = localStorage.getItem('chronicle-world-level') ?? 'auto'
        one = keep.current = new Stage(canvas.current, { level })
      } catch {
        setState('blind')
        return
      }
    }
    setStage(one)
    const off = [one.listen(root.current), one.on('first', () => setState('lit'))]
    return () => {
      off.forEach((fn) => fn())
      one.farewell = setTimeout(() => {
        one.dispose()
        keep.current = null
      }, 60)
    }
  }, [])

  const frameCtx = useRef(null)
  if (stage && !frameCtx.current) {
    frameCtx.current = {
      key: 'standalone',
      enter: async (room) => {
        try {
          await room.open()
        } catch (error) {
          console.error(error)
          setState('blind')
          return
        }
        if (room.gone) return
        stage.rooms.push(room)
        room.arrive()
        stage.emit('first')
        const u = room.view.plate.uniforms
        if (room.light) u.uFrom.value.set(...room.light)
        await stage.tweens.run(1600, (p) => (u.uReveal.value = p), 'linear')
        room.rest()
      },
      leave: (room) => {
        stage.rooms = stage.rooms.filter((r) => r !== room)
      },
    }
  }

  return (
    <Router base="" first="/auth">
      <div className={`world ${className}`} ref={root} data-state={state}>
        <canvas ref={canvas} aria-hidden="true" />
        {state === 'blind' ? (
          <main className="lost-way">
            <h1>Chronicle</h1>
            <p>Для нового мира нужен WebGL. Вы можете продолжить в старой версии.</p>
            <a href={`/api/version?to=classic&from=${encodeURIComponent(from)}`}>Открыть старую версию</a>
          </main>
        ) : (
          stage && (
            <StageContext.Provider value={stage}>
              <FrameContext.Provider value={frameCtx.current}>
                <main className="frame" data-state="here">
                  {children}
                </main>
              </FrameContext.Provider>
            </StageContext.Provider>
          )
        )}
        <div className="night" aria-hidden="true">
          <i className="wick" />
        </div>
      </div>
    </Router>
  )
}
