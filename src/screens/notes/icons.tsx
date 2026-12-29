// メモ・リスト（v0.14〜）の画面で使う線のアイコン（Google のアプリに近い形を自分で描いたもの）。stroke は currentColor
const PATHS = {
  pin: 'M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Zm3 10v6',
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1-.8-1.4-.8-2.3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3Zm-4.5 9.5h.01M8.5 8h.01M12.5 6.5h.01M16 8.5h.01',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5L20 18M15 9.5h.01',
  brush: 'M14.5 4.5 19.5 9.5 11 18a3 3 0 0 1-4.2 0l-.8-.8a3 3 0 0 1 0-4.2l8.5-8.5ZM4 20c2 0 3-1 3-3',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Zm-6 9a6 6 0 0 0 12 0M12 18v3',
  tag: 'M3.5 12.5V4.5h8l9 9-8 8-9-9ZM8 8.5h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  archive: 'M3.5 4.5h17v4h-17zM5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4',
  unarchive: 'M3.5 4.5h17v4h-17zM5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M12 17v-5m-2.5 2.5L12 12l2.5 2.5',
  more: 'M12 5.5h.01M12 12h.01M12 18.5h.01',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  checkbox: 'M4.5 4.5h15v15h-15zM8 12l3 3 5-6',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  restore: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4.5h4.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M4 5h16v5H4zM4 14h16v5H4z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.8-4.8',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  copy: 'M8 8h11v11H8zM5 16V5h11',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  book: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5M12 6.5C14 5 17 4.5 20 5v13c-3-.5-6 0-8 1.5M12 6.5v13',
  flag: 'M6 21V4m0 0h11l-2 4 2 4H6',
  play: 'M8 5v14l11-7L8 5Z',
  stop: 'M7 7h10v10H7z',
  eraser: 'M15 4.5 20 9.5 11 18.5H6.5L4 16l11-11.5ZM9 10.5l5 5M11 18.5h9',
  indent: 'M4 6h16M10 12h10M10 18h10M4 10l3 2-3 2',
  outdent: 'M4 6h16M10 12h10M10 18h10M7 10l-3 2 3 2',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z',
  text: 'M4 6.5h16M4 12h16M4 17.5h10',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2',
  calendar: 'M5 5.5h14v14H5zM5 10h14M8.5 3.5v4M15.5 3.5v4',
  target: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01',
  repeat: 'M7 4 4 7l3 3M4 7h12a4 4 0 0 1 4 4M17 20l3-3-3-3M20 17H8a4 4 0 0 1-4-4',
  sort: 'M8 5v14M8 19l-3-3M8 19l3-3M16 19V5M16 5l-3 3M16 5l3 3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  subtask: 'M5 4v9a3 3 0 0 0 3 3h11M15.5 12.5 19 16l-3.5 3.5',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2ZM10 21h4',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  send: 'M12 15V4M12 4 8 8M12 4l4 4M6 11H5v9h14v-9h-1',
  marker: 'M8 14 15.5 4.5l4 3L12 17l-4.5.5L8 14ZM4 20.5h9',
  highlighter: 'M9 13 15 4.5l4.5 3L13.5 16H10l-1-3ZM10 16l-2 3.5H4.5M4 21h16',
  place: 'M12 21s6.5-6.2 6.5-11a6.5 6.5 0 0 0-13 0c0 4.8 6.5 11 6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  briefcase: 'M4 8h16v11H4zM9 8V5h6v3',
  day: 'M5 4.5h14v15H5zM5 9h14',
  days3: 'M5 4.5h14v15H5zM9.7 4.5v15M14.3 4.5v15',
  week: 'M4 4.5h16v15H4zM7.2 4.5v15M10.4 4.5v15M13.6 4.5v15M16.8 4.5v15',
  month: 'M4 4.5h16v15H4zM4 9.5h16M4 14.5h16M9.3 4.5v15M14.6 4.5v15',
  year: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  schedule: 'M4 5h3v3H4zM10 6.5h10M4 10.5h3v3H4zM10 12h10M4 16h3v3H4zM10 17.5h10',
  cake: 'M5 20V12h14v8zM5 16c1.8 1.5 3.2 1.5 4.7 0 1.5 1.5 3.1 1.5 4.6 0 1.5 1.5 2.9 1.5 4.7 0M12 12V8M12 5.5v.01',
  top: 'M5 4.5h14M12 20V8.5M12 8.5l-4.5 4.5M12 8.5l4.5 4.5',
} as const

export type NoteIconName = keyof typeof PATHS

export function NoteIcon({ name, className = 'h-5 w-5', filled = false }: { name: NoteIconName; className?: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'more' || name === 'grip' ? 2.6 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

/** アイコンだけのボタン（メモの道具の列など）。label は読み上げとツールチップ */
export function ToolButton({
  icon,
  label,
  onClick,
  active = false,
  disabled = false,
  filled = false,
}: {
  icon: NoteIconName
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  filled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full is-circle transition active:scale-90 disabled:opacity-30 ${
        active ? 'bg-navy-200 text-navy-800' : 'text-stone-600 pc:hover:bg-stone-200/60 pc:hover:text-ink'
      }`}
    >
      <NoteIcon name={icon} filled={filled} />
    </button>
  )
}
