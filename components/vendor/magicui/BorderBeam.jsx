/* Adapted from Magic UI "Border Beam" (https://magicui.design), MIT.
   Ported from Tailwind + motion to plain CSS (components/vendor/vendor.css):
   a light travels along the border of its positioned parent. */
export default function BorderBeam({
  size = 90,
  duration = 9,
  delay = 0,
  colorFrom = '#ffaa40',
  colorTo = '#9c40ff',
  borderWidth = 1.5,
  reverse = false,
  className = '',
}) {
  return (
    <span
      aria-hidden="true"
      className={`border-beam ${reverse ? 'border-beam-reverse' : ''} ${className}`}
      style={{
        '--bb-size': `${size}px`,
        '--bb-duration': `${duration}s`,
        '--bb-delay': `${-delay}s`,
        '--bb-from': colorFrom,
        '--bb-to': colorTo,
        '--bb-width': `${borderWidth}px`,
      }}
    >
      <span className="border-beam-light" />
    </span>
  )
}
