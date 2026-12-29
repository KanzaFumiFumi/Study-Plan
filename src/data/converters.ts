import { Timestamp, type DocumentData } from 'firebase/firestore'
import { isISODate } from '../domain/date.ts'
import {
  DEFAULT_SETTINGS,
  DEFAULT_TARGET_LAPS,
  NOTE_BACKGROUNDS,
  NOTE_COLORS,
  EVENT_COLORS,
  type AttachmentSummary,
  type CalendarColors,
  type CalendarEvent,
  type CalendarInfo,
  type ChecklistItem,
  type Note,
  type NoteBackground,
  type NoteColor,
  type NoteLabel,
  type CompletionBefore,
  type EventColor,
  type Exam,
  type GoogleCalendarCache,
  type GoogleCalendarInfo,
  type GoogleEvent,
  type Material,
  type MemorizeResult,
  type NewTask,
  type Range,
  type RangeRef,
  type RepeatRule,
  type Settings,
  type Task,
  type TaskResult,
  type TaskType,
  type Todo,
  type TodoList,
  type TodoSort,
  type Unit,
  type UnitRef,
} from '../domain/types.ts'

// Firestore のドキュメント ⇔ domain の型。欠けたフィールドがあっても落ちないよう既定値で補う。
// Timestamp は domain ではミリ秒で扱う。

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const dateOrNull = (v: unknown): string | null => (isISODate(v) ? v : null)
const millis = (v: unknown): number | null =>
  v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : null

function memorizeResult(v: unknown): MemorizeResult | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  return { known: num(o.known, 0), half: num(o.half, 0), unknown: num(o.unknown, 0) }
}

function taskResult(v: unknown): TaskResult | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.remainingMarks === 'number') return { remainingMarks: o.remainingMarks }
  return memorizeResult(o)
}

const TASK_TYPES: TaskType[] = ['first', 'cycle', 'exam', 'redo', 'memorize', 'assignment']

export function toMaterial(id: string, d: DocumentData): Material {
  const createdAt = millis(d.createdAt) ?? 0
  return {
    id,
    name: str(d.name),
    subject: str(d.subject),
    // v0.9 までの「復習系」（'review'）は周回系として読む（v0.10 で周回系にまとめた）
    kind: d.kind === 'memorize' ? 'memorize' : 'cycle',
    archived: d.archived === true,
    // order は v0.4 で追加。v0.3 までの教材にはないので、作った時刻を並び順として使う
    order: num(d.order, createdAt),
    // targetLaps は v0.6 で追加（暗記系の目標の周回数）
    targetLaps: typeof d.targetLaps === 'number' && Number.isInteger(d.targetLaps) && d.targetLaps >= 1 ? d.targetLaps : DEFAULT_TARGET_LAPS,
    createdAt,
  }
}

export function toUnit(id: string, materialId: string, d: DocumentData): Unit {
  return {
    id,
    materialId,
    name: str(d.name),
    order: num(d.order, 0),
    lapCount: num(d.lapCount, 0),
    remainingMarks: numOrNull(d.remainingMarks),
    graduated: d.graduated === true,
    lastDoneAt: dateOrNull(d.lastDoneAt),
  }
}

export function toRange(id: string, materialId: string, d: DocumentData): Range {
  // v0.6 で暗記の仕組みを変えた。v0.5 までの started・step・nextReviewAt・lastResult は読まない（データには残る）
  return {
    id,
    materialId,
    label: str(d.label),
    order: num(d.order, 0),
    lapCount: num(d.lapCount, 0),
    lastDoneAt: dateOrNull(d.lastDoneAt),
  }
}

export function toExam(id: string, d: DocumentData): Exam {
  const unitRefs: unknown[] = Array.isArray(d.unitRefs) ? d.unitRefs : []
  // rangeRefs と leadDays は v0.2 で追加。v0.1 の予定にはないので既定値で補う
  const rangeRefs: unknown[] = Array.isArray(d.rangeRefs) ? d.rangeRefs : []
  return {
    id,
    name: str(d.name),
    category: str(d.category),
    date: dateOrNull(d.date) ?? '1970-01-01',
    unitRefs: unitRefs
      .filter((r): r is UnitRef => !!r && typeof r === 'object' && 'materialId' in r && 'unitId' in r)
      .map((r) => ({ materialId: String(r.materialId), unitId: String(r.unitId) })),
    rangeRefs: rangeRefs
      .filter((r): r is RangeRef => !!r && typeof r === 'object' && 'materialId' in r && 'rangeId' in r)
      .map((r) => ({ materialId: String(r.materialId), rangeId: String(r.rangeId) })),
    leadDays: typeof d.leadDays === 'number' && Number.isInteger(d.leadDays) && d.leadDays >= 0 ? d.leadDays : null,
  }
}

export function toTask(id: string, d: DocumentData): Task {
  return {
    id,
    type: TASK_TYPES.includes(d.type) ? d.type : 'redo',
    title: str(d.title),
    materialId: typeof d.materialId === 'string' ? d.materialId : null,
    unitId: typeof d.unitId === 'string' ? d.unitId : null,
    rangeId: typeof d.rangeId === 'string' ? d.rangeId : null,
    examIds: Array.isArray(d.examIds) ? d.examIds.filter((x: unknown) => typeof x === 'string') : [],
    dueDate: dateOrNull(d.dueDate) ?? '1970-01-01',
    status: d.status === 'done' ? 'done' : 'open',
    completedAt: millis(d.completedAt),
    createdAt: millis(d.createdAt) ?? 0,
    result: taskResult(d.result),
    plannedFor: dateOrNull(d.plannedFor),
    // ここから下は v0.5 で追加。それより前のタスクにはないので null / false で補う
    lap: numOrNull(d.lap),
    before: completionBefore(d.before),
    createdBy: typeof d.createdBy === 'string' ? d.createdBy : null,
    archived: d.archived === true,
  }
}

function completionBefore(v: unknown): CompletionBefore | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const before: CompletionBefore = {}
  if (o.unit && typeof o.unit === 'object') {
    const u = o.unit as Record<string, unknown>
    before.unit = {
      lapCount: num(u.lapCount, 0),
      remainingMarks: numOrNull(u.remainingMarks),
      graduated: u.graduated === true,
      lastDoneAt: dateOrNull(u.lastDoneAt),
    }
  }
  // 範囲は v0.6 の形（lapCount）だけ読む。v0.5 の形（step など）は周回数を数えていないので戻すものがない
  if (o.range && typeof o.range === 'object' && typeof (o.range as Record<string, unknown>).lapCount === 'number') {
    const r = o.range as Record<string, unknown>
    before.range = { lapCount: num(r.lapCount, 0), lastDoneAt: dateOrNull(r.lastDoneAt) }
  }
  return before.unit || before.range ? before : null
}

export function toSettings(d: DocumentData | undefined): Settings {
  if (!d) return DEFAULT_SETTINGS
  // v0.5 までの memorizeIntervals（暗記の復習間隔）は v0.6 でなくしたので読まない
  return {
    cycleIntervalDays: num(d.cycleIntervalDays, DEFAULT_SETTINGS.cycleIntervalDays),
    examLeadDays: num(d.examLeadDays, DEFAULT_SETTINGS.examLeadDays),
  }
}

/** 新しいタスクを保存する形にする */
export function newTaskData(task: NewTask, now: number): DocumentData {
  return {
    ...task,
    status: 'open',
    completedAt: null,
    createdAt: Timestamp.fromMillis(now),
    result: null,
    plannedFor: null,
    lap: null,
    before: null,
    createdBy: task.createdBy ?? null,
    archived: false,
  }
}

/** タスクの部分更新を保存する形にする（ミリ秒 → Timestamp） */
export function taskPatchData(patch: Partial<Omit<Task, 'id'>>): DocumentData {
  const data: DocumentData = { ...patch }
  if (typeof patch.completedAt === 'number') data.completedAt = Timestamp.fromMillis(patch.completedAt)
  if (typeof patch.createdAt === 'number') data.createdAt = Timestamp.fromMillis(patch.createdAt)
  return data
}

// ---- メモ（v0.8〜） ----

const NOTE_COLOR_VALUES = new Set<NoteColor>(NOTE_COLORS.map((c) => c.value))
const NOTE_BACKGROUND_VALUES = new Set<NoteBackground>(NOTE_BACKGROUNDS.map((b) => b.value))
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function checklistItems(v: unknown): ChecklistItem[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x, i) => ({ id: str(x.id, `item${i}`), text: str(x.text), checked: x.checked === true, indent: x.indent === true }))
}

function attachmentSummaries(v: unknown): AttachmentSummary[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof x.id === 'string')
    .map((x) => ({
      id: String(x.id),
      kind: x.kind === 'drawing' || x.kind === 'audio' ? x.kind : 'image',
      thumb: typeof x.thumb === 'string' ? x.thumb : null,
      width: numOrNull(x.width),
      height: numOrNull(x.height),
      durationSec: numOrNull(x.durationSec),
    }))
}

export function toNote(id: string, d: DocumentData): Note {
  const createdAt = millis(d.createdAt) ?? 0
  return {
    id,
    kind: d.kind === 'checklist' ? 'checklist' : 'text',
    title: str(d.title),
    html: str(d.html),
    text: str(d.text),
    items: checklistItems(d.items),
    color: NOTE_COLOR_VALUES.has(d.color) ? d.color : 'default',
    background: NOTE_BACKGROUND_VALUES.has(d.background) ? d.background : 'none',
    pinned: d.pinned === true,
    archived: d.archived === true,
    trashedAt: millis(d.trashedAt),
    labelIds: strings(d.labelIds),
    materialIds: strings(d.materialIds),
    examIds: strings(d.examIds),
    attachments: attachmentSummaries(d.attachments),
    order: num(d.order, -createdAt),
    createdAt,
    updatedAt: millis(d.updatedAt) ?? createdAt,
  }
}

/** メモを保存する形にする（ミリ秒 → Timestamp、id は含めない） */
export function noteData(note: Note): DocumentData {
  const { id: _id, ...rest } = note
  return {
    ...rest,
    trashedAt: note.trashedAt === null ? null : Timestamp.fromMillis(note.trashedAt),
    createdAt: Timestamp.fromMillis(note.createdAt),
    updatedAt: Timestamp.fromMillis(note.updatedAt),
  }
}

export function toNoteLabel(id: string, d: DocumentData): NoteLabel {
  return { id, name: str(d.name), createdAt: millis(d.createdAt) ?? 0 }
}

// ---- 繰り返し・ToDo（v0.14〜） ----

export function toRepeat(v: unknown): RepeatRule | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (o.freq !== 'day' && o.freq !== 'week' && o.freq !== 'month' && o.freq !== 'year') return null
  const end = (o.end && typeof o.end === 'object' ? o.end : {}) as Record<string, unknown>
  return {
    freq: o.freq,
    interval: Math.max(1, Math.floor(num(o.interval, 1))),
    weekdays: Array.isArray(o.weekdays) ? o.weekdays.filter((w): w is number => Number.isInteger(w) && w >= 0 && w <= 6) : [],
    monthly: o.monthly === 'nth' || o.monthly === 'last' ? o.monthly : 'day',
    end:
      end.type === 'until' && isISODate(end.date)
        ? { type: 'until', date: end.date }
        : end.type === 'count' && typeof end.count === 'number' && end.count >= 1
          ? { type: 'count', count: Math.floor(end.count) }
          : { type: 'never' },
  }
}

const TODO_SORTS: TodoSort[] = ['manual', 'date', 'deadline', 'starred', 'title']

export function toTodoList(id: string, d: DocumentData): TodoList {
  const createdAt = millis(d.createdAt) ?? 0
  return { id, name: str(d.name, 'リスト'), order: num(d.order, createdAt), sort: TODO_SORTS.includes(d.sort) ? d.sort : 'manual', createdAt }
}

export function todoListData({ id: _id, ...list }: TodoList): DocumentData {
  return { ...list, createdAt: Timestamp.fromMillis(list.createdAt) }
}

export function toTodo(id: string, d: DocumentData): Todo {
  const createdAt = millis(d.createdAt) ?? 0
  const date = dateOrNull(d.date)
  return {
    id,
    listId: str(d.listId, 'default'),
    parentId: typeof d.parentId === 'string' ? d.parentId : null,
    title: str(d.title),
    details: str(d.details),
    date,
    time: date ? timeOrNull(d.time) : null,
    deadline: dateOrNull(d.deadline),
    repeat: date ? toRepeat(d.repeat) : null,
    repeatStart: dateOrNull(d.repeatStart),
    starred: d.starred === true,
    starredAt: millis(d.starredAt),
    done: d.done === true,
    completedAt: millis(d.completedAt),
    createdFrom: typeof d.createdFrom === 'string' ? d.createdFrom : null,
    noteId: typeof d.noteId === 'string' ? d.noteId : null,
    order: num(d.order, 0),
    createdAt,
    updatedAt: millis(d.updatedAt) ?? createdAt,
  }
}

/** ToDo（一部でもよい）を保存する形にする（ミリ秒 → Timestamp、id は含めない） */
export function todoData(patch: Partial<Todo>): DocumentData {
  const { id: _id, ...data } = patch as DocumentData
  for (const key of ['starredAt', 'completedAt', 'createdAt', 'updatedAt'] as const) {
    if (typeof patch[key] === 'number') data[key] = Timestamp.fromMillis(patch[key])
  }
  return data
}

// ---- カレンダーの予定（v0.15〜） ----

const COLOR_VALUES = new Set<EventColor>(EVENT_COLORS.map((c) => c.value))
const eventColor = (v: unknown): EventColor | null => (COLOR_VALUES.has(v as EventColor) ? (v as EventColor) : null)

/** 知らない色や壊れた値は捨てる */
function colorMap(v: unknown): Record<string, EventColor> {
  if (!v || typeof v !== 'object') return {}
  return Object.fromEntries(Object.entries(v).flatMap(([k, c]) => (eventColor(c) ? [[k, eventColor(c)!]] : [])))
}

export function toCalendarColors(d: DocumentData | undefined): CalendarColors {
  return { layers: colorMap(d?.layers), google: colorMap(d?.google), lists: colorMap(d?.lists) }
}

export function toCalendar(id: string, d: DocumentData): CalendarInfo {
  const createdAt = millis(d.createdAt) ?? 0
  return { id, name: str(d.name, 'カレンダー'), color: eventColor(d.color) ?? 'gold', order: num(d.order, createdAt), createdAt }
}

export function calendarData({ id: _id, ...calendar }: CalendarInfo): DocumentData {
  return { ...calendar, createdAt: Timestamp.fromMillis(calendar.createdAt) }
}

export function toEvent(id: string, d: DocumentData): CalendarEvent {
  const createdAt = millis(d.createdAt) ?? 0
  const startDate = dateOrNull(d.startDate) ?? '1970-01-01'
  const endDate = dateOrNull(d.endDate)
  const startTime = timeOrNull(d.startTime)
  return {
    id,
    calendarId: str(d.calendarId, 'default'),
    title: str(d.title),
    startDate,
    endDate: endDate && endDate >= startDate ? endDate : startDate,
    startTime,
    endTime: startTime ? (timeOrNull(d.endTime) ?? startTime) : null,
    location: str(d.location),
    description: str(d.description),
    color: eventColor(d.color),
    reminders: Array.isArray(d.reminders) ? d.reminders.filter((m): m is number => typeof m === 'number' && Number.isFinite(m)) : [],
    busy: d.busy !== false,
    repeat: toRepeat(d.repeat),
    exdates: Array.isArray(d.exdates) ? d.exdates.filter(isISODate) : [],
    seriesId: typeof d.seriesId === 'string' ? d.seriesId : null,
    originalDate: dateOrNull(d.originalDate),
    createdAt,
    updatedAt: millis(d.updatedAt) ?? createdAt,
  }
}

export function eventData({ id: _id, ...event }: CalendarEvent): DocumentData {
  return { ...event, createdAt: Timestamp.fromMillis(event.createdAt), updatedAt: Timestamp.fromMillis(event.updatedAt) }
}

// ---- Google カレンダー（v0.12〜） ----

const timeOrNull = (v: unknown): string | null => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null)

function googleCalendars(v: unknown): GoogleCalendarInfo[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof x.id === 'string')
    .map((x) => ({ id: String(x.id), name: str(x.name, String(x.id)), primary: x.primary === true, shown: x.shown === true }))
}

function googleEvents(v: unknown): GoogleEvent[] {
  if (!Array.isArray(v)) return []
  return v
    .filter(
      (x): x is Record<string, unknown> =>
        !!x && typeof x === 'object' && typeof x.id === 'string' && typeof x.calendarId === 'string' && isISODate(x.startDate),
    )
    .map((x) => {
      const startDate = x.startDate as string
      const endDate = dateOrNull(x.endDate)
      return {
        id: String(x.id),
        calendarId: String(x.calendarId),
        title: str(x.title),
        startDate,
        endDate: endDate && endDate >= startDate ? endDate : startDate,
        startTime: timeOrNull(x.startTime),
        endTime: timeOrNull(x.endTime),
      }
    })
}

export function toGoogleCalendar(d: DocumentData): GoogleCalendarCache {
  return {
    syncedAt: millis(d.syncedAt) ?? 0,
    rangeStart: dateOrNull(d.rangeStart) ?? '1970-01-01',
    rangeEnd: dateOrNull(d.rangeEnd) ?? '1970-01-01',
    calendars: googleCalendars(d.calendars),
    events: googleEvents(d.events),
    truncated: d.truncated === true,
  }
}

/** Google カレンダーの写しを保存する形にする（ミリ秒 → Timestamp） */
export function googleCalendarData(cache: GoogleCalendarCache): DocumentData {
  return { ...cache, syncedAt: Timestamp.fromMillis(cache.syncedAt) }
}
