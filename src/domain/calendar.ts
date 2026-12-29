import type { Exam, GoogleEvent, ISODate, Task } from './types.ts'

/** カレンダーの1日の目印（v0.6〜、ホームの週の帯と月のカレンダー） */
export interface DayMark {
  /** 試験・目標の数 */
  events: number
  /** カレンダーの予定の数（v0.15〜） */
  own: number
  /** 暗記の数 */
  memorize: number
  /** 暗記以外の未完了タスクの数 */
  tasks: number
  /** Google カレンダーの予定の数（v0.12〜） */
  google: number
}

/**
 * 日付ごとの目印。アーカイブした教材のタスクは数えない。
 * google は日付ごとの Google カレンダーの予定（v0.12〜、googleCalendar.ts の googleEventsByDate）、
 * own は日付ごとのカレンダーの予定の数（v0.15〜、events.ts の countEventsByDate）。
 */
export function calendarMarks(
  openTasks: Task[],
  exams: Exam[],
  hiddenMaterialIds: ReadonlySet<string> = new Set(),
  google: ReadonlyMap<ISODate, GoogleEvent[]> = new Map(),
  own: ReadonlyMap<ISODate, number> = new Map(),
): Map<ISODate, DayMark> {
  const marks = new Map<ISODate, DayMark>()
  const at = (date: ISODate) => {
    let mark = marks.get(date)
    if (!mark) {
      mark = { events: 0, own: 0, memorize: 0, tasks: 0, google: 0 }
      marks.set(date, mark)
    }
    return mark
  }
  for (const exam of exams) at(exam.date).events += 1
  for (const [date, events] of google) at(date).google = events.length
  for (const [date, count] of own) at(date).own = count
  for (const task of openTasks) {
    if (task.status !== 'open' || (task.materialId && hiddenMaterialIds.has(task.materialId))) continue
    if (task.type === 'memorize') at(task.dueDate).memorize += 1
    else at(task.dueDate).tasks += 1
  }
  return marks
}
