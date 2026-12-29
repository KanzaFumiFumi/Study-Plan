import { useEffect, useState } from 'react'
import { useData } from '../data/store.tsx'
import { dueTodoReminders, relativeDay, todoReminderAt } from '../domain/todos.ts'
import type { Todo } from '../domain/types.ts'
import { useNow } from '../hooks/useNow.ts'
import { useToday } from '../hooks/useToday.ts'
import { useTodoActions } from '../hooks/useTodoActions.ts'
import { CircleCheck } from '../screens/lists/TodoItem.tsx'
import { TodoSheet } from '../screens/lists/TodoSheets.tsx'
import { Sheet } from './Sheet.tsx'
import { Button } from './ui.tsx'

// 時刻のお知らせ（v0.14〜）。サーバーがないので、閉じているあいだは鳴らせない。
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
  const { todos, loading } = useData()
  const now = useNow()
  const today = useToday()
  const actions = useTodoActions()
  const [checkedAt, setCheckedAt] = useState(loadCheckedAt)
  const [opened, setOpened] = useState<string | null>(null)

  const due = loading ? [] : dueTodoReminders(todos, Math.max(checkedAt, now - MAX_BACK_MS), now)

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

  const when = (t: Todo) => `${relativeDay(t.date!, today)} ${t.time ?? ''}`.trim()

  return (
    <>
      {due.length > 0 && !opened && (
        <Sheet
          title={now - (todoReminderAt(due[due.length - 1]) ?? 0) < 90_000 ? '時刻になりました' : 'お知らせ'}
          subtitle="ToDo"
          onClose={acknowledge}
          footer={
            <Button className="w-full" onClick={acknowledge}>
              確認しました
            </Button>
          }
        >
          <ul className="divide-y divide-stone-200">
            {due.map((t) => (
              <li key={t.id} className="flex items-center">
                <span className="-ml-3">
                  <CircleCheck done={false} label={`「${t.title}」を完了する`} onClick={() => actions.complete(t)} />
                </span>
                <button type="button" onClick={() => (acknowledge(), setOpened(t.id))} className="min-w-0 flex-1 py-3 text-left">
                  <span className="block truncate text-[15px]">{t.title || '（タイトルなし）'}</span>
                  <span className="num mt-0.5 block text-xs text-stone-500">{when(t)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {opened && <TodoSheet todoId={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
