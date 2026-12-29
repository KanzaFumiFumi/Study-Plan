import { useMemo } from 'react'
import { useData } from '../data/store.tsx'
import { viewTask } from '../data/taskView.ts'
import { calendarItems, type CalItem } from '../domain/events.ts'
import type { ISODate } from '../domain/types.ts'

/** カレンダーに出すもの（予定・試験・ToDo・学習・Google の予定）を from〜to で集める（v0.15〜）。hidden は左のメニューで外した種類 */
export function useCalendarItems(from: ISODate, to: ISODate, hidden: readonly string[] = []): CalItem[] {
  const data = useData()
  const hiddenKey = hidden.join()
  return useMemo(() => {
    const archived = new Set(data.materials.filter((m) => m.archived).map((m) => m.id))
    const shown = new Set(data.googleCalendar?.calendars.filter((c) => c.shown).map((c) => c.id))
    return calendarItems(
      {
        exams: data.exams,
        events: data.events,
        calendars: data.calendars,
        google: data.googleCalendar?.events.filter((e) => shown.has(e.calendarId)) ?? [],
        todos: data.todos,
        tasks: data.openTasks.filter((t) => !(t.materialId && archived.has(t.materialId))),
        taskTitle: (t) => viewTask(t, data).heading,
        colors: data.calendarColors,
      },
      from,
      to,
      new Set(hiddenKey.split(',')),
    )
  }, [data, from, to, hiddenKey])
}
