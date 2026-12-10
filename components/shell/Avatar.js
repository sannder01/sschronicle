import Image from 'next/image'

export default function Avatar({ user, size = '' }) {
  return (
    <span className={`avatar avatar-${user?.avatar_id || 'blue'} ${size}`}>
      {!user?.avatar_id && user?.image ? (
        <Image
          src={user.image}
          alt=""
          width={86}
          height={86}
          unoptimized
          referrerPolicy="no-referrer"
        />
      ) : (
        (user?.name || user?.email || 'C').slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
