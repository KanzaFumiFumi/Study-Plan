import { useEffect, useState } from 'react'
import { useData } from '../data/store.tsx'
import { addDays, daysBetween } from '../domain/date.ts'
import { dueEventReminders } from '../domain/events.ts'
import { dueTodoReminders, relativeDay, todoReminderAt } from '../domain/todos.ts'
import { useNow } from '../hooks/useNow.ts'
import { useToday } from '../hooks/useToday.ts'
import { useTodoActions } from '../hooks/useTodoActions.ts'
import { useItemSheets } from '../screens/calendar/useItemSheets.tsx'
import { NoteIcon } from '../screens/notes/icons.tsx'
import { CircleCheck } from '../screens/lists/TodoItem.tsx'
import { Sheet } from './Sheet.tsx'
import { Button } from './ui.tsx'

// ToDo と予定の時刻のお知らせ（v0.14〜、予定は v0.15〜）。サーバーがないので、閉じているあいだは鳴らせない。
// 開いているあいだに時刻が来たらその場で、閉じているあいだに過ぎた分は次に開いたときにまとめて出す。
// どこまで知らせたかは端末ごとに覚える（スマホと PC の両方で出る）。

const KEY = 'studyplan.reminders.checkedAt'
/** 長く開いていなかったときに、さかのぼって知らせる範囲 */
const MAX_BACK_MS = 7 * 24 * 60 * 60 * 1000

function loadCheckedAt(): number {
  try {
    const saved = Number(localStorage.getItem(KEY))
    return saved > 0 ? saved : Date.now()
  } catch {
    return Date.now()
  }
}

export function ReminderCenter() {
  const { todos, events, loading } = useData()
  const now = useNow()
  const today = useToday()
  const actions = useTodoActions()
  const [checkedAt, setCheckedAt] = useState(loadCheckedAt)
  const { open, sheets } = useItemSheets()

  const from = Math.max(checkedAt, now - MAX_BACK_MS)
  const base = { endTime: null, color: 'gold' as const, done: false, text: '' }
  const due = loading
    ? []
    : [
        ...dueTodoReminders(todos, from, now).map((t) => ({
          at: todoReminderAt(t)!,
          todo: t,
          item: { ...base, key: t.id, kind: 'todo' as const, title: t.title || '（タイトルなし）', startDate: t.date!, endDate: t.date!, startTime: t.time, refId: t.id },
        })),
        ...dueEventReminders(events, from, now, today).map(({ event: e, startDate, at }) => ({
          at,
          todo: null,
          item: { ...base, key: `${e.id}-${startDate}`, kind: 'event' as const, title: e.title || '（タイトルなし）', startDate, endDate: addDays(startDate, daysBetween(e.startDate, e.endDate)), startTime: e.startTime, endTime: e.endTime, refId: e.id },
        })),
      ].sort((a, b) => a.at - b.at)

  function acknowledge() {
    setCheckedAt(now)
    try {
      localStorage.setItem(KEY, String(now))
    } catch {
      // 覚えられなければ、次に開いたときにもう一度出る
    }
  }
  // 初めて使う端末では、これより前のものは知らせない
  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, String(checkedAt))
    } catch {
      // 覚えられなくてもよい
    }
  }, [])

  return (
    <>
      {due.length > 0 && (
        <Sheet
          title="お知らせ"
          subtitle={now - due[due.length - 1].at < 90_000 ? '時刻になりました' : '閉じているあいだの分'}
          onClose={acknowledge}
          footer={
            <Button className="w-full" onClick={acknowledge}>
              確認しました
            </Button>
          }
        >
          <ul className="divide-y divide-stone-200">
            {due.map(({ item, todo }) => (
              <li key={item.key} className="flex items-center">
                <span className="-ml-3 flex w-11 shrink-0 justify-center">
                  {todo ? <CircleCheck done={false} label={`「${item.title}」を完了する`} onClick={() => actions.complete(todo)} /> : <NoteIcon name="calendar" className="h-5 w-5 text-navy-600" />}
                </span>
                <button type="button" onClick={() => (acknowledge(), open(item))} className="min-w-0 flex-1 py-3 text-left">
                  <span className="block truncate text-[15px]">{item.title}</span>
                  <span className="num mt-0.5 block text-xs text-stone-500">
                    {relativeDay(item.startDate, today)} {item.startTime}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {sheets}
    </>
  )
}
