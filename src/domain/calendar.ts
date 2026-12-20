import type { Exam, GoogleEvent, ISODate, Task } from './types.ts'
import { TYPE_PRIORITY } from './sort.ts'

/** カレンダーの1日の目印（v0.6〜、ホームの週の帯と月のカレンダー） */
export interface DayMark {
  /** 予定（試験・大会など）の数 */
  events: number
  /** 暗記の数 */
  memorize: number
  /** 暗記以外の未完了タスクの数 */
  tasks: number
  /** Google カレンダーの予定の数（v0.12〜） */
  google: number
}

/**
 * 日付ごとの目印。アーカイブした教材のタスクは数えない。
 * google は日付ごとの Google カレンダーの予定（v0.12〜、googleCalendar.ts の googleEventsByDate）。
 */
export function calendarMarks(
  openTasks: Task[],
  exams: Exam[],
  hiddenMaterialIds: ReadonlySet<string> = new Set(),
  google: ReadonlyMap<ISODate, GoogleEvent[]> = new Map(),
): Map<ISODate, DayMark> {
  const marks = new Map<ISODate, DayMark>()
  const at = (date: ISODate) => {
    let mark = marks.get(date)
    if (!mark) {
      mark = { events: 0, memorize: 0, tasks: 0, google: 0 }
      marks.set(date, mark)
    }
    return mark
  }
  for (const exam of exams) at(exam.date).events += 1
  for (const [date, events] of google) at(date).google = events.length
  for (const task of openTasks) {
    if (task.status !== 'open' || (task.materialId && hiddenMaterialIds.has(task.materialId))) continue
    if (task.type === 'memorize') at(task.dueDate).memorize += 1
    else at(task.dueDate).tasks += 1
  }
  return marks
}

/** カレンダーの画面（v0.11〜）の1日の中身 */
export interface CalendarDay {
  /** その日の予定（名前の順） */
  exams: Exam[]
  /** 暗記以外の未完了タスク（今日の一覧と同じ種類の順、同じ種類は作った順） */
  tasks: Task[]
  /** 暗記の未完了タスク（作った順） */
  memorize: Task[]
  /** Google カレンダーの予定（v0.12〜。終日が先、ほかは始まる時刻の順） */
  google: GoogleEvent[]
}

/**
 * 日付ごとの予定とタスク（v0.11〜、カレンダーの画面のマスに名前を出す）。
 * 数え方は calendarMarks と同じ：完了済みとアーカイブした教材のタスクは入れない。google は calendarMarks と同じ。
 */
export function calendarDays(
  openTasks: Task[],
  exams: Exam[],
  hiddenMaterialIds: ReadonlySet<string> = new Set(),
  google: ReadonlyMap<ISODate, GoogleEvent[]> = new Map(),
): Map<ISODate, CalendarDay> {
  const days = new Map<ISODate, CalendarDay>()
  const at = (date: ISODate) => {
    let day = days.get(date)
    if (!day) {
      day = { exams: [], tasks: [], memorize: [], google: [] }
      days.set(date, day)
    }
    return day
  }
  for (const exam of exams) at(exam.date).exams.push(exam)
  for (const [date, events] of google) at(date).google = [...events]
  for (const task of openTasks) {
    if (task.status !== 'open' || (task.materialId && hiddenMaterialIds.has(task.materialId))) continue
    if (task.type === 'memorize') at(task.dueDate).memorize.push(task)
    else at(task.dueDate).tasks.push(task)
  }
  const byCreated = (a: Task, b: Task) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  for (const day of days.values()) {
    day.exams.sort((a, b) => a.name.localeCompare(b.name, 'ja') || a.id.localeCompare(b.id))
    day.tasks.sort((a, b) => TYPE_PRIORITY[a.type] - TYPE_PRIORITY[b.type] || byCreated(a, b))
    day.memorize.sort(byCreated)
  }
  return days
}
