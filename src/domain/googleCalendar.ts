import { addDays, isISODate, maxDate, shiftMonth } from './date.ts'
import type { GoogleCalendarInfo, GoogleEvent, ISODate } from './types.ts'

// Google カレンダー（v0.12〜）：Calendar API で読んだ予定を、アプリで表示する形にする。
// アプリは読むだけ（Google カレンダーは変えない）。予定・タスクも作らない。

/** Calendar API の予定（events.list の items。使うところだけ） */
export interface ApiEvent {
  id?: string
  status?: string
  summary?: string
  eventType?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}

/** Calendar API のカレンダー（calendarList.list の items。使うところだけ） */
export interface ApiCalendar {
  id?: string
  summary?: string
  summaryOverride?: string
  primary?: boolean
  selected?: boolean
  hidden?: boolean
}

const jstFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** 時刻（ミリ秒）→ 日本時間の日付と `HH:mm` */
export function jstDateTimeOfMs(ms: number): { date: ISODate; time: string } {
  const parts: Record<string, string> = {}
  for (const part of jstFormatter.formatToParts(new Date(ms))) parts[part.type] = part.value
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** RFC3339 の時刻（`2026-12-20T14:00:00+09:00` など）→ 日本時間の日付と `HH:mm`。読めなければ null */
export function jstDateTime(rfc3339: string): { date: ISODate; time: string } | null {
  const ms = Date.parse(rfc3339)
  return Number.isNaN(ms) ? null : jstDateTimeOfMs(ms)
}

/**
 * API の予定 → アプリで表示する形。表示しないもの（取り消した予定・勤務場所・自分が「いいえ」と答えた招待）は null。
 * 終日の予定の終わりの日は API では次の日（含まない）なので、1日戻す。0:00 に終わる予定も前の日までにする。
 */
export function toGoogleEvent(calendarId: string, e: ApiEvent): GoogleEvent | null {
  if (!e.id || e.status === 'cancelled' || e.eventType === 'workingLocation') return null
  if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return null
  const title = e.summary?.trim() || '（タイトルなし）'

  const startDay = e.start?.date
  if (startDay !== undefined) {
    if (!isISODate(startDay)) return null
    const endDay = e.end?.date
    const endExclusive = isISODate(endDay) ? endDay : addDays(startDay, 1)
    return {
      id: e.id,
      calendarId,
      title,
      startDate: startDay,
      endDate: maxDate(startDay, addDays(endExclusive, -1)),
      startTime: null,
      endTime: null,
    }
  }

  const start = e.start?.dateTime ? jstDateTime(e.start.dateTime) : null
  if (!start) return null
  const end = e.end?.dateTime ? jstDateTime(e.end.dateTime) : null
  let endDate = end?.date ?? start.date
  if (end && end.time === '00:00' && end.date > start.date) endDate = addDays(end.date, -1)
  return {
    id: e.id,
    calendarId,
    title,
    startDate: start.date,
    endDate: maxDate(start.date, endDate),
    startTime: start.time,
    endTime: end ? end.time : null,
  }
}

/**
 * 読み込んだカレンダーの一覧。前に選んだ表示・非表示を引き継ぎ、初めてのカレンダーは Google カレンダーで表示しているもの（selected）を表示する。
 * Google で一覧から隠したカレンダーは入れない。メインのカレンダーを先頭に。
 */
export function mergeCalendars(previous: GoogleCalendarInfo[], fetched: ApiCalendar[]): GoogleCalendarInfo[] {
  const before = new Map(previous.map((c) => [c.id, c]))
  const list = fetched
    .filter((c): c is ApiCalendar & { id: string } => !!c.id && c.hidden !== true)
    .map((c) => ({
      id: c.id,
      name: c.summaryOverride?.trim() || c.summary?.trim() || c.id,
      primary: c.primary === true,
      shown: before.get(c.id)?.shown ?? (c.primary === true || c.selected === true),
    }))
  return [...list.filter((c) => c.primary), ...list.filter((c) => !c.primary)]
}

/** 読み込む期間：先月の1日から、12か月先の月の終わりまで（両端を含む） */
export function syncRange(today: ISODate): { start: ISODate; end: ISODate } {
  const ym = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
  const first = ({ year, month }: { year: number; month: number }) => `${year}-${String(month).padStart(2, '0')}-01`
  return { start: first(shiftMonth(ym, -1)), end: addDays(first(shiftMonth(ym, 13)), -1) }
}

/** 予定を並べる順：始まる日 → 時刻（終日が先）→ 名前 */
function compareEvents(a: GoogleEvent, b: GoogleEvent): number {
  return (
    a.startDate.localeCompare(b.startDate) ||
    (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
    a.title.localeCompare(b.title, 'ja') ||
    a.id.localeCompare(b.id)
  )
}

/** Firestore の1つのドキュメントの上限（1 MiB）に余裕をもたせた、予定に使う大きさ */
export const EVENTS_MAX_BYTES = 800_000

/**
 * 1つのドキュメントに収まるよう、遠い先の予定から省く。大きさは JSON にしたときのバイト数で見積もる。
 * 予定は始まる日の順に並べて返す。
 */
export function fitEvents(events: GoogleEvent[], maxBytes = EVENTS_MAX_BYTES): { events: GoogleEvent[]; truncated: boolean } {
  const sorted = [...events].sort(compareEvents)
  const encoder = new TextEncoder()
  let total = 0
  for (let i = 0; i < sorted.length; i += 1) {
    total += encoder.encode(JSON.stringify(sorted[i])).length + 1
    if (total > maxBytes) return { events: sorted.slice(0, i), truncated: true }
  }
  return { events: sorted, truncated: false }
}

/** 1つの予定を出す日数の上限（何年も続く予定で重くならないように） */
const MAX_SPAN_DAYS = 400

/**
 * 日付ごとの Google の予定（表示するカレンダーだけ）。何日も続く予定は、その日すべてに入れる。
 * 1日の中は、前の日から続く予定（早く始まった順）と終日の予定が先、ほかは始まる時刻の順。
 */
export function googleEventsByDate(events: GoogleEvent[], shownCalendarIds: ReadonlySet<string>): Map<ISODate, GoogleEvent[]> {
  const days = new Map<ISODate, GoogleEvent[]>()
  for (const event of events) {
    if (!shownCalendarIds.has(event.calendarId)) continue
    let date = event.startDate
    for (let i = 0; i < MAX_SPAN_DAYS && date <= event.endDate; i += 1) {
      const list = days.get(date)
      if (list) list.push(event)
      else days.set(date, [event])
      date = addDays(date, 1)
    }
  }
  for (const [date, list] of days) {
    const key = (e: GoogleEvent) => (e.startTime === null || e.startDate < date ? '' : e.startTime)
    list.sort((a, b) => key(a).localeCompare(key(b)) || compareEvents(a, b))
  }
  return days
}

/** その日に見せる時刻：`終日`・`14:00〜15:30`・`22:00〜`（次の日へ続く）・`〜10:00`（前の日から続く） */
export function googleEventTime(event: GoogleEvent, date: ISODate): string {
  if (event.startTime === null) return '終日'
  const starts = date === event.startDate
  const ends = date === event.endDate
  if (!starts && !ends) return '終日'
  const end = event.endTime === null ? '' : event.endTime === '00:00' ? '24:00' : event.endTime
  if (starts && ends) return end && end !== event.startTime ? `${event.startTime}〜${end}` : event.startTime
  return starts ? `${event.startTime}〜` : `〜${end}`
}

/** 表示用：読み込んだ期間 `2026年11月1日〜2027年12月31日` */
export function formatSyncRange(start: ISODate, end: ISODate): string {
  const format = (date: ISODate) => `${Number(date.slice(0, 4))}年${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`
  return `${format(start)}〜${format(end)}`
}

/** 表示用：`12月20日 14:03`（日本時間） */
export function formatSyncedAt(ms: number): string {
  const { date, time } = jstDateTimeOfMs(ms)
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日 ${time}`
}
