import type { CSSProperties } from 'react'
import type { NoteBackground, NoteColor } from '../../domain/types.ts'

/**
 * メモの色（v0.8〜）。Google Keep の暗いテーマの色（落ち着いた暗い色）に合わせ、紺だけこのアプリの紺に寄せた。
 * 利用者が選ぶ「中身の色」なので、アプリの配色（index.css）とは別にここで決める。どの色でも白い文字が読める暗さにしてある。
 */
export const NOTE_COLOR_HEX: Record<NoteColor, string | null> = {
  default: null,
  red: '#5c2b29',
  orange: '#614a19',
  yellow: '#635d19',
  green: '#345920',
  teal: '#16504b',
  blue: '#2d555e',
  navy: '#1e3360',
  purple: '#42275e',
  pink: '#5b2245',
  brown: '#442f19',
  gray: '#3c3f43',
}

const svg = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`
/** 模様の線（生成り）。どの色の上でも文字のじゃまにならない薄さ */
const LINE = 'rgba(234,229,217,0.10)'
const petal = (cx: number, cy: number, r: number) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = ((-90 + i * 72) * Math.PI) / 180
    return `<circle cx='${(cx + Math.cos(a) * r).toFixed(1)}' cy='${(cy + Math.sin(a) * r).toFixed(1)}' r='${(r * 0.72).toFixed(1)}'/>`
  }).join('')

/** 背景の模様（v0.16〜、自分で描いたもの） */
const BACKGROUNDS: Record<NoteBackground, CSSProperties | null> = {
  none: null,
  ruled: { backgroundImage: `repeating-linear-gradient(transparent 0 27px, ${LINE} 27px 28px)` },
  grid: { backgroundImage: `linear-gradient(${LINE} 1px, transparent 1px), linear-gradient(90deg, ${LINE} 1px, transparent 1px)`, backgroundSize: '22px 22px' },
  dots: { backgroundImage: `radial-gradient(rgba(234,229,217,0.2) 1px, transparent 1.4px)`, backgroundSize: '18px 18px' },
  genko: { backgroundImage: svg(32, 40, `<rect x='2.5' y='2.5' width='27' height='27' fill='none' stroke='#c83e2b' stroke-opacity='.2'/><path d='M0 35.5H32' stroke='#c83e2b' stroke-opacity='.12'/>`) },
  waves: {
    backgroundImage: svg(48, 24, `<g fill='none' stroke='#eae5d9' stroke-opacity='.12'>${[0, 24, 48].flatMap((x) => [22, 15, 8].map((r) => `<circle cx='${x}' cy='${x === 24 ? 24 : 36}' r='${r}'/>`)).join('')}</g>`),
  },
  mountains: {
    backgroundImage: svg(400, 130, `<path d='M0 130V92L70 40l46 38 62-62 74 72 50-36 98 60v26z' fill='#eae5d9' fill-opacity='.05'/><path d='M0 130v-18l96-44 60 34 84-48 70 46 90-26v56z' fill='#eae5d9' fill-opacity='.07'/>`),
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'bottom',
    backgroundSize: '100% auto',
  },
  plum: { backgroundImage: svg(120, 120, `<g fill='#eae5d9' fill-opacity='.07'>${petal(28, 30, 9)}${petal(88, 84, 13)}${petal(92, 22, 5)}</g>`) },
  stars: { backgroundImage: svg(110, 110, `<g fill='#eae5d9' fill-opacity='.28'><circle cx='14' cy='20' r='1'/><circle cx='60' cy='12' r='1.5'/><circle cx='96' cy='44' r='1'/><circle cx='34' cy='62' r='1.6'/><circle cx='76' cy='82' r='1.1'/><circle cx='18' cy='98' r='1.2'/><circle cx='102' cy='100' r='.9'/></g>`) },
}

/** 背景の見本（選ぶボタン）と、メモの面の模様 */
export const noteBackgroundStyle = (background: NoteBackground): CSSProperties => BACKGROUNDS[background] ?? {}

/** メモの面の色と模様（どちらもなければカードの面のまま） */
export function noteSurfaceStyle(color: NoteColor, background: NoteBackground = 'none'): CSSProperties | undefined {
  const hex = NOTE_COLOR_HEX[color]
  if (!hex && background === 'none') return undefined
  return { ...(hex ? { backgroundColor: hex } : {}), ...noteBackgroundStyle(background) }
}

/** 編集日時の表示（「12/4 10:23」、今年でなければ年も） */
export function formatEditedAt(ms: number, now = Date.now()): string {
  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', ...opts }).format(ms)
  const sameYear = fmt({ year: 'numeric' }) === new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(now)
  return sameYear
    ? fmt({ month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : fmt({ year: 'numeric', month: 'numeric', day: 'numeric' })
}
