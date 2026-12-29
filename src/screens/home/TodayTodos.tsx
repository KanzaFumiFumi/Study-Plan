import { useState } from 'react'
import { useData } from '../../data/store.tsx'
import { listIdOf, todosForToday } from '../../domain/todos.ts'
import { useNav } from '../../hooks/useNav.ts'
import { useToday } from '../../hooks/useToday.ts'
import { useTodoActions } from '../../hooks/useTodoActions.ts'
import { SectionHeader } from '../../components/ui.tsx'
import { TodoItem } from '../lists/TodoItem.tsx'
import { TodoSheet } from '../lists/TodoSheets.tsx'

/** ホームの「今日の ToDo」（v0.14〜）：やる日か期限が今日までのもの。1つもない日は出さない。学習の進み具合の輪には数えない */
export function TodayTodos() {
  const { todos, todoLists } = useData()
  const today = useToday()
  const nav = useNav()
  const actions = useTodoActions()
  const [opened, setOpened] = useState<string | null>(null)
  const items = todosForToday(todos, today)

  return (
    <>
      {items.length > 0 && (
        <section>
          <SectionHeader
            aside={
              <button type="button" onClick={() => nav('lists')} className="underline-offset-4 active:underline pc:hover:underline">
                リストを開く
              </button>
            }
          >
            今日の ToDo
          </SectionHeader>
          <ul className="divide-y divide-stone-200 overflow-hidden bg-surface ring-1 ring-stone-200">
            {items.map((t) => (
              <TodoItem
                key={t.id}
                todo={t}
                listName={todoLists.find((l) => l.id === listIdOf(t, todoLists))?.name}
                onToggle={() => actions.complete(t)}
                onOpen={() => setOpened(t.id)}
                onStar={() => actions.toggleStar(t)}
              />
            ))}
          </ul>
        </section>
      )}
      {opened && <TodoSheet todoId={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
