import Icon from '../Icon'

/** A site's app icon: a continuous-corner tile in the site's own gradient. */
export default function AppIcon({ site, size = 32, className = '' }) {
  return (
    <span
      className={`app-icon app-icon--${site.key} ${className}`}
      style={{ '--icon-size': `${size}px` }}
      aria-hidden="true"
    >
      <Icon name={site.icon} size={Math.round(size * 0.56)} />
    </span>
  )
}
