import { addDays, daysBetween, jstMs, maxDate, minDate } from './date.ts'
import { occurrencesBetween, sameRepeat } from './repeat.ts'
import {
  NO_CALENDAR_COLORS,
  type CalendarColors,
  type CalendarEvent,
  type CalendarInfo,
  type CalendarLayerKey,
  type EventColor,
  type Exam,
  type GoogleEvent,
  type ISODate,
  type Task,
  type Todo,
} from './types.ts'

// カレンダーの予定（v0.15〜）：繰り返しの展開、1回だけ・これ以降・すべての編集、月・週・日のマス目に並べる計算。

export const DEFAULT_CALENDAR_ID = 'default'
export const BIRTHDAY_CALENDAR_ID = 'birthday'

/** 画面に出すカレンダー（並び順）。最初からある2つは、保存されていなくても出す */
export function visibleCalendars(saved: CalendarInfo[]): CalendarInfo[] {
  const builtin: CalendarInfo[] = [
    { id: DEFAULT_CALENDAR_ID, name: 'マイカレンダー', color: 'gold', order: -2, createdAt: 0 },
    { id: BIRTHDAY_CALENDAR_ID, name: '誕生日', color: 'sage', order: 1e15, createdAt: 0 },
  ]
  return [...builtin.filter((b) => !saved.some((c) => c.id === b.id)), ...saved].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

/** 予定の1回分 */
export interface EventInstance {
  event: CalendarEvent
  /** この回の日付（繰り返しでなければ予定の日） */
  startDate: ISODate
  endDate: ISODate
}

/** from〜to（両端を含む）にかかる回。何日も続く予定は、前から続いているものも入れる */
export function expandEvents(events: CalendarEvent[], from: ISODate, to: ISODate): EventInstance[] {
  const list: EventInstance[] = []
  for (const event of events) {
    const span = daysBetween(event.startDate, event.endDate)
    if (!event.repeat) {
      if (event.startDate <= to && event.endDate >= from) list.push({ event, startDate: event.startDate, endDate: event.endDate })
      continue
    }
    if (event.startDate > to) continue
    const skipped = new Set(event.exdates)
    for (const startDate of occurrencesBetween(event.startDate, event.repeat, addDays(from, -span), to)) {
      if (!skipped.has(startDate)) list.push({ event, startDate, endDate: addDays(startDate, span) })
    }
  }
  return list
}

/** 日付ごとの予定の数（ホームのカレンダーの目印） */
export function countEventsByDate(events: CalendarEvent[], from: ISODate, to: ISODate): Map<ISODate, number> {
  const counts = new Map<ISODate, number>()
  for (const i of expandEvents(events, from, to)) {
    for (let d = maxDate(i.startDate, from); d <= minDate(i.endDate, to); d = addDays(d, 1)) counts.set(d, (counts.get(d) ?? 0) + 1)
  }
  return counts
}

// ---- 直す・消す ----

export type EditScope = 'this' | 'following' | 'all'

export interface EventChanges {
  set: CalendarEvent[]
  remove: string[]
}

/** 「元に戻す」用：変える前の形に戻す変更 */
export function invertEventChanges(changes: EventChanges, events: CalendarEvent[]): EventChanges {
  const before = new Map(events.map((e) => [e.id, e]))
  return {
    set: [...changes.set.map((e) => e.id), ...changes.remove].flatMap((id) => before.get(id) ?? []),
    remove: changes.set.filter((e) => !before.has(e.id)).map((e) => e.id),
  }
}

/** 始まりの日を、繰り返しに当たる最初の日へそろえる（水曜日に「毎週 月曜日」を選んだときなど） */
export function alignToRepeat(event: CalendarEvent): CalendarEvent {
  if (!event.repeat) return event
  const first = occurrencesBetween(event.startDate, event.repeat, event.startDate, addDays(event.startDate, 366 * 5))[0]
  if (!first || first === event.startDate) return event
  return { ...event, startDate: first, endDate: addDays(first, daysBetween(event.startDate, event.endDate)) }
}

const overridesFrom = (events: CalendarEvent[], seriesId: string, from: ISODate | null) =>
  events.filter((e) => e.seriesId === seriesId && (from === null || (e.originalDate ?? '') >= from)).map((e) => e.id)

/** 繰り返しを、day の前の日までで止める */
function endBefore(event: CalendarEvent, day: ISODate, now: number): CalendarEvent {
  return { ...event, repeat: { ...event.repeat!, end: { type: 'until', date: addDays(day, -1) } }, updatedAt: now }
}

/**
 * 予定を直す。draft は画面で直した形（日付は、開いた回の日付から直したもの）。occurrence は開いた回の日付。
 * - this：この回だけ別の予定にし、元の繰り返しからこの日を外す
 * - following：元の繰り返しを前の日までで止め、この回から新しい繰り返しにする
 * - all：繰り返し全体を直す（日付を動かしたら、始まりの日と曜日も同じだけ動かす）
 */
export function editEvent(
  original: CalendarEvent,
  occurrence: ISODate,
  draft: CalendarEvent,
  scope: EditScope,
  events: CalendarEvent[],
  makeId: () => string,
  now: number,
): EventChanges {
  const edited = { ...draft, id: original.id, createdAt: original.createdAt, updatedAt: now }
  if (!original.repeat) return { set: [alignToRepeat(edited)], remove: [] }

  if (scope === 'this') {
    return {
      set: [
        { ...original, exdates: [...original.exdates, occurrence].sort(), updatedAt: now },
        { ...edited, id: makeId(), repeat: null, exdates: [], seriesId: original.id, originalDate: occurrence, createdAt: now },
      ],
      remove: [],
    }
  }
  const delta = daysBetween(occurrence, draft.startDate)
  const sameRule = sameRepeat(draft.repeat, original.repeat)
  // 曜日で決めた繰り返しは、動かした日数だけ曜日もずらす（自分で曜日を変えたときはそのまま）
  const repeat =
    draft.repeat && sameRule && draft.repeat.freq === 'week' ? { ...draft.repeat, weekdays: draft.repeat.weekdays.map((w) => (((w + delta) % 7) + 7) % 7).sort((a, b) => a - b) } : draft.repeat

  const firstDay = occurrencesBetween(original.startDate, original.repeat, original.startDate, occurrence)[0]
  if (scope === 'following' && occurrence !== firstDay) {
    const before = occurrencesBetween(original.startDate, original.repeat, original.startDate, addDays(occurrence, -1)).length
    const end = repeat?.end
    const left = repeat && sameRule && end?.type === 'count' ? { ...repeat, end: { type: 'count' as const, count: Math.max(1, end.count - before) } } : repeat
    return {
      set: [
        endBefore(original, occurrence, now),
        alignToRepeat({ ...edited, id: makeId(), repeat: left, exdates: original.exdates.filter((d) => d > occurrence).map((d) => addDays(d, delta)), seriesId: null, originalDate: null, createdAt: now }),
      ],
      remove: overridesFrom(events, original.id, occurrence),
    }
  }
  if (!repeat) return { set: [{ ...edited, repeat: null, exdates: [] }], remove: [] }
  const startDate = addDays(original.startDate, delta)
  return {
    set: [
      alignToRepeat({
        ...edited,
        startDate,
        endDate: addDays(startDate, daysBetween(draft.startDate, draft.endDate)),
        repeat,
        exdates: original.exdates.map((d) => addDays(d, delta)),
      }),
    ],
    remove: [],
  }
}

export function deleteEvent(event: CalendarEvent, occurrence: ISODate, scope: EditScope, events: CalendarEvent[], now: number): EventChanges {
  if (event.repeat && scope === 'this') return { set: [{ ...event, exdates: [...event.exdates, occurrence].sort(), updatedAt: now }], remove: [] }
  if (event.repeat && scope === 'following' && occurrence > event.startDate) {
    return { set: [endBefore(event, occurrence, now)], remove: overridesFrom(events, event.id, occurrence) }
  }
  return { set: [], remove: [event.id, ...(event.repeat ? overridesFrom(events, event.id, null) : [])] }
}

// ---- カレンダーに出すもの（予定・試験・ToDo・学習・Google の予定をそろえた形） ----

export type CalKind = 'exam' | 'event' | 'google' | 'todo' | 'task' | 'memorize'

export interface CalItem {
  key: string
  kind: CalKind
  title: string
  startDate: ISODate
  endDate: ISODate
  /** 終日なら null */
  startTime: string | null
  endTime: string | null
  /** 選んだ色。null なら種類ごとの元の見た目（予定はいつも色がある） */
  color: EventColor | null
  done: boolean
  /** 元のデータのID。予定の回は startDate とあわせて決まる */
  refId: string
  /** 検索で使う、題名のほかの文字 */
  text: string
}

/** 左のメニューで出し分ける種類（自分のカレンダーは `cal:ID`） */
export type CalLayer = CalendarLayerKey | `cal:${string}`

export const layerOfTask = (task: Task): CalendarLayerKey => (task.type === 'memorize' ? 'memorize' : task.type === 'assignment' ? 'assignment' : 'cycle')

export interface CalSources {
  exams: Exam[]
  events: CalendarEvent[]
  calendars: CalendarInfo[]
  /** 表示するカレンダーの Google の予定 */
  google: GoogleEvent[]
  todos: Todo[]
  /** 未完了の学習タスク（アーカイブした教材のものは除いておく） */
  tasks: Task[]
  /** 学習タスクの名前 */
  taskTitle: (task: Task) => string
  /** 種類・Google のカレンダー・ToDo のリストごとに選んだ色（v0.17〜） */
  colors?: CalendarColors
}

/** from〜to にかかるものを集める。hidden は左のメニューで外した種類 */
export function calendarItems(src: CalSources, from: ISODate, to: ISODate, hidden: ReadonlySet<string> = new Set()): CalItem[] {
  const items: CalItem[] = []
  const within = (start: ISODate, end: ISODate) => start <= to && end >= from
  const picked = src.colors ?? NO_CALENDAR_COLORS
  const base = { startTime: null, endTime: null, color: null as EventColor | null, done: false, text: '' }

  if (!hidden.has('exam')) {
    for (const e of src.exams) {
      if (within(e.date, e.date)) items.push({ ...base, key: `exam-${e.id}`, kind: 'exam', title: e.name, startDate: e.date, endDate: e.date, color: picked.layers.exam ?? null, refId: e.id, text: e.category })
    }
  }
  const colors = new Map(src.calendars.map((c) => [c.id, c.color]))
  const shown = src.events.filter((e) => !hidden.has(`cal:${colors.has(e.calendarId) ? e.calendarId : DEFAULT_CALENDAR_ID}`))
  for (const { event: e, startDate, endDate } of expandEvents(shown, from, to)) {
    items.push({
      key: `event-${e.id}-${startDate}`,
      kind: 'event',
      title: e.title || '（タイトルなし）',
      startDate,
      endDate,
      startTime: e.startTime,
      endTime: e.endTime,
      color: e.color ?? colors.get(e.calendarId) ?? 'gold',
      done: false,
      refId: e.id,
      text: `${e.location}\n${e.description}`,
    })
  }
  for (const g of src.google) {
    if (within(g.startDate, g.endDate)) {
      items.push({ ...base, key: `google-${g.calendarId}-${g.id}`, kind: 'google', title: g.title, startDate: g.startDate, endDate: g.endDate, startTime: g.startTime, endTime: g.endTime, color: picked.google[g.calendarId] ?? null, refId: g.id })
    }
  }
  if (!hidden.has('todo')) {
    for (const t of src.todos) {
      if (!t.date) continue
      const color = picked.lists[t.listId] ?? picked.layers.todo ?? null
      const push = (date: ISODate) =>
        items.push({ ...base, key: `todo-${t.id}-${date}`, kind: 'todo', title: t.title || '（タイトルなし）', startDate: date, endDate: date, startTime: t.time, color, done: t.done, refId: t.id, text: t.details })
      if (within(t.date, t.date)) push(t.date)
      // 繰り返す ToDo は、これからの回も出す（まだ作られていない回なので、押すと今の回が開く）
      if (t.repeat && !t.done && t.date < to) for (const d of occurrencesBetween(t.repeatStart ?? t.date, t.repeat, maxDate(from, addDays(t.date, 1)), to)) push(d)
    }
  }
  for (const t of src.tasks) {
    if (hidden.has(layerOfTask(t)) || !within(t.dueDate, t.dueDate)) continue
    items.push({ ...base, key: `task-${t.id}`, kind: t.type === 'memorize' ? 'memorize' : 'task', title: src.taskTitle(t), startDate: t.dueDate, endDate: t.dueDate, color: picked.layers[layerOfTask(t)] ?? null, refId: t.id })
  }
  return items
}

/** 色を選び直した形（null なら元の見た目に戻す） */
export function setCalendarColor(colors: CalendarColors, group: keyof CalendarColors, key: string, color: EventColor | null): CalendarColors {
  const { [key]: _old, ...rest } = colors[group] as Record<string, EventColor>
  return { ...colors, [group]: color ? { ...rest, [key]: color } : rest }
}

const KIND_RANK: Record<CalKind, number> = { exam: 0, event: 1, google: 2, todo: 3, task: 4, memorize: 5 }

/** 時間割ではなく上の「終日」の欄に置くもの（終日か、24時間以上続く予定） */
export function isAllDayItem(item: CalItem): boolean {
  if (item.startTime === null) return true
  if (item.endTime === null) return false
  return daysBetween(item.startDate, item.endDate) * 1440 + endMinutes(item.endTime) - toMinutes(item.startTime) >= 1440
}

/** 終わりの時刻（分）。`00:00` は、その日の 24:00 のこと（Google の予定の写しと同じ決まり） */
const endMinutes = (time: string) => toMinutes(time) || 1440

/** 画面で選んだ終わり（次の日の 0:00 も選べる）→ 保存する形（前の日の 24:00 = `00:00`） */
export function endToSaved(startDate: ISODate, endDate: ISODate, endTime: string): { endDate: ISODate; endTime: string } {
  return endTime === '00:00' && endDate > startDate ? { endDate: addDays(endDate, -1), endTime } : { endDate, endTime }
}
/** 保存した終わり → 画面で見せる形（24:00 は次の日の 0:00） */
export function endToForm(endDate: ISODate, endTime: string): { endDate: ISODate; endTime: string } {
  return endTime === '00:00' ? { endDate: addDays(endDate, 1), endTime } : { endDate, endTime }
}

/** 並べる順：終日・何日も続くものを先（長い順）、時刻のあるものは早い順 */
export function compareItems(a: CalItem, b: CalItem): number {
  const bar = (i: CalItem) => (i.startTime === null || i.endDate > i.startDate ? 0 : 1)
  return (
    bar(a) - bar(b) ||
    (bar(a) === 0
      ? a.startDate.localeCompare(b.startDate) || daysBetween(b.startDate, b.endDate) - daysBetween(a.startDate, a.endDate) || KIND_RANK[a.kind] - KIND_RANK[b.kind]
      : a.startDate.localeCompare(b.startDate) || a.startTime!.localeCompare(b.startTime!) || KIND_RANK[a.kind] - KIND_RANK[b.kind]) ||
    a.title.localeCompare(b.title, 'ja') ||
    a.key.localeCompare(b.key)
  )
}

/** その日にかかるもの（並べる順） */
export function itemsOn(items: CalItem[], date: ISODate): CalItem[] {
  return items.filter((i) => i.startDate <= date && i.endDate >= date).sort(compareItems)
}

/** 横に並んだ日（月の1週・週表示の終日の欄）に置く帯 */
export interface BarSegment {
  item: CalItem
  col: number
  span: number
  /** 上から何段目か（0から） */
  lane: number
  /** 前・次の週へ続く */
  before: boolean
  after: boolean
}

/** 帯を、重ならないようにいちばん上の空いた段から詰める */
export function layoutBars(items: CalItem[], dates: ISODate[]): BarSegment[] {
  const first = dates[0]
  const last = dates[dates.length - 1]
  const taken: boolean[][] = []
  return items
    .filter((i) => i.startDate <= last && i.endDate >= first)
    .sort(compareItems)
    .map((item) => {
      const col = daysBetween(first, maxDate(item.startDate, first))
      const span = daysBetween(first, minDate(item.endDate, last)) - col + 1
      let lane = 0
      while (taken[lane]?.slice(col, col + span).some(Boolean)) lane += 1
      taken[lane] ??= []
      for (let c = col; c < col + span; c += 1) taken[lane][c] = true
      return { item, col, span, lane, before: item.startDate < first, after: item.endDate > last }
    })
}

export const toMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const toTime = (minutes: number): string => {
  const m = Math.max(0, Math.min(24 * 60 - 1, minutes))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 時間割の1日に置く箱。col / cols は、重なったときの左から何番目か */
export interface TimeBox {
  item: CalItem
  start: number
  end: number
  col: number
  cols: number
}

/** ToDo など終わりの時刻がないものの、時間割での長さ（分） */
const DEFAULT_MINUTES = 30
/** これより短い予定も、この長さがあるものとして重なりを避ける */
const MIN_MINUTES = 25

/** 時刻のあるものを時間割に並べる。重なるものは横に分ける */
export function layoutDay(items: CalItem[], date: ISODate): TimeBox[] {
  const boxes = items
    .filter((i) => !isAllDayItem(i) && i.startDate <= date && i.endDate >= date)
    .map((item) => {
      const start = item.startDate < date ? 0 : toMinutes(item.startTime!)
      const end = item.endDate > date ? 1440 : item.endTime === null ? start + DEFAULT_MINUTES : endMinutes(item.endTime)
      return { item, start, end: Math.min(1440, Math.max(end, start + MIN_MINUTES)), col: 0, cols: 1 }
    })
    .sort((a, b) => a.start - b.start || b.end - a.end || compareItems(a.item, b.item))

  let group: TimeBox[] = []
  let groupEnd = -1
  const close = () => {
    const cols = Math.max(0, ...group.map((b) => b.col)) + 1
    for (const b of group) b.cols = cols
    group = []
  }
  for (const box of boxes) {
    if (box.start >= groupEnd) {
      close()
      groupEnd = -1
    }
    const used = new Set(group.filter((b) => b.end > box.start).map((b) => b.col))
    while (used.has(box.col)) box.col += 1
    group.push(box)
    groupEnd = Math.max(groupEnd, box.end)
  }
  close()
  return boxes
}

/** 題名・場所・説明などから探す（空白で区切った語をすべて含むもの）。日付の順 */
export function searchItems(items: CalItem[], query: string): CalItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return items.filter((i) => words.every((w) => `${i.title}\n${i.text}`.toLowerCase().includes(w))).sort((a, b) => a.startDate.localeCompare(b.startDate) || compareItems(a, b))
}

/** 表示用：`終日`・`16:00〜17:30`・`22:00〜`（次の日へ）・`〜10:00`（前の日から） */
export function itemTimeText(item: CalItem, date: ISODate): string {
  if (item.startTime === null) return '終日'
  const starts = item.startDate === date
  const ends = item.endDate === date
  if (!starts && !ends) return '終日'
  const end = item.endTime === '00:00' ? '24:00' : item.endTime
  if (starts && ends) return end && end !== item.startTime ? `${item.startTime}〜${end}` : item.startTime
  return starts ? `${item.startTime}〜` : `〜${end ?? ''}`
}

// ---- 知らせる ----

export const TIMED_REMINDERS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080]
export const ALL_DAY_REMINDERS = [-540, 420, 900, 9540]

export function reminderLabel(minutes: number, allDay: boolean): string {
  if (allDay) {
    const days = Math.ceil(minutes / 1440)
    const at = toTime((((-minutes % 1440) + 1440) % 1440))
    const when = days <= 0 ? '当日' : days === 1 ? '前日' : days % 7 === 0 ? `${days / 7}週間前` : `${days}日前`
    return `${when}の ${at}`
  }
  if (minutes === 0) return '開始時刻'
  if (minutes % 10080 === 0) return `${minutes / 10080}週間前`
  if (minutes % 1440 === 0) return `${minutes / 1440}日前`
  if (minutes % 60 === 0) return `${minutes / 60}時間前`
  return `${minutes}分前`
}

export interface EventReminder {
  event: CalendarEvent
  startDate: ISODate
  at: number
}

/** from より後、to までに知らせる時刻が来た予定（古い順、同じ回は1つ）。書いた時点で過ぎていたものは知らせない */
export function dueEventReminders(events: CalendarEvent[], from: number, to: number, today: ISODate): EventReminder[] {
  const due = new Map<string, EventReminder>()
  for (const { event, startDate } of expandEvents(events.filter((e) => e.reminders.length > 0), addDays(today, -8), addDays(today, 29))) {
    const start = jstMs(startDate, event.startTime ?? '00:00')
    for (const minutes of event.reminders) {
      const at = start - minutes * 60_000
      if (at > Math.max(from, event.updatedAt) && at <= to) due.set(`${event.id}-${startDate}`, { event, startDate, at })
    }
  }
  return [...due.values()].sort((a, b) => a.at - b.at)
}
