import { newTodoId, saveTodoChanges } from '../data/commands.ts'
import { useData } from '../data/store.tsx'
import { relativeDay } from '../domain/todos.ts'
import { completeTodo, invertTodoChanges, moveTodo, removeTodo, reopenTodo, type TodoChanges, type TodoPlace } from '../domain/todos.ts'
import type { Todo } from '../domain/types.ts'
import { useToast } from '../components/Toast.tsx'
import { useToday } from './useToday.ts'

/** ToDo の操作（v0.14〜。リスト・詳細・ホーム・お知らせで共通）。取り消せる操作は、お知らせに「元に戻す」を出す */
export function useTodoActions() {
  const { uid, todos } = useData()
  const today = useToday()
  const toast = useToast()
  const makeId = () => newTodoId(uid)

  function run(changes: TodoChanges, message?: string) {
    if (changes.create.length + changes.update.length + changes.remove.length === 0) return
    saveTodoChanges(uid, changes)
    if (!message) return
    const undo = invertTodoChanges(changes, todos)
    toast(message, 'info', { label: '元に戻す', onClick: () => saveTodoChanges(uid, undo) })
  }

  return {
    complete(todo: Todo) {
      const changes = completeTodo(todo, todos, today, Date.now(), makeId)
      const next = changes.create[0]
      run(changes, next?.date ? `完了しました。次は${relativeDay(next.date, today)}` : '1件のタスクが完了しました')
    },
    reopen(todo: Todo) {
      run(reopenTodo(todo, todos, Date.now()), 'タスクを未完了に戻しました')
    },
    toggleStar(todo: Todo) {
      const now = Date.now()
      saveTodoChanges(uid, { create: [], remove: [], update: [{ id: todo.id, patch: { starred: !todo.starred, starredAt: todo.starred ? null : now, updatedAt: now } }] })
    },
    remove(todo: Todo, only: 'all' | 'this' = 'all') {
      run(removeTodo(todo, todos, only, today, Date.now(), makeId), 'タスクを削除しました')
    },
    clearDone(list: Todo[]) {
      run({ create: [], update: [], remove: list.map((t) => t.id) }, `完了したタスク${list.length}件を削除しました`)
    },
    move(todo: Todo, place: TodoPlace, message?: string) {
      run(moveTodo(todo, todos, place, Date.now()), message)
    },
  }
}
