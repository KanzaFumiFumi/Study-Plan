import { useEffect, useRef, useState, type ReactNode } from 'react'
import { newTodoId, newTodoListId, saveTodo, saveTodoLists } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { bottomChildOrder, childrenOf, indentPlace, listIdOf, makeTodo, outdentPlace, relativeDay, topOrder } from '../../domain/todos.ts'
import { describeRepeat } from '../../domain/repeat.ts'
import type { Todo, TodoList } from '../../domain/types.ts'
import { useToday } from '../../hooks/useToday.ts'
import { useTodoActions } from '../../hooks/useTodoActions.ts'
import { DateTimeSheet, PickRow, type DateTimeValue } from '../../components/DateTimeSheet.tsx'
import { MenuSheet, type MenuOption } from '../../components/MenuSheet.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { Button, inputClass } from '../../components/ui.tsx'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { useNoteEditor } from '../notes/NoteEditorContext.tsx'
import { CircleCheck, TodoChips } from './TodoItem.tsx'

// ToDo の追加と詳細（v0.14〜、Google ToDo リストと同じく、詳細は保存ボタンなしで自動で保存する）

/** 日付・時刻・繰り返しを変えたときの値。繰り返しは、変えた日から数え直す */
function schedulePatch(value: DateTimeValue): Pick<Todo, 'date' | 'time' | 'repeat' | 'repeatStart'> {
  return { ...value, repeatStart: value.repeat ? value.date : null }
}

function scheduleLabel(todo: Pick<Todo, 'date' | 'time'>, today: string): string | null {
  return todo.date && `${relativeDay(todo.date, today)}${todo.time ? ` ${todo.time}` : ''}`
}

/** 「＋」で出る、すぐ書ける追加の欄：タイトル、その下に 詳細・日時・期限・スターのボタンと「保存」 */
export function AddTodoSheet({
  init = {},
  top,
  onTitleChange,
  onClose,
}: {
  init?: Partial<Pick<Todo, 'title' | 'listId' | 'starred' | 'date' | 'time'>>
  /** カレンダーの作成画面で、種類を切り替えるボタン（v0.15〜） */
  top?: ReactNode
  onTitleChange?: (title: string) => void
  onClose: () => void
}) {
  const { uid, todos, todoLists } = useData()
  const now = Date.now()
  const [draft, setDraft] = useState<Todo>(() =>
    makeTodo({ id: newTodoId(uid), listId: todoLists[0].id, order: 0, ...init, starredAt: init.starred ? now : null }, now),
  )
  const [showDetails, setShowDetails] = useState(false)
  const [picking, setPicking] = useState<null | 'date' | 'deadline'>(null)
  const patch = (p: Partial<Todo>) => setDraft((d) => ({ ...d, ...p }))
  const canSave = draft.title.trim() !== ''

  function save() {
    if (!canSave) return
    saveTodo(uid, { ...draft, title: draft.title.trim(), order: topOrder(todos, draft.listId) })
    onClose()
  }

  return (
    <>
      <Sheet
        title="新しいタスク"
        onClose={onClose}
        footer={
          <div className="flex items-center gap-1">
            <ToolButton icon="text" label="詳細を追加" active={showDetails} onClick={() => setShowDetails(!showDetails)} />
            <ToolButton icon="clock" label="日時を追加" active={!!draft.date} onClick={() => setPicking('date')} />
            <ToolButton icon="target" label="期限を追加" active={!!draft.deadline} onClick={() => setPicking('deadline')} />
            <ToolButton
              icon="star"
              label={draft.starred ? 'スターを外す' : 'スターを付ける'}
              active={draft.starred}
              filled={draft.starred}
              onClick={() => patch({ starred: !draft.starred, starredAt: draft.starred ? null : Date.now() })}
            />
            <Button className="ml-auto px-6" disabled={!canSave} onClick={save}>
              保存
            </Button>
          </div>
        }
      >
        {top}
        <input
          autoFocus
          value={draft.title}
          onChange={(e) => {
            patch({ title: e.target.value })
            onTitleChange?.(e.target.value)
          }}
          onKeyDown={(e) => {
            // 日本語の変換を決める Enter では保存しない
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) save()
          }}
          placeholder="新しいタスク"
          aria-label="タイトル"
          className="w-full bg-transparent py-1 text-lg text-ink outline-none placeholder:text-stone-500"
        />
        {showDetails && (
          <textarea
            autoFocus
            rows={2}
            value={draft.details}
            onChange={(e) => patch({ details: e.target.value })}
            placeholder="詳細を追加"
            aria-label="詳細"
            className="mt-1 w-full resize-none bg-transparent text-[15px] text-stone-700 outline-none placeholder:text-stone-500"
          />
        )}
        <TodoChips todo={draft} />
        <label className="mt-4 flex items-center gap-3 text-sm text-stone-600">
          リスト
          <ListSelect value={draft.listId} lists={todoLists} onChange={(listId) => patch({ listId })} />
        </label>
      </Sheet>
      {picking === 'date' && <DateTimeSheet title="日時" value={draft} onSave={(v) => patch(schedulePatch(v))} onClose={() => setPicking(null)} />}
      {picking === 'deadline' && (
        <DateTimeSheet title="期限" dateOnly value={{ date: draft.deadline, time: null, repeat: null }} onSave={(v) => patch({ deadline: v.date })} onClose={() => setPicking(null)} />
      )}
    </>
  )
}

function ListSelect({ value, lists, onChange }: { value: string; lists: TodoList[]; onChange: (id: string) => void }) {
  return (
    <select
      aria-label="リスト"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-0 max-w-full truncate bg-transparent py-1.5 font-semibold text-navy-700 outline-none"
    >
      {lists.map((l) => (
        <option key={l.id} value={l.id} className="bg-surface text-ink">
          {l.name}
        </option>
      ))}
    </select>
  )
}

/** 詳細の中のサブタスク1行。欄を離れたとき・Enter・閉じたときに保存する */
function SubtaskLine({ todo, onToggle, onOpen, onRemove, onNext }: { todo: Todo; onToggle: () => void; onOpen: () => void; onRemove: () => void; onNext: () => void }) {
  const { uid } = useData()
  const [title, setTitle] = useState(todo.title)
  const latest = useRef({ title, todo })
  latest.current = { title, todo }
  // 最後に保存したタイトル（同じ内容を2回保存して、消した・完了したあとに書き戻さないため）
  const committed = useRef(todo.title)
  const commit = () => {
    const { title: t, todo: saved } = latest.current
    if (t.trim() === committed.current) return
    committed.current = t.trim()
    saveTodo(uid, { ...saved, title: t.trim(), updatedAt: Date.now() })
  }
  useEffect(() => () => commit(), [])
  return (
    <li className="flex items-center">
      <CircleCheck done={todo.done} label={todo.done ? 'サブタスクを未完了に戻す' : 'サブタスクを完了する'} onClick={onToggle} />
      <input
        value={title}
        autoFocus={!todo.title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          commit()
          if (title.trim()) onNext()
        }}
        placeholder="タイトルを入力"
        aria-label="サブタスク"
        className={`min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-stone-500 ${todo.done ? 'text-stone-500 line-through' : 'text-ink'}`}
      />
      {(todo.date || todo.details) && !todo.done && <span className="shrink-0 text-xs text-stone-500">{todo.date?.slice(5).replace('-', '/')}</span>}
      <ToolButton icon="edit" label="サブタスクの詳細" onClick={onOpen} />
      <ToolButton icon="close" label="サブタスクを削除" onClick={onRemove} />
    </li>
  )
}

/** ToDo の詳細。書いたそばから保存する */
export function TodoSheet({ todoId, onClose }: { todoId: string; onClose: () => void }) {
  const { uid, todos, todoLists, notes } = useData()
  const noteEditor = useNoteEditor()
  const today = useToday()
  const actions = useTodoActions()
  const [currentId, setCurrentId] = useState(todoId)
  const saved = todos.find((t) => t.id === currentId)
  const [text, setText] = useState({ title: saved?.title ?? '', details: saved?.details ?? '' })
  const [picking, setPicking] = useState<null | 'date' | 'deadline' | 'menu' | 'delete'>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const latest = useRef({ text, saved })
  latest.current = { text, saved }

  // タイトルと詳細は、0.5秒止まるか閉じたときに保存する。committed は最後に保存した内容
  // （完了・削除のあとに、古い内容で書き戻さないよう、変わったときだけ保存する）
  const committed = useRef(text)
  const commit = () => {
    const { text: t, saved: s } = latest.current
    if (!s || (t.title === committed.current.title && t.details === committed.current.details)) return
    committed.current = t
    saveTodo(uid, { ...s, ...t, updatedAt: Date.now() })
  }
  useEffect(() => {
    const timer = window.setTimeout(commit, 500)
    return () => window.clearTimeout(timer)
  }, [text])
  useEffect(() => () => commit(), [])
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text.title, currentId])

  // ほかの端末で消したとき
  const gone = !saved
  useEffect(() => {
    if (gone) onClose()
  }, [gone])
  if (!saved) return null

  const todo: Todo = { ...saved, ...text }
  const children = childrenOf(todos, todo.id)
  const parent = todos.find((t) => t.id === todo.parentId)
  const listId = listIdOf(todo, todoLists)
  // メモのリマインダーなら、元のメモ（ゴミ箱に入っていなければ）
  const note = notes.find((n) => n.id === todo.noteId && n.trashedAt === null)
  function patch(p: Partial<Todo>) {
    committed.current = text
    saveTodo(uid, { ...todo, ...p, updatedAt: Date.now() })
  }

  function show(next: Todo) {
    commit()
    committed.current = { title: next.title, details: next.details }
    setCurrentId(next.id)
    setText(committed.current)
  }
  function addSubtask() {
    commit()
    saveTodo(uid, makeTodo({ id: newTodoId(uid), listId, parentId: todo.id, order: bottomChildOrder(todos, todo.id) }, Date.now()))
  }
  function finish() {
    commit()
    if (todo.done) actions.reopen(todo)
    else actions.complete(todo)
    onClose()
  }
  function remove(only: 'all' | 'this') {
    // 書きかけがあっても、閉じるときに保存して復活させない
    committed.current = text
    actions.remove(todo, only)
    onClose()
  }

  const firstOf = (id: string) => todos.filter((t) => t.listId === id && !t.parentId).sort((a, b) => a.order - b.order)[0]?.id ?? null
  const indent = indentPlace(todo, todos)
  const outdent = outdentPlace(todo, todos)
  const menu: MenuOption[] = [
    ...(todo.parentId
      ? [{ label: 'サブタスクをやめて独立させる', icon: 'outdent' as const, onClick: () => outdent && actions.move(todo, outdent) }]
      : [
          { label: 'リストの先頭に移動', icon: 'top' as const, onClick: () => actions.move(todo, { listId, parentId: null, beforeId: firstOf(listId) }, '先頭に移動しました') },
          { label: '1つ上のタスクのサブタスクにする', icon: 'indent' as const, disabled: !indent, onClick: () => indent && actions.move(todo, indent) },
        ]),
    { label: '削除', icon: 'trash', danger: true, onClick: () => (todo.repeat && !todo.done ? setPicking('delete') : remove('all')) },
  ]

  return (
    <>
      <Sheet
        title={todo.title || 'タスク'}
        hideTitle
        onClose={onClose}
        headerExtra={
          <>
            {!todo.done && (
              <ToolButton icon="star" label={todo.starred ? 'スターを外す' : 'スターを付ける'} active={todo.starred} filled={todo.starred} onClick={() => patch({ starred: !todo.starred, starredAt: todo.starred ? null : Date.now() })} />
            )}
            <ToolButton icon="more" label="その他" onClick={() => setPicking('menu')} />
          </>
        }
        footer={
          <div className="flex justify-end">
            <Button variant="ghost" className="text-navy-700" onClick={finish}>
              {todo.done ? '未完了とする' : '完了とする'}
            </Button>
          </div>
        }
      >
        {parent ? (
          <button type="button" onClick={() => show(parent)} className="mb-1 flex max-w-full items-center gap-2 text-sm font-semibold text-navy-700">
            <NoteIcon name="subtask" className="h-4 w-4 shrink-0" />
            <span className="truncate">{parent.title || '（タイトルなし）'}</span>
          </button>
        ) : (
          <div className="mb-1 text-sm">
            <ListSelect
              value={listId}
              lists={todoLists}
              onChange={(id) => {
                commit()
                actions.move(todo, { listId: id, parentId: null, beforeId: firstOf(id) }, `「${todoLists.find((l) => l.id === id)?.name}」に移動しました`)
              }}
            />
          </div>
        )}

        <textarea
          ref={titleRef}
          rows={1}
          value={text.title}
          onChange={(e) => setText({ ...text, title: e.target.value.replace(/\n/g, '') })}
          placeholder="タイトルを入力"
          aria-label="タイトル"
          className={`w-full resize-none bg-transparent py-1 text-2xl leading-snug outline-none placeholder:text-stone-500 ${todo.done ? 'text-stone-500 line-through' : 'text-ink'}`}
        />

        <div className="mt-2 divide-y divide-stone-200 border-y border-stone-200">
          <div className="flex items-start gap-4 py-3">
            <NoteIcon name="text" className="mt-0.5 h-5 w-5 shrink-0 text-stone-500" />
            <textarea
              rows={Math.min(8, Math.max(1, text.details.split('\n').length))}
              value={text.details}
              onChange={(e) => setText({ ...text, details: e.target.value })}
              placeholder="詳細を追加"
              aria-label="詳細"
              className="min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-ink outline-none placeholder:text-stone-500"
            />
          </div>
          <PickRow
            icon="clock"
            label={
              todo.date && todo.repeat
                ? `${scheduleLabel(todo, today)}・${describeRepeat(todo.repeat, todo.repeatStart ?? todo.date)}`
                : scheduleLabel(todo, today)
            }
            empty="日時を追加"
            onClick={() => setPicking('date')}
            onClear={() => patch({ date: null, time: null, repeat: null, repeatStart: null })}
          />
          <PickRow
            icon="target"
            label={todo.deadline && `期限 ${relativeDay(todo.deadline, today)}`}
            empty="期限を追加"
            danger={!todo.done && !!todo.deadline && todo.deadline < today}
            onClick={() => setPicking('deadline')}
            onClear={() => patch({ deadline: null })}
          />
          {note && (
            <PickRow
              icon="bulb"
              label={`メモを開く：${note.title || note.text.split('\n')[0].slice(0, 30) || '（タイトルなし）'}`}
              empty="メモ"
              onClick={() => {
                onClose()
                noteEditor.open(note.id)
              }}
            />
          )}
          {!parent && (
            <div className="py-1">
              {children.length > 0 && (
                <ul className="-ml-3">
                  {children.map((c) => (
                    <SubtaskLine
                      key={c.id}
                      todo={c}
                      onToggle={() => (c.done ? actions.reopen(c) : actions.complete(c))}
                      onOpen={() => show(c)}
                      onRemove={() => actions.remove(c)}
                      onNext={addSubtask}
                    />
                  ))}
                </ul>
              )}
              <button type="button" onClick={addSubtask} className="flex w-full items-center gap-4 py-2.5 text-left text-[15px] text-stone-500 transition active:bg-stone-100 pc:hover:bg-stone-100/60">
                <NoteIcon name="subtask" className="h-5 w-5 shrink-0" />
                サブタスクを追加
              </button>
            </div>
          )}
        </div>
      </Sheet>

      {picking === 'date' && <DateTimeSheet title="日時" value={todo} onSave={(v) => patch(schedulePatch(v))} onClose={() => setPicking(null)} />}
      {picking === 'deadline' && (
        <DateTimeSheet title="期限" dateOnly value={{ date: todo.deadline, time: null, repeat: null }} onSave={(v) => patch({ deadline: v.date })} onClose={() => setPicking(null)} />
      )}
      {picking === 'menu' && <MenuSheet title="その他" subtitle={todo.title} options={menu} onClose={() => setPicking(null)} />}
      {picking === 'delete' && (
        <MenuSheet
          title="繰り返すタスクの削除"
          subtitle={todo.title}
          options={[
            { label: 'この回だけ', hint: '次の回は残ります', onClick: () => remove('this') },
            { label: 'この回と、これからのすべて', danger: true, onClick: () => remove('all') },
          ]}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  )
}

/** 新しいリスト・リスト名の変更 */
export function ListNameSheet({ list, onSaved, onClose }: { list?: TodoList; onSaved?: (id: string) => void; onClose: () => void }) {
  const { uid, todoLists } = useData()
  const [name, setName] = useState(list?.name ?? '')
  const ready = name.trim() !== ''

  function save() {
    if (!ready) return
    if (list) saveTodoLists(uid, [{ ...list, name: name.trim() }])
    else {
      const id = newTodoListId(uid)
      saveTodoLists(uid, [{ id, name: name.trim(), order: Math.max(...todoLists.map((l) => l.order)) + 1, sort: 'manual', createdAt: Date.now() }])
      onSaved?.(id)
    }
    onClose()
  }

  return (
    <Sheet
      title={list ? 'リスト名を変更' : '新しいリストを作成'}
      onClose={onClose}
      footer={
        <Button className="w-full" disabled={!ready} onClick={save}>
          完了
        </Button>
      }
    >
      <input
        autoFocus
        className={inputClass}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()}
        placeholder="リストのタイトルを入力"
        aria-label="リストの名前"
      />
    </Sheet>
  )
}
