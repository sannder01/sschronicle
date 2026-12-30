const paths = {
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  shrink: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  file: (
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4" />
  ),
  laptop: (
    <>
      <rect x="5" y="5" width="14" height="10" rx="2" />
      <path d="M2.5 19h19" />
    </>
  ),
  // Lucide "brain" (ISC)
  brain: (
    <>
      <path d="M12 18V5M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4" />
      <path d="M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294" />
      <path d="M17.996 5.125a4 4 0 0 1 2.526 5.77M18 18a4 4 0 0 0 2-7.465" />
      <path d="M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517" />
      <path d="M6 18a4 4 0 0 1-2-7.465M6.004 5.125a4 4 0 0 0-2.526 5.77" />
    </>
  ),
  // Lucide "door-open" (ISC)
  room: (
    <>
      <path d="M11 20H2M11 4.562v16.157a1 1 0 0 0 1.242.97L19 20V5.562a2 2 0 0 0-1.515-1.94l-4-1A2 2 0 0 0 11 4.561zM11 4H8a2 2 0 0 0-2 2v14M14 12h.01M22 20h-3" />
    </>
  ),
  // Lucide "armchair" (ISC)
  office: (
    <>
      <path d="M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3" />
      <path d="M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0ZM5 18v2M19 18v2" />
    </>
  ),
  learning: (
    <>
      <path d="m2 9 10-5 10 5-10 5L2 9Z" />
      <path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6" />
    </>
  ),
  diary: (
    <>
      <path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5V3ZM7 3v18M3 7h4M3 12h4M3 17h4M11 8h6M11 12h6M11 16h3" />
    </>
  ),
  tasks: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="m8 9 1 1 2-2m3 1h3M8 15l1 1 2-2m3 1h3" />
    </>
  ),
  habits: (
    <>
      <path d="M19 7a8 8 0 1 0 1 9M19 3v5h-5" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  challenges: <path d="M6 21V3m0 1c5-4 7 4 13 0v10c-6 4-8-4-13 0" />,
  schedule: (
    <>
      <path d="M4 6h2m-2 6h2m-2 6h2" />
      <rect x="9" y="3.5" width="11" height="6" rx="2" />
      <rect x="9" y="12" width="11" height="8.5" rx="2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 10h18m-13 4h1m3 0h1m3 0h1m-9 3h1m3 0h1" />
    </>
  ),
  notes: (
    <>
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="m9 15 1-5L19 1l4 4-9 9-5 1ZM17 3l4 4" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  progress: (
    <>
      <path d="M5 21v-6m7 6V9m7 12V3" />
      <path d="m3 10 5-5 4 1 7-4" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  graph: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="8" r="2.5" />
      <circle cx="9" cy="18" r="2.5" />
      <path d="M8.3 7.1 15.7 7.6M7 8.3 8.4 15.6M16.4 10 10.8 16.3" />
    </>
  ),
  board: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8" cy="9" r="1.2" />
      <circle cx="16" cy="9.5" r="1.2" />
      <circle cx="11" cy="15.5" r="1.2" />
      <path d="M8 9c3 2 5 1.5 8 .5M8 9c.5 3 1.5 5 3 6.5" />
    </>
  ),
  close: <path d="m6 6 12 12M6 18 18 6" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  up: <path d="M12 19V5m-6 6 6-6 6 6" />,
  down: <path d="M12 5v14m-6-6 6 6 6-6" />,
  repeat: <path d="M4 11V9a3 3 0 0 1 3-3h13m-3-3 3 3-3 3M20 13v2a3 3 0 0 1-3 3H4m3 3-3-3 3-3" />,
  play: <path d="M7 4.5v15l12-7.5-12-7.5Z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  steps: <path d="M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M12 6.5h8M12 13.5h8M12 19.5h8M5.5 19.5h.01" />,
  cards: (
    <>
      <rect x="3" y="7" width="14" height="13" rx="2.5" />
      <path d="M7 4h11a3 3 0 0 1 3 3v9M7 12h6M7 15.5h4" />
    </>
  ),
  back: <path d="m15 5-7 7 7 7" />,
  check: <path d="m5 12 4 4L19 6" />,
  folder: (
    <path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  ),
  trash: <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />,
  edit: <path d="m4 15 12-12 5 5L9 20l-6 1 1-6Zm10-10 5 5" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4" />
    </>
  ),
  moon: <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />,
  logout: <path d="M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />,
  pin: <path d="m8 3 8 0-1 6 4 4v2h-6v7l-2-7H5v-2l4-4-1-6Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  shield: (
    <>
      <path d="M12 2 3 6v5c0 6 9 11 9 11s9-5 9-11V6l-9-4Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  leaf: (
    <>
      <path d="M20 3C8 2 2 7 5 15s18 7 15-12Z" />
      <path d="M3 22 16 9" />
    </>
  ),
  home: (
    <path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19v-8.5Z" />
  ),
  lab: (
    <>
      <path d="M9 3h6M10 3v6.2L4.7 18.1A2 2 0 0 0 6.4 21h11.2a2 2 0 0 0 1.7-2.9L14 9.2V3" />
      <path d="M7.3 14.5h9.4" />
    </>
  ),
  apps: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.1 1.1" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.1-1.1" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.6" />
      <path d="m21 15.5-4.8-4.8L7 20" />
    </>
  ),
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.8 4.5l-3.6 15" />,
  quote: (
    <path d="M5 11h4.5v6H5v-6Zm0 0c0-3.2 1.4-5.2 4-6M14.5 11H19v6h-4.5v-6Zm0 0c0-3.2 1.4-5.2 4-6" />
  ),
  bold: <path d="M7 4.5h5.8a3.7 3.7 0 0 1 0 7.5H7V4.5Zm0 7.5h6.7a3.8 3.8 0 0 1 0 7.5H7V12Z" />,
  italic: <path d="M10 4.5h8M6 19.5h8M14.6 4.5 9.4 19.5" />,
  heading: (
    <>
      <path d="M4 5.5v13M12 5.5v13M4 12h8" />
      <path d="M15.5 10.5a2.4 2.4 0 1 1 4 1.9L15.5 18.5H20" />
    </>
  ),
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  olist: (
    <path d="M10 6.5h10M10 12h10M10 17.5h10M4 4.8h1.4v4.4M3.8 9.2h3.1M3.9 14.6c.4-1 2.9-1.1 2.9.5 0 1.1-2.9 1.8-2.9 3.6h3" />
  ),
  tag: (
    <>
      <path d="M3.5 11.6V4.5a1 1 0 0 1 1-1h7.1l8.9 8.9-8.1 8.1-8.9-8.9Z" />
      <circle cx="8.2" cy="8.2" r="1.4" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9S14.6 18.4 12 21M12 3C9.4 5.6 8.2 8.6 8.2 12s1.2 6.4 3.8 9" />
    </>
  ),
  external: (
    <path d="M14 4h6v6M20 4l-8.5 8.5M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.4" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </>
  ),
}
export default function Icon({ name = 'tasks', size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] || paths.tasks}
    </svg>
  )
}
