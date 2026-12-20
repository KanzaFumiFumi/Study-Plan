import type { Exam, ISODate, Task } from './types.ts'
import { TYPE_PRIORITY } from './sort.ts'

/** カレンダーの1日の目印（v0.6〜、ホームの週の帯と月のカレンダー） */
export interface DayMark {
  /** 予定（試験・大会など）の数 */
  events: number
  /** 暗記の数 */
  memorize: number
  /** 暗記以外の未完了タスクの数 */
  tasks: number
}

/** 日付ごとの目印。アーカイブした教材のタスクは数えない */
export function calendarMarks(
  openTasks: Task[],
  exams: Exam[],
  hiddenMaterialIds: ReadonlySet<string> = new Set(),
): Map<ISODate, DayMark> {
  const marks = new Map<ISODate, DayMark>()
  const at = (date: ISODate) => {
    let mark = marks.get(date)
    if (!mark) {
      mark = { events: 0, memorize: 0, tasks: 0 }
      marks.set(date, mark)
    }
    return mark
  }
  for (const exam of exams) at(exam.date).events += 1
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
}

/**
 * 日付ごとの予定とタスク（v0.11〜、カレンダーの画面のマスに名前を出す）。
 * 数え方は calendarMarks と同じ：完了済みとアーカイブした教材のタスクは入れない。
 */
export function calendarDays(
  openTasks: Task[],
  exams: Exam[],
  hiddenMaterialIds: ReadonlySet<string> = new Set(),
): Map<ISODate, CalendarDay> {
  const days = new Map<ISODate, CalendarDay>()
  const at = (date: ISODate) => {
    let day = days.get(date)
    if (!day) {
      day = { exams: [], tasks: [], memorize: [] }
      days.set(date, day)
    }
    return day
  }
  for (const exam of exams) at(exam.date).exams.push(exam)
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
