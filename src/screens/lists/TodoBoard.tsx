import { useState } from 'react'
import { deleteTodoList, newTodoId, saveTodo, saveTodoLists } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import {
  DEFAULT_TODO_LIST_ID,
  TODO_SORT_LABEL,
  doneRows,
  listIdOf,
  makeTodo,
  moveTodoList,
  starredTodos,
  todoSections,
  topOrder,
} from '../../domain/todos.ts'
import type { Todo, TodoList, TodoSort } from '../../domain/types.ts'
import { useIsPc } from '../../hooks/useLayout.ts'
import { useToday } from '../../hooks/useToday.ts'
import { useTodoActions } from '../../hooks/useTodoActions.ts'
import { MenuSheet } from '../../components/MenuSheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { Button, PlusIcon } from '../../components/ui.tsx'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { DoneSection, EmptyList, Fab, ListPanel, SideRow, TabStrip, usePersisted } from './board.tsx'
import { TodoItem } from './TodoItem.tsx'
import { AddTodoSheet, ListNameSheet, TodoSheet } from './TodoSheets.tsx'
import { useTodoDrag } from './useTodoDrag.ts'

// 「ToDo」の側（v0.14〜、Google ToDo リストと同じ使い方）。
// スマホ版は ★・リストのタブ、PC版は左でリストを選び、右に並べて見る（tasks.google.com と同じ）。

const STARRED = 'starred'
const SORTS: TodoSort[] = ['manual', 'date', 'deadline', 'starred', 'title']

/** PC版：リストの先頭でそのまま書いて足す（Enter で続けて書ける） */
function InlineAdd({ listId }: { listId: string }) {
  const { uid, todos } = useData()
  const [text, setText] = useState<string | null>(null)
  function add() {
    if (!text?.trim()) return
    saveTodo(uid, makeTodo({ id: newTodoId(uid), listId, title: text.trim(), order: topOrder(todos, listId) }, Date.now()))
    setText('')
  }
  if (text === null) {
    return (
      <button type="button" onClick={() => setText('')} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-navy-700 hover:bg-stone-100">
        <PlusIcon className="h-5 w-5" />
        タスクを追加
      </button>
    )
  }
  return (
    <div className="flex items-center gap-3 bg-stone-100 px-4 py-2">
      <span className="h-[19px] w-[19px] shrink-0 rounded-full is-circle ring-[1.6px] ring-stone-400" aria-hidden />
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (add(), setText(null))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) add()
          if (e.key === 'Escape') setText(null)
        }}
        placeholder="タイトル"
        aria-label="新しいタスク"
        className="min-w-0 flex-1 bg-transparent py-1 text-ink outline-none placeholder:text-stone-500"
      />
    </div>
  )
}

export function TodoBoard() {
  const { uid, todos, todoLists } = useData()
  const today = useToday()
  const pc = useIsPc()
  const toast = useToast()
  const actions = useTodoActions()
  const [tab, setTab] = usePersisted<string>('studyplan.todo.tab', todoLists[0].id)
  const [hiddenLists, setHiddenLists] = usePersisted<string[]>('studyplan.todo.hidden', [])
  const [opened, setOpened] = useState<string | null>(null)
  const [adding, setAdding] = useState<{ listId?: string; starred?: boolean } | null>(null)
  const [naming, setNaming] = useState<{ list?: TodoList } | null>(null)
  const [menu, setMenu] = useState<{ kind: 'sort' | 'more' | 'delete'; list: TodoList } | null>(null)
  const drag = useTodoDrag({
    onDrop: (id, place) => {
      const todo = todos.find((t) => t.id === id)
      if (todo) actions.move(todo, place, place.listId !== listIdOf(todo, todoLists) ? `「${todoLists.find((l) => l.id === place.listId)?.name}」に移動しました` : undefined)
    },
    onSwipe: (id) => {
      const todo = todos.find((t) => t.id === id)
      if (todo) actions.complete(todo)
    },
  })

  const inList = (id: string) => todos.filter((t) => listIdOf(t, todoLists) === id)
  const current = tab === STARRED ? null : (todoLists.find((l) => l.id === tab) ?? todoLists[0])
  const starred = starredTodos(todos)
  const nameOf = (t: Todo) => todoLists.find((l) => l.id === listIdOf(t, todoLists))?.name

  const item = (todo: Todo, depth: 0 | 1 = 0, listName?: string) => (
    <TodoItem
      key={todo.id}
      todo={todo}
      depth={depth}
      listName={listName}
      dragging={drag.view?.id === todo.id}
      onToggle={() => (todo.done ? actions.reopen(todo) : actions.complete(todo))}
      onOpen={() => setOpened(todo.id)}
      onStar={() => actions.toggleStar(todo)}
    />
  )

  function panel(list: TodoList) {
    const mine = inList(list.id)
    const sections = todoSections(mine, list.sort, today)
    const done = doneRows(mine)
    return (
      <ListPanel
        key={list.id}
        title={list.name}
        listId={list.id}
        sortable={list.sort === 'manual'}
        actions={
          <>
            <ToolButton icon="sort" label={`並べ替え：${TODO_SORT_LABEL[list.sort]}`} active={list.sort !== 'manual'} onClick={() => setMenu({ kind: 'sort', list })} />
            <ToolButton icon="more" label="リストのメニュー" onClick={() => setMenu({ kind: 'more', list })} />
          </>
        }
      >
        {pc && <InlineAdd listId={list.id} />}
        {sections.length === 0 ? (
          done.length > 0 ? (
            <EmptyList title="すべてのタスクが完了しました">おつかれさまでした</EmptyList>
          ) : (
            <EmptyList title="タスクはまだありません">「＋」でやることを追加します</EmptyList>
          )
        ) : (
          sections.map((s) => (
            <div key={s.key} className="pb-2">
              {s.label && <h3 className={`px-4 pt-3 pb-1 text-xs font-semibold tracking-wide ${s.key === 'past' ? 'text-red-700' : 'text-stone-500'}`}>{s.label}</h3>}
              <ul>{s.rows.map((r) => item(r.todo, r.depth))}</ul>
            </div>
          ))
        )}
        <DoneSection count={done.length}>{done.map((r) => item(r.todo, r.depth))}</DoneSection>
      </ListPanel>
    )
  }

  const starredPanel = (
    <ListPanel title="スター付きのタスク">
      {starred.length === 0 ? (
        <EmptyList title="スター付きのタスクはありません">大事なタスクに星を付けると、ここにまとまります</EmptyList>
      ) : (
        <ul className="pb-2">{starred.map((t) => item(t, 0, nameOf(t)))}</ul>
      )}
    </ListPanel>
  )

  const overlay = drag.view && (
    <>
      {drag.view.line && (
        <div className="pointer-events-none fixed z-40 h-[3px] -translate-y-1/2 bg-navy-600" style={drag.view.line} aria-hidden />
      )}
      <div
        className="pointer-events-none fixed z-50 max-w-[16rem] truncate bg-stone-100 px-4 py-2.5 text-[15px] text-ink ring-1 ring-navy-600"
        style={{ left: drag.view.x + 12, top: drag.view.y - 20 }}
        aria-hidden
      >
        {drag.view.title}
      </div>
    </>
  )

  function moveList(list: TodoList, delta: -1 | 1) {
    saveTodoLists(uid, moveTodoList(todoLists, list.id, delta))
  }
  function removeList(list: TodoList) {
    deleteTodoList(uid, list.id, inList(list.id).map((t) => t.id))
    setTab(DEFAULT_TODO_LIST_ID)
    toast(`リスト「${list.name}」を削除しました`)
  }

  const sheets = (
    <>
      {opened && <TodoSheet key={opened} todoId={opened} onClose={() => setOpened(null)} />}
      {adding && <AddTodoSheet init={adding} onClose={() => setAdding(null)} />}
      {naming && (
        <ListNameSheet
          list={naming.list}
          onSaved={(id) => {
            setTab(id)
          }}
          onClose={() => setNaming(null)}
        />
      )}
      {menu?.kind === 'sort' && (
        <MenuSheet
          title="並べ替え"
          subtitle={menu.list.name}
          onClose={() => setMenu(null)}
          options={SORTS.map((sort) => ({ label: TODO_SORT_LABEL[sort], checked: menu.list.sort === sort, onClick: () => saveTodoLists(uid, [{ ...menu.list, sort }]) }))}
        />
      )}
      {menu?.kind === 'more' && (
        <MenuSheet
          title={menu.list.name}
          onClose={() => setMenu(null)}
          options={[
            { label: 'リスト名を変更', icon: 'edit', onClick: () => setNaming({ list: menu.list }) },
            { label: pc ? 'リストを左へ' : 'タブを左へ', icon: 'undo', disabled: todoLists[0].id === menu.list.id, onClick: () => moveList(menu.list, -1) },
            { label: pc ? 'リストを右へ' : 'タブを右へ', icon: 'redo', disabled: todoLists[todoLists.length - 1].id === menu.list.id, onClick: () => moveList(menu.list, 1) },
            {
              label: '完了したタスクをすべて削除',
              icon: 'check',
              disabled: !inList(menu.list.id).some((t) => t.done),
              onClick: () => actions.clearDone(inList(menu.list.id).filter((t) => t.done)),
            },
            {
              label: 'リストを削除',
              icon: 'trash',
              danger: true,
              disabled: menu.list.id === DEFAULT_TODO_LIST_ID,
              hint: menu.list.id === DEFAULT_TODO_LIST_ID ? '最初からあるリストは削除できません' : undefined,
              onClick: () => (inList(menu.list.id).length ? setMenu({ kind: 'delete', list: menu.list }) : removeList(menu.list)),
            },
          ]}
        />
      )}
      {menu?.kind === 'delete' && (
        <MenuSheet
          title="このリストを削除しますか？"
          subtitle={menu.list.name}
          onClose={() => setMenu(null)}
          options={[{ label: `リストとタスク${inList(menu.list.id).length}件を削除`, hint: '元に戻せません', icon: 'trash', danger: true, onClick: () => removeList(menu.list) }]}
        />
      )}
    </>
  )

  if (pc) {
    const shownLists = todoLists.filter((l) => !hiddenLists.includes(l.id))
    return (
      <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-6">
        <nav aria-label="リスト" className="sticky top-8">
          <Button className="mb-4 flex w-full items-center justify-center gap-2" onClick={() => setAdding({})}>
            <PlusIcon />
            作成
          </Button>
          <SideRow icon="check" label="すべてのタスク" active={tab !== STARRED} onClick={() => setTab(todoLists[0].id)} />
          <SideRow icon="star" label="スター付き" active={tab === STARRED} count={starred.length} onClick={() => setTab(STARRED)} />
          <p className="mt-4 mb-1 px-3 text-xs font-semibold tracking-wide text-stone-500">リスト</p>
          {todoLists.map((l) => (
            <SideRow
              key={l.id}
              label={l.name}
              checked={!hiddenLists.includes(l.id)}
              count={inList(l.id).filter((t) => !t.done).length}
              onClick={() => setHiddenLists(hiddenLists.includes(l.id) ? hiddenLists.filter((x) => x !== l.id) : [...hiddenLists, l.id])}
            />
          ))}
          <SideRow icon="plus" label="新しいリストを作成" onClick={() => setNaming({})} />
        </nav>
        <div ref={drag.rootRef} onPointerDown={drag.onPointerDown} className="thin-scroll flex items-start gap-4 overflow-x-auto pb-4 pl-px pt-px">
          {tab === STARRED ? starredPanel : shownLists.length ? shownLists.map(panel) : <EmptyList title="表示するリストがありません">左の一覧で、表示するリストにチェックを入れてください</EmptyList>}
        </div>
        {overlay}
        {sheets}
      </div>
    )
  }

  return (
    <>
      <TabStrip
        current={current?.id ?? STARRED}
        onSelect={setTab}
        tabs={[
          { key: STARRED, name: 'スター付き', label: <NoteIcon name="star" filled={!current} className="h-5 w-5" /> },
          ...todoLists.map((l) => ({ key: l.id, name: l.name, label: l.name })),
        ]}
      >
        <button type="button" onClick={() => setNaming({})} className="flex h-11 shrink-0 items-center gap-1 px-3.5 text-sm whitespace-nowrap text-stone-600">
          <PlusIcon />
          新しいリスト
        </button>
      </TabStrip>
      <div ref={drag.rootRef} onPointerDown={drag.onPointerDown} className="overflow-x-clip pb-16">
        {current ? panel(current) : starredPanel}
      </div>
      <Fab label="新しいタスクを追加" onClick={() => setAdding(current ? { listId: current.id } : { starred: true })} />
      {overlay}
      {sheets}
    </>
  )
}
