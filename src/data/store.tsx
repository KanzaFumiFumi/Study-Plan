import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Timestamp, onSnapshot, query, where, type SnapshotMetadata } from 'firebase/firestore'
import { jstStartOfDayMs } from '../domain/date.ts'
import { visibleCalendars } from '../domain/events.ts'
import { expiredTrash, sortLabels } from '../domain/notes.ts'
import { sortMaterials } from '../domain/shelf.ts'
import { visibleTodoLists } from '../domain/todos.ts'
import {
  DEFAULT_SETTINGS,
  NO_CALENDAR_COLORS,
  hasUnits,
  type CalendarColors,
  type CalendarEvent,
  type CalendarInfo,
  type Exam,
  type GoogleCalendarCache,
  type Material,
  type Note,
  type NoteLabel,
  type Range,
  type Settings,
  type Task,
  type Todo,
  type TodoList,
  type Unit,
} from '../domain/types.ts'
import { useToday } from '../hooks/useToday.ts'
import { deleteNotesForever } from './commands.ts'
import {
  toCalendar,
  toCalendarColors,
  toEvent,
  toExam,
  toGoogleCalendar,
  toMaterial,
  toNote,
  toNoteLabel,
  toRange,
  toSettings,
  toTask,
  toTodo,
  toTodoList,
  toUnit,
} from './converters.ts'
import { reportDataError } from './errors.ts'
import {
  calendarColorsDoc,
  calendarsCol,
  eventsCol,
  examsCol,
  googleCalendarDoc,
  materialsCol,
  noteLabelsCol,
  notesCol,
  rangesCol,
  settingsDoc,
  tasksCol,
  todoListsCol,
  todosCol,
  unitsCol,
} from './paths.ts'

export interface DataValue {
  uid: string
  /** 最初の読み込み（キャッシュからでも可）が終わるまで true */
  loading: boolean
  materials: Material[]
  units: Unit[]
  ranges: Range[]
  exams: Exam[]
  /** 未完了のタスク */
  openTasks: Task[]
  /** 今日（日本時間）完了したタスク（v0.4〜、今日のチェックリストに済みとして出す）。それ以前の完了済みは JSON 書き出しのときだけ読む */
  doneToday: Task[]
  settings: Settings
  /** メモ（v0.8〜。ふだん・アーカイブ・ゴミ箱のすべて。添付の本体は含まない） */
  notes: Note[]
  /** メモのラベル（名前の順） */
  noteLabels: NoteLabel[]
  /** ToDo（v0.14〜。完了したものも、消すまで含む） */
  todos: Todo[]
  /** ToDo のリスト（並び順。「マイタスク」は必ずある） */
  todoLists: TodoList[]
  /** カレンダーの予定（v0.15〜。繰り返しは1つの予定のまま。展開は domain/events.ts） */
  events: CalendarEvent[]
  /** 自分のカレンダー（並び順。「マイカレンダー」と「誕生日」は必ずある） */
  calendars: CalendarInfo[]
  /** カレンダーの種類・Google のカレンダー・ToDo のリストに選んだ色（v0.17〜） */
  calendarColors: CalendarColors
  /** Google カレンダーから最後に同期した予定の写し（v0.12〜）。つないでいなければ null */
  googleCalendar: GoogleCalendarCache | null
  /** サーバーに届いていない書き込みがある（オフラインなど） */
  hasPendingWrites: boolean
}

const DataContext = createContext<DataValue | null>(null)

export function useData(): DataValue {
  const value = useContext(DataContext)
  if (!value) throw new Error('DataProvider の外で useData が呼ばれました')
  return value
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

/**
 * ログイン中のユーザーのデータを onSnapshot で購読してメモリに保持する。
 * 永続キャッシュがあるので、オフラインでも前回までのデータがすぐに表示される。
 */
export function DataProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [materials, setMaterials] = useState<Material[] | null>(null)
  const [unitsByMaterial, setUnitsByMaterial] = useState<Record<string, Unit[]>>({})
  const [rangesByMaterial, setRangesByMaterial] = useState<Record<string, Range[]>>({})
  const [exams, setExams] = useState<Exam[] | null>(null)
  const [openTasks, setOpenTasks] = useState<Task[] | null>(null)
  const [doneToday, setDoneToday] = useState<Task[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [noteLabels, setNoteLabels] = useState<NoteLabel[] | null>(null)
  const [todos, setTodos] = useState<Todo[] | null>(null)
  const [todoLists, setTodoLists] = useState<TodoList[] | null>(null)
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [calendars, setCalendars] = useState<CalendarInfo[] | null>(null)
  const [calendarColors, setCalendarColors] = useState<CalendarColors | null>(null)
  // undefined は読み込み前、null はドキュメントがない（Google カレンダーとつないでいない）
  const [googleCalendar, setGoogleCalendar] = useState<GoogleCalendarCache | null | undefined>(undefined)
  const today = useToday()
  const [pending, setPending] = useState<Record<string, boolean>>({})

  const trackPending = (key: string, metadata: SnapshotMetadata) =>
    setPending((prev) => (prev[key] === metadata.hasPendingWrites ? prev : { ...prev, [key]: metadata.hasPendingWrites }))

  useEffect(() => {
    const opts = { includeMetadataChanges: true }
    const unsubs = [
      onSnapshot(
        materialsCol(uid),
        opts,
        (snap) => {
          setMaterials(sortMaterials(snap.docs.map((d) => toMaterial(d.id, d.data()))))
          trackPending('materials', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        examsCol(uid),
        opts,
        (snap) => {
          setExams(snap.docs.map((d) => toExam(d.id, d.data())).sort((a, b) => a.date.localeCompare(b.date)))
          trackPending('exams', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        query(tasksCol(uid), where('status', '==', 'open')),
        opts,
        (snap) => {
          setOpenTasks(snap.docs.map((d) => toTask(d.id, d.data())))
          trackPending('tasks', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        settingsDoc(uid),
        opts,
        (snap) => {
          setSettings(toSettings(snap.data()))
          trackPending('settings', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        notesCol(uid),
        opts,
        (snap) => {
          setNotes(snap.docs.map((d) => toNote(d.id, d.data())))
          trackPending('notes', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        noteLabelsCol(uid),
        opts,
        (snap) => {
          setNoteLabels(sortLabels(snap.docs.map((d) => toNoteLabel(d.id, d.data()))))
          trackPending('noteLabels', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        todosCol(uid),
        opts,
        (snap) => {
          setTodos(snap.docs.map((d) => toTodo(d.id, d.data())))
          trackPending('todos', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        todoListsCol(uid),
        opts,
        (snap) => {
          setTodoLists(snap.docs.map((d) => toTodoList(d.id, d.data())))
          trackPending('todoLists', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        eventsCol(uid),
        opts,
        (snap) => {
          setEvents(snap.docs.map((d) => toEvent(d.id, d.data())))
          trackPending('events', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        calendarsCol(uid),
        opts,
        (snap) => {
          setCalendars(snap.docs.map((d) => toCalendar(d.id, d.data())))
          trackPending('calendars', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        calendarColorsDoc(uid),
        opts,
        (snap) => {
          setCalendarColors(toCalendarColors(snap.data()))
          trackPending('calendarColors', snap.metadata)
        },
        reportDataError,
      ),
      onSnapshot(
        googleCalendarDoc(uid),
        opts,
        (snap) => {
          const data = snap.data()
          setGoogleCalendar(data ? toGoogleCalendar(data) : null)
          trackPending('googleCalendar', snap.metadata)
        },
        reportDataError,
      ),
    ]
    return () => unsubs.forEach((unsub) => unsub())
  }, [uid])

  // 今日完了したタスク（日付が変わったら張り直す）。completedAt の範囲だけで絞るので複合インデックスは要らない
  useEffect(
    () =>
      onSnapshot(
        query(tasksCol(uid), where('completedAt', '>=', Timestamp.fromMillis(jstStartOfDayMs(today)))),
        (snap) => setDoneToday(snap.docs.map((d) => toTask(d.id, d.data())).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0))),
        reportDataError,
      ),
    [uid, today],
  )

  // ゴミ箱に入れて7日たったメモを完全に削除する（Keep と同じ。日付が変わるたび・開くたびに確かめる）
  const expiredIds = notes ? expiredTrash(notes, Date.now()).map((n) => n.id).join(',') : ''
  useEffect(() => {
    if (!expiredIds || !notes) return
    const ids = new Set(expiredIds.split(','))
    deleteNotesForever(uid, notes.filter((n) => ids.has(n.id)))
    // notes は expiredIds が変わったときだけ使えばよい（依存に入れると、メモを編集するたびに走ってしまう）
  }, [uid, expiredIds, today])

  // 単元・範囲は教材ごとのサブコレクションなので、教材の一覧に合わせて購読を張り直す
  const materialKeys = materials?.map((m) => `${m.id}:${m.kind}`).join(',') ?? ''
  useEffect(() => {
    if (!materialKeys) return
    const unsubs = materialKeys.split(',').map((key) => {
      const [materialId, kind] = key.split(':')
      if (kind === 'memorize') {
        return onSnapshot(
          rangesCol(uid, materialId),
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => toRange(d.id, materialId, d.data())).sort(byOrder)
            setRangesByMaterial((prev) => ({ ...prev, [materialId]: list }))
            trackPending(`ranges:${materialId}`, snap.metadata)
          },
          reportDataError,
        )
      }
      return onSnapshot(
        unitsCol(uid, materialId),
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => toUnit(d.id, materialId, d.data())).sort(byOrder)
          setUnitsByMaterial((prev) => ({ ...prev, [materialId]: list }))
          trackPending(`units:${materialId}`, snap.metadata)
        },
        reportDataError,
      )
    })
    return () => unsubs.forEach((unsub) => unsub())
  }, [uid, materialKeys])

  // 「読み込み中」は最初の1回だけ。教材を追加したときなどに画面が作り直されないようにする
  const [initialLoaded, setInitialLoaded] = useState(false)
  const allLoaded =
    !!materials &&
    !!exams &&
    !!openTasks &&
    !!settings &&
    !!notes &&
    !!noteLabels &&
    !!todos &&
    !!todoLists &&
    !!events &&
    !!calendars &&
    !!calendarColors &&
    googleCalendar !== undefined &&
    materials.every((m) =>
      m.kind === 'memorize' ? rangesByMaterial[m.id] !== undefined : unitsByMaterial[m.id] !== undefined,
    )
  useEffect(() => {
    if (allLoaded) setInitialLoaded(true)
  }, [allLoaded])

  const value = useMemo<DataValue>(() => {
    const mats = materials ?? []
    return {
      uid,
      loading: !initialLoaded,
      materials: mats,
      units: mats.flatMap((m) => (hasUnits(m.kind) ? (unitsByMaterial[m.id] ?? []) : [])),
      ranges: mats.flatMap((m) => (m.kind === 'memorize' ? (rangesByMaterial[m.id] ?? []) : [])),
      exams: exams ?? [],
      openTasks: openTasks ?? [],
      doneToday,
      settings: settings ?? DEFAULT_SETTINGS,
      notes: notes ?? [],
      noteLabels: noteLabels ?? [],
      todos: todos ?? [],
      todoLists: visibleTodoLists(todoLists ?? []),
      events: events ?? [],
      calendars: visibleCalendars(calendars ?? []),
      calendarColors: calendarColors ?? NO_CALENDAR_COLORS,
      googleCalendar: googleCalendar ?? null,
      hasPendingWrites: Object.values(pending).some(Boolean),
    }
  }, [
    uid,
    initialLoaded,
    materials,
    unitsByMaterial,
    rangesByMaterial,
    exams,
    openTasks,
    doneToday,
    settings,
    notes,
    noteLabels,
    todos,
    todoLists,
    events,
    calendars,
    calendarColors,
    googleCalendar,
    pending,
  ])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
