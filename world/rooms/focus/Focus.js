'use client'
// The quiet stone cell: a candle melts in exact proportion to the focus timer.
// Pick a task, light the wick, and stay with one deed until the wax runs low.
import { useState } from 'react'
import { useData } from '../../data/store'
import { useTasks } from '../../data/tasks'
import { count, isQuest } from '../../data/words'
import { LENGTHS, MAX, MIN, mmss, REST, STEP, useTimer } from '../../ui/focus'
import { Flames, Light, Motes, Plate, Room, Spot } from '../../ui/scene'
import { sound, useBed } from '../../ui/sound'
import { Button, Pick, Prop, useTall } from '../../ui/things'
import { useWorld } from '../../ui/World'
import './focus.css'

const SHOTS = {
  cell: {
    focus: 0.98,
    phone: { rect: [1017, 0, 1671, 1512], fit: 'cover', look: true, frames: [1017, 1344, 1671] },
  },
}

export default function Focus() {
  useBed('cell')
  return (
    <Room shots={SHOTS} light={[0.5, 0.48]} className="cell">
      <Plate name="focus_cell">
        <Motes kind="dust" box={[650, 160, 2040, 1280]} near={[0.85, 1.25]} power={0.44} />
        <Cell />
      </Plate>
    </Room>
  )
}

function Cell() {
  const { t } = useWorld()
  const tall = useTall()
  const timer = useTimer()
  const tasks = useTasks()
  const { data: summary } = useData('/api/focus')
  const [taskId, setTaskId] = useState(() => timer.run?.task?.id ?? null)

  const openTasks = tasks.list.filter((x) => !x.completed && !isQuest(x))
  const chosenTask = openTasks.find((x) => Number(x.id) === Number(taskId)) ?? timer.run?.task ?? null

  // The candle physically melts from 100% height down to 22% as timer.share goes 0 -> 1
  const leftShare = timer.run ? Math.max(0.22, 1 - timer.share * 0.78) : 1
  const flameY = 936 - leftShare * 424
  const burning = !!timer.run && !timer.paused
  const isBreak = timer.run?.kind === 'break'

  return (
    <>
      <Flames
        list={[{ at: [1344, flameY], size: [48, 108], near: 1.05 }]}
        heat={burning ? 1 : timer.paused ? 0.25 : 0.16}
        tint={isBreak ? 'magic' : 'candle'}
        halo={2.8}
      />
      <Light
        at={[1344, flameY]}
        kind={isBreak ? 'magic' : 'candle'}
        color={isBreak ? [0.45, 0.82, 1] : [1, 0.66, 0.26]}
        reach={1450}
        power={burning ? 0.92 : 0.35}
      />

      {/* The melting candle inside the stone niche */}
      <Spot rect={[1120, 320, 1568, 946]} near={1.04} className="cell-niche">
        <div className="cell-candle-wrap" style={{ '--left': leftShare }}>
          <Prop name="candle-tall" className="cell-candle-img" />
        </div>
      </Spot>

      {/* Carved stone ledge: countdown, presets, task picker, controls */}
      <Spot rect={tall ? [1028, 955, 1660, 1365] : [760, 955, 1928, 1455]} near={1.16} className="cell-ledge" as="section" aria-label={t('Таймер фокуса', 'Focus timer')}>
        <p className="cell-mode">
          {timer.run
            ? isBreak
              ? t('Перерыв · отдохните', 'Break · rest your eyes')
              : timer.run.task?.title ?? t('Глубокий фокус', 'Deep focus')
            : t('Тихая келья · выберите время и зажгите свечу', 'Quiet cell · set minutes and light the candle')}
        </p>

        <output className="cell-clock" aria-live="off">
          {mmss(timer.left)}
        </output>

        {!timer.run ? (
          <div className="cell-setup">
            <div className="cell-presets">
              <Button tone="wood" icon="minus" label={t('Меньше на 5 минут', '5 minutes less')} disabled={timer.minutes <= MIN} onClick={() => timer.setMinutes(timer.minutes - STEP)} />
              {LENGTHS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="cell-preset"
                  data-on={timer.minutes === m || undefined}
                  onClick={() => {
                    sound.play('press')
                    timer.setMinutes(m)
                  }}
                >
                  {m} {t('мин', 'm')}
                </button>
              ))}
              <Button tone="wood" icon="plus" label={t('Больше на 5 минут', '5 minutes more')} disabled={timer.minutes >= MAX} onClick={() => timer.setMinutes(timer.minutes + STEP)} />
            </div>

            <div className="cell-task-row">
              <Pick
                label={t('Задача для фокуса', 'Focus task')}
                value={taskId}
                onChange={setTaskId}
                options={[{ value: null, label: t('Без привязки к задаче', 'No specific task') }, ...openTasks.slice(0, 40).map((x) => ({ value: Number(x.id), label: x.title }))]}
              />
              <Button
                tone="wax"
                icon="flame"
                onClick={() => {
                  sound.play('flame')
                  timer.start(timer.minutes, chosenTask, 'focus')
                }}
              >
                {t('Зажечь свечу', 'Light candle')}
              </Button>
              <Button
                tone="wood"
                icon="clock"
                onClick={() => {
                  sound.play('chime')
                  timer.start(REST, null, 'break')
                }}
              >
                {t(`Перерыв ${REST} мин`, `Break ${REST}m`)}
              </Button>
            </div>
          </div>
        ) : (
          <div className="cell-running">
            <Button
              tone="wax"
              icon={timer.paused ? 'play' : 'pause'}
              onClick={() => {
                sound.play(timer.paused ? 'flame' : 'press')
                timer.toggle()
              }}
            >
              {timer.paused ? t('Продолжить', 'Resume') : t('Пауза', 'Pause')}
            </Button>
            {timer.canMore && (
              <Button tone="wood" icon="plus" onClick={() => { sound.play('press'); timer.more() }}>
                +{STEP} {t('мин', 'm')}
              </Button>
            )}
            <Button
              tone="quiet"
              icon="stop"
              className="cell-stop"
              onClick={() => {
                sound.play('press')
                timer.reset()
              }}
            >
              {t('Потушить', 'Stop')}
            </Button>
          </div>
        )}

        <p className="cell-stats">
          {t('Сегодня в келье:', 'Today in cell:')}{' '}
          <b>{count(summary?.sessions ?? 0, t, ['сессия', 'сессии', 'сессий'], ['session', 'sessions'])}</b> ·{' '}
          <b>{summary?.minutes ?? 0} {t('мин', 'min')}</b>
        </p>
      </Spot>
    </>
  )
}
