const PATHS = {
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  play: <path d="M8 5l11 7-11 7z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  next: <path d="M5 12h14M13 6l6 6-6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  mix: <path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3.2-1.5 4-3.2M13.5 9.500C14.3 8 15.4 7 17 7h3M17.5 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500" />,
  trash: <path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 13h9.200l.9-13M10.300 11v5.500M13.700 11v5.500" />,
  undo: <path d="M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-4" />,
  phone: <path d="M8 3h8a1.500 1.500 0 0 1 1.500 1.500v15A1.500 1.500 0 0 1 16 21H8a1.500 1.500 0 0 1-1.500-1.500v-15A1.500 1.500 0 0 1 8 3zM12 7v7M9.500 11.500L12 14l2.500-2.500M10.500 17.700h3" />,
  pencil: <path d="M4 20l1-5L16.500 3.500l4 4L9 19l-5 1zM14 6l4 4" />,
  pin: <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 15v5" />,
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={name === 'more' ? 3.5 : 2.4} stroke-linecap="round" stroke-linejoin="round">
      {PATHS[name]}
    </svg>
  )
}
