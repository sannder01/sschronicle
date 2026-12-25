'use client'
/* Adapted from React Flow UI "Animated SVG Edge" (https://reactflow.dev/ui), MIT.
   Ported from TS to JSX: one shape (a dot in the edge's colour), one direction, and the label is
   an HTML pill. The dot moves only while `data.active` is set. */
import { BaseEdge, EdgeLabelRenderer, getBezierPath } from '@xyflow/react'

export default function AnimatedSvgEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  markerEnd,
  selected,
  data = {},
}) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  })
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={28}
        className={data.active ? '' : 'edge-paused'}
      />
      {data.active && data.moving && (
        <circle className="edge-dot" r="4" style={{ fill: data.color }}>
          <animateMotion
            path={path}
            dur="2.6s"
            repeatCount="indefinite"
            calcMode="linear"
            keyTimes="0;1"
            keyPoints="0;1"
          />
        </circle>
      )}
      {label && (
        <EdgeLabelRenderer>
          <span
            className={`edge-label ${selected ? 'is-selected' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
