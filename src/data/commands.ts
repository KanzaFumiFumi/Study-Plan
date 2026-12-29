import {
  Timestamp,
  doc,
  getDocs,
  getDocsFromServer,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type WriteBatch,
} from 'firebase/firestore'
import { db } from '../firebase.ts'
import type { ChangeSet } from '../domain/changeset.ts'
import {
  hasUnits,
  type AttachmentKind,
  type CalendarColors,
  type CalendarInfo,
  type Exam,
  type GoogleCalendarCache,
  type GoogleCalendarInfo,
  type MaterialKind,
  type Note,
  type NoteLabel,
  type Settings,
  type Todo,
  type TodoList,
} from '../domain/types.ts'
import type { EventChanges } from '../domain/events.ts'
import type { TodoChanges } from '../domain/todos.ts'
import { calendarData, eventData, googleCalendarData, newTaskData, noteData, taskPatchData, todoData, todoListData } from './converters.ts'
import { reportDataError } from './errors.ts'
import {
  attachmentDoc,
  attachmentsCol,
  noteDoc,
  noteLabelDoc,
  noteLabelsCol,
  notesCol,
  calendarColorsDoc,
  calendarDoc,
  calendarsCol,
  eventDoc,
  eventsCol,
  examDoc,
  examsCol,
  googleCalendarDoc,
  materialDoc,
  materialsCol,
  rangeDoc,
  rangesCol,
  settingsDoc,
  taskDoc,
  tasksCol,
  todoDoc,
  todoListDoc,
  todoListsCol,
  todosCol,
  unitDoc,
  unitsCol,
} from './paths.ts'

// Firestore への書き込み。すべて writeBatch で行う（トランザクションはオフラインで使えないため）。
// commit() はサーバーに届くまで resolve しないので await しない。ローカルのキャッシュと画面には即座に反映される。

/** 1つの writeBatch の上限（500件）に近づいたら新しい batch に分ける */
class Writer {
  private batches: WriteBatch[] = [writeBatch(db)]
  private count = 0

  private next(): WriteBatch {
    if (this.count >= 450) {
      this.batches.push(writeBatch(db))
      this.count = 0
    }
    this.count += 1
    return this.batches[this.batches.length - 1]
  }

  set(ref: DocumentReference, data: DocumentData) {
    this.next().set(ref, data)
  }
  update(ref: DocumentReference, data: DocumentData) {
    this.next().update(ref, data)
  }
  delete(ref: DocumentReference) {
    this.next().delete(ref)
  }
  commit() {
    for (const batch of this.batches) batch.commit().catch(reportDataError)
  }
}

function addChangeSet(w: Writer, uid: string, cs: ChangeSet, now: number) {
  // 同時に作ったタスクも作った順に並ぶよう、createdAt を1ミリ秒ずつずらす
  cs.createTasks.forEach((task, i) => w.set(doc(tasksCol(uid)), newTaskData(task, now + i)))
  for (const { id, patch } of cs.updateTasks) w.update(taskDoc(uid, id), taskPatchData(patch))
  for (const id of cs.deleteTasks) w.delete(taskDoc(uid, id))
  for (const { materialId, unitId, patch } of cs.updateUnits) w.update(unitDoc(uid, materialId, unitId), patch)
  for (const { materialId, rangeId, patch } of cs.updateRanges) w.update(rangeDoc(uid, materialId, rangeId), patch)
  for (const { id, patch } of cs.updateExams) w.update(examDoc(uid, id), patch)
}

/** タスク生成ロジックの結果を保存する */
export function saveChangeSet(uid: string, cs: ChangeSet): void {
  const w = new Writer()
  addChangeSet(w, uid, cs, Date.now())
  w.commit()
}

// ---- 設定 ----

export function saveSettings(uid: string, settings: Settings): void {
  const w = new Writer()
  w.set(settingsDoc(uid), { ...settings })
  w.commit()
}

// ---- 予定（試験・大会・旅行など。保存先は exams のまま） ----

/** 新しい予定のIDを先に採番する（タスクの examIds に入れるため） */
export function newExamId(uid: string): string {
  return doc(examsCol(uid)).id
}

/** 予定を保存する。cs は applyExamSave の結果（タスクの作成・まとめ・範囲外し） */
export function saveExam(uid: string, exam: Exam, cs: ChangeSet): void {
  const w = new Writer()
  const { id, ...data } = exam
  w.set(examDoc(uid, id), data)
  addChangeSet(w, uid, cs, Date.now())
  w.commit()
}

/** 予定を削除する。cs は applyExamDelete の結果（未完了タスクの examIds から外す） */
export function deleteExam(uid: string, examId: string, cs: ChangeSet): void {
  const w = new Writer()
  w.delete(examDoc(uid, examId))
  addChangeSet(w, uid, cs, Date.now())
  w.commit()
}

// ---- 教材・単元・範囲 ----

const newUnitData = (name: string, order: number) => ({
  name,
  order,
  lapCount: 0,
  remainingMarks: null,
  graduated: false,
  lastDoneAt: null,
})

const newRangeData = (label: string, order: number) => ({
  label,
  order,
  lapCount: 0,
  lastDoneAt: null,
})

/** 教材を追加する。lines は単元名（周回系）または範囲名（暗記系）。追加した教材のIDを返す */
export function addMaterial(
  uid: string,
  input: { name: string; subject: string; kind: MaterialKind; targetLaps: number },
  lines: string[],
): string {
  const w = new Writer()
  const ref = doc(materialsCol(uid))
  const now = Timestamp.now()
  // 並び順は作った時刻（並べ替えた教材は 0, 1, 2… になるので、新しい教材はその下に入る）
  w.set(ref, { ...input, archived: false, order: now.toMillis(), createdAt: now })
  addChildren(w, uid, ref.id, input.kind, lines, 0)
  w.commit()
  return ref.id
}

/** 本棚の並び順を保存する（v0.4〜）。orderedIds の順に order = 0, 1, 2… をつける */
export function reorderMaterials(uid: string, orderedIds: string[]): void {
  const w = new Writer()
  orderedIds.forEach((id, i) => w.update(materialDoc(uid, id), { order: i }))
  w.commit()
}

export function updateMaterial(
  uid: string,
  materialId: string,
  patch: Partial<{ name: string; subject: string; archived: boolean; targetLaps: number }>,
): void {
  const w = new Writer()
  w.update(materialDoc(uid, materialId), patch)
  w.commit()
}

function addChildren(w: Writer, uid: string, materialId: string, kind: MaterialKind, lines: string[], startOrder: number) {
  lines.forEach((line, i) => {
    if (hasUnits(kind)) w.set(doc(unitsCol(uid, materialId)), newUnitData(line, startOrder + i))
    else w.set(doc(rangesCol(uid, materialId)), newRangeData(line, startOrder + i))
  })
}

/** 単元・範囲をまとめて追加する（startOrder から順番をつける） */
export function addChildrenToMaterial(
  uid: string,
  materialId: string,
  kind: MaterialKind,
  lines: string[],
  startOrder: number,
): void {
  const w = new Writer()
  addChildren(w, uid, materialId, kind, lines, startOrder)
  w.commit()
}

export function renameUnit(uid: string, materialId: string, unitId: string, name: string): void {
  const w = new Writer()
  w.update(unitDoc(uid, materialId, unitId), { name })
  w.commit()
}

/** 単元を削除する。cs は deleteUnitChanges の結果（未完了タスクの削除・予定の範囲から外す） */
export function deleteUnit(uid: string, materialId: string, unitId: string, cs: ChangeSet): void {
  const w = new Writer()
  w.delete(unitDoc(uid, materialId, unitId))
  addChangeSet(w, uid, cs, Date.now())
  w.commit()
}

export function renameRange(uid: string, materialId: string, rangeId: string, label: string): void {
  const w = new Writer()
  w.update(rangeDoc(uid, materialId, rangeId), { label })
  w.commit()
}

/** 範囲を削除する。cs は deleteRangeChanges の結果（未完了タスクの削除・予定の範囲から外す） */
export function deleteRange(uid: string, materialId: string, rangeId: string, cs: ChangeSet): void {
  const w = new Writer()
  w.delete(rangeDoc(uid, materialId, rangeId))
  addChangeSet(w, uid, cs, Date.now())
  w.commit()
}

// ---- ToDo（v0.14〜） ----

export function newTodoId(uid: string): string {
  return doc(todosCol(uid)).id
}

/** ToDo を1つ保存する（新しい ToDo も、詳細の画面の自動保存も） */
export function saveTodo(uid: string, todo: Todo): void {
  const w = new Writer()
  w.set(todoDoc(uid, todo.id), todoData(todo))
  w.commit()
}

/** domain の計算結果（完了・並べ替え・削除など）を保存する */
export function saveTodoChanges(uid: string, changes: TodoChanges): void {
  const w = new Writer()
  for (const todo of changes.create) w.set(todoDoc(uid, todo.id), todoData(todo))
  for (const { id, patch } of changes.update) w.update(todoDoc(uid, id), todoData(patch))
  for (const id of changes.remove) w.delete(todoDoc(uid, id))
  w.commit()
}

export function newTodoListId(uid: string): string {
  return doc(todoListsCol(uid)).id
}

/** リストを保存する（新しいリスト・名前・並べ方・並び順）。「マイタスク」も、変えたときに初めて保存される */
export function saveTodoLists(uid: string, lists: TodoList[]): void {
  const w = new Writer()
  for (const list of lists) w.set(todoListDoc(uid, list.id), todoListData(list))
  w.commit()
}

/** リストを、中の ToDo ごと消す */
export function deleteTodoList(uid: string, listId: string, todoIds: string[]): void {
  const w = new Writer()
  w.delete(todoListDoc(uid, listId))
  for (const id of todoIds) w.delete(todoDoc(uid, id))
  w.commit()
}

// ---- カレンダーの予定（v0.15〜） ----

export function newEventId(uid: string): string {
  return doc(eventsCol(uid)).id
}

/** 予定の追加・編集・削除（繰り返しでは、いくつかの予定が一緒に変わる） */
export function saveEventChanges(uid: string, changes: EventChanges): void {
  const w = new Writer()
  for (const event of changes.set) w.set(eventDoc(uid, event.id), eventData(event))
  for (const id of changes.remove) w.delete(eventDoc(uid, id))
  w.commit()
}

export function newCalendarId(uid: string): string {
  return doc(calendarsCol(uid)).id
}

/** 自分のカレンダーを保存する（新しいカレンダー・名前・色） */
export function saveCalendar(uid: string, calendar: CalendarInfo): void {
  const w = new Writer()
  w.set(calendarDoc(uid, calendar.id), calendarData(calendar))
  w.commit()
}

/** 種類・Google のカレンダー・ToDo のリストの色を保存する（v0.17〜。カレンダーIDに「.」が入るので、一部の更新ではなく丸ごと） */
export function saveCalendarColors(uid: string, colors: CalendarColors): void {
  const w = new Writer()
  w.set(calendarColorsDoc(uid), { ...colors })
  w.commit()
}

/** カレンダーを、中の予定ごと消す */
export function deleteCalendar(uid: string, calendarId: string, eventIds: string[]): void {
  const w = new Writer()
  w.delete(calendarDoc(uid, calendarId))
  for (const id of eventIds) w.delete(eventDoc(uid, id))
  w.commit()
}

// ---- Google カレンダー（v0.12〜、読み込んだ予定の写し） ----

/** 同期した結果を保存する（前の写しを置き換える） */
export function saveGoogleCalendar(uid: string, cache: GoogleCalendarCache): void {
  const w = new Writer()
  w.set(googleCalendarDoc(uid), googleCalendarData(cache))
  w.commit()
}

/** カレンダーごとの表示・非表示を保存する（予定はそのまま。表示を増やしたカレンダーの予定は、次の同期で読む） */
export function saveGoogleCalendarsShown(uid: string, calendars: GoogleCalendarInfo[]): void {
  const w = new Writer()
  w.update(googleCalendarDoc(uid), { calendars })
  w.commit()
}

/** 連携をやめる：読み込んだ予定の写しを消す（Google カレンダーの予定は消えない） */
export function clearGoogleCalendar(uid: string): void {
  const w = new Writer()
  w.delete(googleCalendarDoc(uid))
  w.commit()
}

// ---- リセット（v0.7〜） ----

/**
 * 全データを消す（設定の「リセット」）：教材（単元・範囲も）・予定・タスク（完了済みも）・メモ（添付も）・メモのラベル・設定・
 * ToDo とそのリスト（v0.14〜）・カレンダーの予定（v0.15〜）・Google カレンダーから読み込んだ予定の写し（v0.12〜）。
 * 消し残しがないよう、サーバーから一覧を読んでから消す。オフラインでは読めないので失敗する（エラーを投げる）。
 * ほかの書き込みと違い、すべて消し終わるまで待つ（画面で「消しています…」を出すため）。消した件数を返す。
 */
export async function resetAllData(uid: string): Promise<number> {
  const [materials, exams, tasks, notes, labels, todos, todoLists, events, calendars] = await Promise.all([
    getDocsFromServer(materialsCol(uid)),
    getDocsFromServer(examsCol(uid)),
    getDocsFromServer(tasksCol(uid)),
    getDocsFromServer(notesCol(uid)),
    getDocsFromServer(noteLabelsCol(uid)),
    getDocsFromServer(todosCol(uid)),
    getDocsFromServer(todoListsCol(uid)),
    getDocsFromServer(eventsCol(uid)),
    getDocsFromServer(calendarsCol(uid)),
  ])
  const children = await Promise.all([
    ...materials.docs.flatMap((m) => [getDocsFromServer(unitsCol(uid, m.id)), getDocsFromServer(rangesCol(uid, m.id))]),
    ...notes.docs.map((n) => getDocsFromServer(attachmentsCol(uid, n.id))),
  ])
  const refs: DocumentReference[] = [
    ...children.flatMap((snap) => snap.docs.map((d) => d.ref)),
    ...materials.docs.map((d) => d.ref),
    ...exams.docs.map((d) => d.ref),
    ...tasks.docs.map((d) => d.ref),
    ...notes.docs.map((d) => d.ref),
    ...labels.docs.map((d) => d.ref),
    ...todos.docs.map((d) => d.ref),
    ...todoLists.docs.map((d) => d.ref),
    ...events.docs.map((d) => d.ref),
    ...calendars.docs.map((d) => d.ref),
  ]
  // 設定・カレンダーの色・Google カレンダーの写しは1つずつのドキュメント（なくても消してよい）。件数には数えない
  const singles = [settingsDoc(uid), calendarColorsDoc(uid), googleCalendarDoc(uid)]
  refs.push(...singles)
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(db)
    for (const ref of refs.slice(i, i + 450)) batch.delete(ref)
    await batch.commit()
  }
  return refs.length - singles.length
}

// ---- メモ（v0.8〜） ----

/** 新しいメモ・項目・添付・ラベルの ID を先に決める（保存する前から画面で使うため） */
export function newNoteDocId(uid: string): string {
  return doc(notesCol(uid)).id
}

/** メモをまるごと保存する（新しいメモも、編集の自動保存も） */
export function saveNote(uid: string, note: Note): void {
  const w = new Writer()
  w.set(noteDoc(uid, note.id), noteData(note))
  w.commit()
}

/** 添付の本体（data URL）。メモの attachments には要約だけを持つ */
export interface AttachmentBody {
  id: string
  kind: AttachmentKind
  data: string
  mime: string
}

/** 添付を足す（本体を保存し、要約を足したメモも保存する） */
export function addAttachment(uid: string, note: Note, body: AttachmentBody): void {
  const w = new Writer()
  w.set(attachmentDoc(uid, note.id, body.id), { kind: body.kind, data: body.data, mime: body.mime, createdAt: Timestamp.now() })
  w.set(noteDoc(uid, note.id), noteData(note))
  w.commit()
}

/** 添付を消す（本体を消し、要約を外したメモを保存する） */
export function removeAttachment(uid: string, note: Note, attachmentId: string): void {
  const w = new Writer()
  w.delete(attachmentDoc(uid, note.id, attachmentId))
  w.set(noteDoc(uid, note.id), noteData(note))
  w.commit()
}

/** 一覧からの操作（ピン留め・色・アーカイブ・ゴミ箱・ラベル・並び順など）で、いくつかのメモの一部を変える */
export function patchNotes(uid: string, updates: { id: string; patch: Partial<Omit<Note, 'id'>> }[]): void {
  const w = new Writer()
  for (const { id, patch } of updates) {
    const data: DocumentData = { ...patch }
    if ('trashedAt' in patch) data.trashedAt = patch.trashedAt == null ? null : Timestamp.fromMillis(patch.trashedAt)
    if (typeof patch.updatedAt === 'number') data.updatedAt = Timestamp.fromMillis(patch.updatedAt)
    w.update(noteDoc(uid, id), data)
  }
  w.commit()
}

/** メモを完全に削除する（添付の本体も） */
export function deleteNotesForever(uid: string, notes: Note[]): void {
  const w = new Writer()
  for (const note of notes) {
    for (const a of note.attachments) w.delete(attachmentDoc(uid, note.id, a.id))
    w.delete(noteDoc(uid, note.id))
  }
  w.commit()
}

/** メモのコピーを作る（添付も複製する）。新しいメモの ID を返す */
export async function copyNote(uid: string, note: Note, now: number): Promise<string> {
  const bodies = await getDocs(attachmentsCol(uid, note.id))
  const id = newNoteDocId(uid)
  const idMap = new Map(note.attachments.map((a) => [a.id, doc(attachmentsCol(uid, id)).id]))
  const copy: Note = {
    ...note,
    id,
    pinned: false,
    attachments: note.attachments.map((a) => ({ ...a, id: idMap.get(a.id)! })),
    order: -now,
    createdAt: now,
    updatedAt: now,
  }
  const w = new Writer()
  w.set(noteDoc(uid, id), noteData(copy))
  for (const b of bodies.docs) {
    const newId = idMap.get(b.id)
    if (newId) w.set(attachmentDoc(uid, id, newId), b.data())
  }
  w.commit()
  return id
}

export function saveNoteLabel(uid: string, label: NoteLabel): void {
  const w = new Writer()
  w.set(noteLabelDoc(uid, label.id), { name: label.name, createdAt: Timestamp.fromMillis(label.createdAt) })
  w.commit()
}

export function newNoteLabelId(uid: string): string {
  return doc(noteLabelsCol(uid)).id
}

/** ラベルを消す（そのラベルを付けていたメモからも外す） */
export function deleteNoteLabel(uid: string, labelId: string, noteUpdates: { id: string; labelIds: string[] }[]): void {
  const w = new Writer()
  w.delete(noteLabelDoc(uid, labelId))
  for (const { id, labelIds } of noteUpdates) w.update(noteDoc(uid, id), { labelIds })
  w.commit()
}
