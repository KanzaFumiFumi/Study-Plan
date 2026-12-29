import { useState, type ReactNode } from 'react'
import { newEventId } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import type { CalItem } from '../../domain/events.ts'
import type { CalendarEvent, Exam, Task } from '../../domain/types.ts'
import { useTodoActions } from '../../hooks/useTodoActions.ts'
import { useTaskActions } from '../../components/TaskCheck.tsx'
import { ExamFormSheet } from '../exams/ExamFormSheet.tsx'
import { TodoSheet } from '../lists/TodoSheets.tsx'
import { CompleteSheet } from '../today/CompleteSheet.tsx'
import { EventDetailSheet, GoogleDetailSheet } from './CalendarSheets.tsx'
import { EventFormSheet } from './EventForm.tsx'

type Opened =
  | { kind: 'exam'; exam: Exam }
  | { kind: 'event'; event: CalendarEvent; item: CalItem }
  | { kind: 'edit'; event: CalendarEvent; item: CalItem }
  | { kind: 'copy'; draft: CalendarEvent }
  | { kind: 'google'; item: CalItem }
  | { kind: 'todo'; id: string }
  | { kind: 'task'; task: Task }

/**
 * カレンダーに出ているもの（予定・試験・ToDo・学習・Google の予定）を開く・チェックする（v0.15〜。カレンダーとホームで共通）。
 * sheets を画面のどこかに置いておく。
 */
export function useItemSheets(): { open: (item: CalItem) => void; check: (item: CalItem) => void; sheets: ReactNode } {
  const { uid, exams, events, todos, openTasks, googleCalendar } = useData()
  const [opened, setOpened] = useState<Opened | null>(null)
  const todoActions = useTodoActions()
  const taskActions = useTaskActions((task) => setOpened({ kind: 'task', task }))
  const close = () => setOpened(null)

  function open(item: CalItem) {
    if (item.kind === 'event') {
      const event = events.find((e) => e.id === item.refId)
      if (event) setOpened({ kind: 'event', event, item })
    } else if (item.kind === 'exam') {
      const exam = exams.find((e) => e.id === item.refId)
      if (exam) setOpened({ kind: 'exam', exam })
    } else if (item.kind === 'google') setOpened({ kind: 'google', item })
    else if (item.kind === 'todo') setOpened({ kind: 'todo', id: item.refId })
    else {
      const task = openTasks.find((t) => t.id === item.refId)
      if (task) setOpened({ kind: 'task', task })
    }
  }

  function check(item: CalItem) {
    if (item.kind === 'todo') {
      const todo = todos.find((t) => t.id === item.refId)
      if (!todo) return
      // 繰り返しの、まだ来ていない回は完了できない（今の回を開く）
      if (todo.date !== item.startDate) setOpened({ kind: 'todo', id: todo.id })
      else if (todo.done) todoActions.reopen(todo)
      else todoActions.complete(todo)
      return
    }
    const task = openTasks.find((t) => t.id === item.refId)
    if (task) taskActions.check(task)
  }

  const googleName = (item: CalItem) => {
    const calendarId = googleCalendar?.events.find((e) => e.id === item.refId && item.key === `google-${e.calendarId}-${e.id}`)?.calendarId
    return googleCalendar?.calendars.find((c) => c.id === calendarId)?.name ?? ''
  }

  const sheets = (
    <>
      {opened?.kind === 'event' && (
        <EventDetailSheet
          event={opened.event}
          item={opened.item}
          onEdit={(draft) => setOpened(draft ? { kind: 'copy', draft } : { kind: 'edit', event: opened.event, item: opened.item })}
          onClose={close}
        />
      )}
      {opened?.kind === 'edit' && (
        <EventFormSheet
          original={opened.event}
          occurrence={opened.item.startDate}
          initial={{ ...opened.event, startDate: opened.item.startDate, endDate: opened.item.endDate }}
          onClose={close}
        />
      )}
      {opened?.kind === 'copy' && <EventFormSheet initial={{ ...opened.draft, id: newEventId(uid) }} onClose={close} />}
      {opened?.kind === 'google' && <GoogleDetailSheet item={opened.item} calendarName={googleName(opened.item)} onClose={close} />}
      {opened?.kind === 'exam' && <ExamFormSheet exam={opened.exam} onClose={close} />}
      {opened?.kind === 'todo' && <TodoSheet todoId={opened.id} onClose={close} />}
      {opened?.kind === 'task' && <CompleteSheet task={opened.task} onClose={close} />}
    </>
  )
  return { open, check, sheets }
}
