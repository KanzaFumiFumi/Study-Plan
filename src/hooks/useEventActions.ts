import { newEventId, saveEventChanges } from '../data/commands.ts'
import { useData } from '../data/store.tsx'
import { alignToRepeat, deleteEvent, editEvent, invertEventChanges, type EditScope, type EventChanges } from '../domain/events.ts'
import type { CalendarEvent, ISODate } from '../domain/types.ts'
import { useToast } from '../components/Toast.tsx'

/** カレンダーの予定の操作（v0.15〜）。お知らせの「元に戻す」で取り消せる */
export function useEventActions() {
  const { uid, events } = useData()
  const toast = useToast()

  function run(changes: EventChanges, message: string) {
    saveEventChanges(uid, changes)
    const undo = invertEventChanges(changes, events)
    toast(message, 'info', { label: '元に戻す', onClick: () => saveEventChanges(uid, undo) })
  }

  return {
    create(draft: CalendarEvent, message = '予定を保存しました') {
      run({ set: [alignToRepeat({ ...draft, updatedAt: Date.now() })], remove: [] }, message)
    },
    edit(original: CalendarEvent, occurrence: ISODate, draft: CalendarEvent, scope: EditScope) {
      run(editEvent(original, occurrence, draft, scope, events, () => newEventId(uid), Date.now()), '予定を保存しました')
    },
    remove(event: CalendarEvent, occurrence: ISODate, scope: EditScope) {
      run(deleteEvent(event, occurrence, scope, events, Date.now()), '予定を削除しました')
    },
  }
}
