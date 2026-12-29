import { collection, doc } from 'firebase/firestore'
import { db } from '../firebase.ts'

// すべて users/{uid}/ の下に置く
export const materialsCol = (uid: string) => collection(db, 'users', uid, 'materials')
export const materialDoc = (uid: string, materialId: string) => doc(db, 'users', uid, 'materials', materialId)

export const unitsCol = (uid: string, materialId: string) => collection(db, 'users', uid, 'materials', materialId, 'units')
export const unitDoc = (uid: string, materialId: string, unitId: string) =>
  doc(db, 'users', uid, 'materials', materialId, 'units', unitId)

export const rangesCol = (uid: string, materialId: string) => collection(db, 'users', uid, 'materials', materialId, 'ranges')
export const rangeDoc = (uid: string, materialId: string, rangeId: string) =>
  doc(db, 'users', uid, 'materials', materialId, 'ranges', rangeId)

export const examsCol = (uid: string) => collection(db, 'users', uid, 'exams')
export const examDoc = (uid: string, examId: string) => doc(db, 'users', uid, 'exams', examId)

export const tasksCol = (uid: string) => collection(db, 'users', uid, 'tasks')
export const taskDoc = (uid: string, taskId: string) => doc(db, 'users', uid, 'tasks', taskId)

export const settingsDoc = (uid: string) => doc(db, 'users', uid, 'settings', 'main')
/** カレンダーで選んだ色（v0.17〜） */
export const calendarColorsDoc = (uid: string) => doc(db, 'users', uid, 'settings', 'calendar')

// メモ（v0.8〜）
export const notesCol = (uid: string) => collection(db, 'users', uid, 'notes')
export const noteDoc = (uid: string, noteId: string) => doc(db, 'users', uid, 'notes', noteId)
export const attachmentsCol = (uid: string, noteId: string) => collection(db, 'users', uid, 'notes', noteId, 'attachments')
export const attachmentDoc = (uid: string, noteId: string, attachmentId: string) =>
  doc(db, 'users', uid, 'notes', noteId, 'attachments', attachmentId)
export const noteLabelsCol = (uid: string) => collection(db, 'users', uid, 'noteLabels')
export const noteLabelDoc = (uid: string, labelId: string) => doc(db, 'users', uid, 'noteLabels', labelId)

// ToDo（v0.14〜）
export const todosCol = (uid: string) => collection(db, 'users', uid, 'todos')
export const todoDoc = (uid: string, todoId: string) => doc(db, 'users', uid, 'todos', todoId)
export const todoListsCol = (uid: string) => collection(db, 'users', uid, 'todoLists')
export const todoListDoc = (uid: string, listId: string) => doc(db, 'users', uid, 'todoLists', listId)

// カレンダーの予定（v0.15〜。範囲つきの「試験・目標」は exams のまま）
export const eventsCol = (uid: string) => collection(db, 'users', uid, 'events')
export const eventDoc = (uid: string, eventId: string) => doc(db, 'users', uid, 'events', eventId)
export const calendarsCol = (uid: string) => collection(db, 'users', uid, 'calendars')
export const calendarDoc = (uid: string, calendarId: string) => doc(db, 'users', uid, 'calendars', calendarId)

// Google カレンダーから読み込んだ予定の写し（v0.12〜）
export const googleCalendarDoc = (uid: string) => doc(db, 'users', uid, 'googleCalendar', 'main')
