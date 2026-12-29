import type { EventColor } from '../../domain/types.ts'

/**
 * 予定の色（v0.15〜）。選べる色は Google カレンダーと同じ11色＋アプリの金茶で、漆黒の画面になじむよう彩度を落とした。
 * 利用者が選ぶ「中身の色」なので、メモの色（noteStyle.ts）と同じく、アプリの配色（index.css）とは別にここで決める。
 * bg は帯や箱の面（上の文字は生成りで読める暗さ）、dot は点や細い印（漆黒の上で見える明るさ）。
 */
export const EVENT_COLOR_HEX: Record<EventColor, { bg: string; dot: string }> = {
  gold: { bg: '#5f4c24', dot: '#c5a059' },
  tomato: { bg: '#6f2f27', dot: '#d9796b' },
  flamingo: { bg: '#74474a', dot: '#d79a9c' },
  tangerine: { bg: '#74451f', dot: '#d9935a' },
  banana: { bg: '#625823', dot: '#d3bf62' },
  sage: { bg: '#45593f', dot: '#9bb991' },
  basil: { bg: '#23493a', dot: '#6fa98b' },
  peacock: { bg: '#1f4f5a', dot: '#6db2c1' },
  blueberry: { bg: '#303f70', dot: '#8798d6' },
  lavender: { bg: '#4d4d78', dot: '#aaaadb' },
  grape: { bg: '#502f63', dot: '#b08ac9' },
  graphite: { bg: '#454442', dot: '#a5a29b' },
}
