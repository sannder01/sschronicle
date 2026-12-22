'use client'
import { useEffect, useState } from 'react'

/**
 * The rank's Blender model, turnable with a finger or mouse. Falls back to its still render;
 * `still` (the plain style) is just the rank's letter: no model, no picture, nothing to download.
 */
export default function RankRelic({ rank, motionOff, label, still = false }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (still) return
    let alive = true
    import('@google/model-viewer').then(() => alive && setReady(true)).catch(() => {})
    return () => {
      alive = false
    }
  }, [still])
  if (still)
    return (
      <div className="relic-letter" role="img" aria-label={label} style={{ '--glow': rank.glow }}>
        {rank.letter}
      </div>
    )
  const poster = `/ranks/${rank.slug}.webp`
  const motion = motionOff ? {} : { 'auto-rotate': '', autoplay: '' }
  return (
    <div className="relic-stage" style={{ '--glow': rank.glow }}>
      <div className="relic-glow" aria-hidden="true" />
      {ready ? (
        <model-viewer
          key={rank.slug}
          src={`/ranks/${rank.slug}.glb`}
          poster={poster}
          alt={label}
          camera-controls=""
          disable-zoom=""
          disable-pan=""
          interaction-prompt="none"
          environment-image="neutral"
          shadow-intensity="0.7"
          shadow-softness="0.9"
          exposure="1.05"
          camera-orbit="25deg 76deg auto"
          rotation-per-second="16deg"
          auto-rotate-delay="0"
          {...motion}
          style={{ width: '100%', height: '100%', background: 'transparent' }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="relic-poster" src={poster} alt={label} width={480} height={480} />
      )}
    </div>
  )
}
