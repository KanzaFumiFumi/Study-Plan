import type { CSSProperties } from 'react'
import type { NoteColor } from '../../domain/types.ts'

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

/** メモの面の色（色なしならカードの面のまま） */
export function noteSurfaceStyle(color: NoteColor): CSSProperties | undefined {
  const hex = NOTE_COLOR_HEX[color]
  return hex ? { backgroundColor: hex } : undefined
}

/** 編集日時の表示（「12/4 10:23」、今年でなければ年も） */
export function formatEditedAt(ms: number, now = Date.now()): string {
  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', ...opts }).format(ms)
  const sameYear = fmt({ year: 'numeric' }) === new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(now)
  return sameYear
    ? fmt({ month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : fmt({ year: 'numeric', month: 'numeric', day: 'numeric' })
}
