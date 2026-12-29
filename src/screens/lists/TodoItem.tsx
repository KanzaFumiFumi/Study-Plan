import { describeRepeat } from '../../domain/repeat.ts'
import { isTodoOverdue, relativeDay } from '../../domain/todos.ts'
import type { Todo } from '../../domain/types.ts'
import { useNow } from '../../hooks/useNow.ts'
import { useToday } from '../../hooks/useToday.ts'
import { NoteIcon } from '../notes/icons.tsx'

// ToDo の1行（v0.14〜、Google ToDo リストと同じ並び：左に丸、まん中に中身、右に星）

/** 丸いチェック。学習のタスク（四角）と見分けられるよう、ToDo は Google と同じ丸 */
export function CircleCheck({ done, label, onClick }: { done: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-no-drag
      onClick={onClick}
      aria-label={label}
      className="group/check flex h-11 w-11 shrink-0 items-center justify-center transition active:scale-90"
    >
      {done ? (
        <NoteIcon name="check" className="h-6 w-6 text-navy-600 motion-safe:animate-pop" />
      ) : (
        <span className="flex h-[21px] w-[21px] items-center justify-center rounded-full is-circle ring-[1.6px] ring-stone-400 pc:group-hover/check:ring-navy-600">
          <NoteIcon name="check" className="h-3.5 w-3.5 text-navy-600 opacity-0 pc:group-hover/check:opacity-100" />
        </span>
      )}
    </button>
  )
}

/** 日時・期限・繰り返し・リスト名の小さな札 */
export function TodoChips({ todo, listName }: { todo: Todo; listName?: string }) {
  const today = useToday()
  const now = useNow()
  if (!todo.date && !todo.deadline && !listName && !todo.noteId) return null
  const overdue = isTodoOverdue(todo, now)
  const chip = 'num inline-flex items-center gap-1 px-1.5 py-0.5 text-[11.5px] leading-4 ring-1 ring-inset'
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {todo.date && (
        <span className={`${chip} ${overdue ? 'text-red-700 ring-red-200' : 'text-stone-700 ring-stone-300'}`}>
          {relativeDay(todo.date, today)}
          {todo.time && ` ${todo.time}`}
          {todo.repeat && (
            <span title={describeRepeat(todo.repeat, todo.repeatStart ?? todo.date)}>
              <NoteIcon name="repeat" className="h-3 w-3" />
            </span>
          )}
        </span>
      )}
      {todo.deadline && (
        <span className={`${chip} ${!todo.done && todo.deadline < today ? 'text-red-700 ring-red-200' : 'text-stone-700 ring-stone-300'}`}>
          <NoteIcon name="target" className="h-3 w-3" />
          期限 {relativeDay(todo.deadline, today)}
        </span>
      )}
      {todo.noteId && (
        <span className={`${chip} text-stone-500 ring-stone-200`}>
          <NoteIcon name="bulb" className="h-3 w-3" />
          メモ
        </span>
      )}
      {listName && <span className={`${chip} text-stone-500 ring-stone-200`}>{listName}</span>}
    </span>
  )
}

export function TodoItem({
  todo,
  depth = 0,
  listName,
  dragging = false,
  onToggle,
  onOpen,
  onStar,
}: {
  todo: Todo
  depth?: 0 | 1
  listName?: string
  dragging?: boolean
  onToggle: () => void
  onOpen: () => void
  onStar?: () => void
}) {
  const title = todo.title || '（タイトルなし）'
  return (
    <li
      data-todo-row={todo.id}
      data-parent={todo.parentId ?? ''}
      data-depth={depth}
      data-done={todo.done || undefined}
      style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none' }}
      className={`relative flex items-start bg-surface pr-1 select-none ${depth ? 'pl-9' : 'pl-1'} ${dragging ? 'opacity-30' : ''}`}
    >
      <CircleCheck done={todo.done} label={todo.done ? `「${title}」を未完了に戻す` : `「${title}」を完了する`} onClick={onToggle} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 py-2.5 pr-1 text-left">
        <span data-title className={`block text-[15px] leading-snug break-words ${todo.done ? 'text-stone-500 line-through' : 'text-ink'}`}>{title}</span>
        {todo.details && !todo.done && <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug break-words whitespace-pre-line text-stone-500">{todo.details}</span>}
        {!todo.done && <TodoChips todo={todo} listName={listName} />}
      </button>
      {onStar && !todo.done && (
        <button
          type="button"
          data-no-drag
          onClick={onStar}
          aria-label={todo.starred ? `「${title}」のスターを外す` : `「${title}」にスターを付ける`}
          aria-pressed={todo.starred}
          className={`flex h-11 w-10 shrink-0 items-center justify-center transition active:scale-90 ${todo.starred ? 'text-navy-600' : 'text-stone-500 pc:hover:text-ink'}`}
        >
          <NoteIcon name="star" filled={todo.starred} className="h-5 w-5" />
        </button>
      )}
    </li>
  )
}
