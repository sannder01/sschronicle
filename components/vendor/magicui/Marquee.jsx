/* Adapted from Magic UI "Marquee" (https://magicui.design), MIT.
   Ported from Tailwind to plain CSS (components/vendor/vendor.css).
   Copies after the first are hidden from assistive technology. */
export default function Marquee({
  children,
  reverse = false,
  pauseOnHover = true,
  repeat = 3,
  duration = 40,
  className = '',
  label,
}) {
  return (
    <div
      className={`marquee ${pauseOnHover ? 'marquee-pause' : ''} ${reverse ? 'marquee-reverse' : ''} ${className}`}
      style={{ '--marquee-duration': `${duration}s` }}
      role={label ? 'region' : undefined}
      aria-label={label}
    >
      {Array.from({ length: repeat }, (_, i) => (
        <div key={i} className="marquee-track" aria-hidden={i > 0 ? 'true' : undefined}>
          {children}
        </div>
      ))}
    </div>
  )
}
