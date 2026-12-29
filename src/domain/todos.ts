import { addDays, daysBetween, formatMonthDay, jstMs, weekdayOf } from './date.ts'
import { nextOccurrence } from './repeat.ts'
import type { ISODate, Todo, TodoList, TodoSort } from './types.ts'

// ToDo（v0.14〜、Google ToDo リストと同じ使い方）。学習のタスク（tasks）とは別に持つ。
// 完了したものは消すまで「完了」に残る。親を完了するとサブタスクも完了、繰り返しは次の回を1つだけ作る。

/** 「マイタスク」。消せないリストで、保存されていなくてもあるものとして扱う */
export const DEFAULT_TODO_LIST_ID = 'default'

export const TODO_SORT_LABEL: Record<TodoSort, string> = {
  manual: '指定した順序',
  date: '日付',
  deadline: '期限',
  starred: '最近スターを付けた',
  title: 'タイトル',
}

/** ToDo の変更（data 層がまとめて保存する） */
export interface TodoChanges {
  create: Todo[]
  update: { id: string; patch: Partial<Omit<Todo, 'id'>> }[]
  remove: string[]
}

export const noTodoChanges = (): TodoChanges => ({ create: [], update: [], remove: [] })

/** 変更を取り消す変更（「元に戻す」用）。todos は変更する前の ToDo */
export function invertTodoChanges(changes: TodoChanges, todos: Todo[]): TodoChanges {
  const touched = new Set([...changes.update.map((u) => u.id), ...changes.remove])
  return { create: todos.filter((t) => touched.has(t.id)), update: [], remove: changes.create.map((t) => t.id) }
}

const byOrder = (a: Todo, b: Todo) => a.order - b.order || b.createdAt - a.createdAt || a.id.localeCompare(b.id)

/** 画面に出すリスト（並び順）。「マイタスク」がまだ保存されていなければ先頭に足す */
export function visibleTodoLists(saved: TodoList[]): TodoList[] {
  const lists = saved.some((l) => l.id === DEFAULT_TODO_LIST_ID)
    ? saved
    : [{ id: DEFAULT_TODO_LIST_ID, name: 'マイタスク', order: -1, sort: 'manual' as const, createdAt: 0 }, ...saved]
  return [...lists].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

/** 存在しないリスト（消したリストなど）に入っている ToDo は「マイタスク」に出す */
export function listIdOf(todo: Todo, lists: TodoList[]): string {
  return lists.some((l) => l.id === todo.listId) ? todo.listId : DEFAULT_TODO_LIST_ID
}

export function childrenOf(todos: Todo[], parentId: string): Todo[] {
  return todos.filter((t) => t.parentId === parentId).sort(byOrder)
}

/** 新しい ToDo を置く順番（いちばん上） */
export function topOrder(todos: Todo[], listId: string): number {
  return Math.min(0, ...todos.filter((t) => t.listId === listId && !t.parentId).map((t) => t.order)) - 1
}

/** 新しいサブタスクを置く順番（いちばん下） */
export function bottomChildOrder(todos: Todo[], parentId: string): number {
  return Math.max(0, ...todos.filter((t) => t.parentId === parentId).map((t) => t.order)) + 1
}

export function makeTodo(init: Partial<Todo> & Pick<Todo, 'id' | 'listId' | 'order'>, now: number): Todo {
  return {
    parentId: null,
    title: '',
    details: '',
    date: null,
    time: null,
    deadline: null,
    repeat: null,
    repeatStart: null,
    starred: false,
    starredAt: null,
    done: false,
    completedAt: null,
    createdFrom: null,
    noteId: null,
    createdAt: now,
    updatedAt: now,
    ...init,
  }
}

export interface TodoRow {
  todo: Todo
  depth: 0 | 1
}

/** 並べた ToDo。日付の順のときは見出し（今日・明日など）ごと、それ以外は見出しなしの1つ */
export interface TodoSection {
  key: string
  label: string | null
  rows: TodoRow[]
}

const compareDate = (a: Todo, b: Todo) =>
  (a.date ?? '9999').localeCompare(b.date ?? '9999') || (a.time ?? '').localeCompare(b.time ?? '') || byOrder(a, b)

function sectionOfDate(date: ISODate | null, today: ISODate, noDate: string): { key: string; label: string } {
  if (!date) return { key: 'none', label: noDate }
  if (date < today) return { key: 'past', label: '期限切れ' }
  return { key: date, label: relativeDay(date, today) }
}

/**
 * リストに出す未完了の ToDo。
 * - 指定した順序・タイトル・スター：サブタスクは親のすぐ下（親が完了・削除されたサブタスクは単独で出す）
 * - 日付・期限：サブタスクもばらして、日付ごとの見出しで分ける
 */
export function todoSections(todos: Todo[], sort: TodoSort, today: ISODate): TodoSection[] {
  const open = todos.filter((t) => !t.done)
  if (sort === 'date' || sort === 'deadline') {
    const dateOf = (t: Todo) => (sort === 'date' ? t.date : t.deadline)
    const list =
      sort === 'date'
        ? [...open].sort(compareDate)
        : [...open].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || compareDate(a, b))
    const sections: TodoSection[] = []
    for (const todo of list) {
      const { key, label } = sectionOfDate(dateOf(todo), today, sort === 'date' ? '日付なし' : '期限なし')
      const last = sections[sections.length - 1]
      if (last?.key === key) last.rows.push({ todo, depth: 0 })
      else sections.push({ key, label, rows: [{ todo, depth: 0 }] })
    }
    return sections
  }
  const compare =
    sort === 'title'
      ? (a: Todo, b: Todo) => a.title.localeCompare(b.title, 'ja') || byOrder(a, b)
      : sort === 'starred'
        ? (a: Todo, b: Todo) => (b.starredAt ?? 0) - (a.starredAt ?? 0) || byOrder(a, b)
        : byOrder
  const ids = new Set(open.map((t) => t.id))
  const rows: TodoRow[] = []
  for (const todo of open.filter((t) => !t.parentId || !ids.has(t.parentId)).sort(compare)) {
    rows.push({ todo, depth: 0 })
    for (const child of open.filter((t) => t.parentId === todo.id).sort(compare)) rows.push({ todo: child, depth: 1 })
  }
  return rows.length ? [{ key: 'all', label: null, rows }] : []
}

/** 完了した ToDo（新しく完了した順）。親も完了しているサブタスクは、親のすぐ下に入れる */
export function doneRows(todos: Todo[]): TodoRow[] {
  const done = todos.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0) || byOrder(a, b))
  const ids = new Set(done.map((t) => t.id))
  const rows: TodoRow[] = []
  for (const todo of done) {
    if (todo.parentId && ids.has(todo.parentId)) continue
    rows.push({ todo, depth: 0 })
    for (const child of done.filter((t) => t.parentId === todo.id).sort(byOrder)) rows.push({ todo: child, depth: 1 })
  }
  return rows
}

/** スター付きの未完了（最近スターを付けた順） */
export function starredTodos(todos: Todo[]): Todo[] {
  return todos.filter((t) => t.starred && !t.done).sort((a, b) => (b.starredAt ?? 0) - (a.starredAt ?? 0) || byOrder(a, b))
}

/** ホームの「今日の ToDo」：やる日か期限が今日以前の未完了を、日付・時刻の順に */
export function todosForToday(todos: Todo[], today: ISODate): Todo[] {
  return todos.filter((t) => !t.done && ((t.date && t.date <= today) || (t.deadline && t.deadline <= today))).sort(compareDate)
}

/** 繰り返しの次の回（親と、まっさらに戻したサブタスク）。もう次がなければ空 */
function nextRound(todo: Todo, children: Todo[], today: ISODate, now: number, makeId: () => string): Todo[] {
  if (!todo.repeat || !todo.date) return []
  const date = nextOccurrence(todo.repeatStart ?? todo.date, todo.repeat, todo.date, today)
  if (!date) return []
  const shift = daysBetween(todo.date, date)
  const id = makeId()
  const fresh = { done: false, completedAt: null, createdAt: now, updatedAt: now }
  return [
    { ...todo, ...fresh, id, date, deadline: todo.deadline && addDays(todo.deadline, shift), repeatStart: todo.repeatStart ?? todo.date, createdFrom: todo.id },
    ...children.map((c) => ({ ...c, ...fresh, id: makeId(), parentId: id, date: c.date && addDays(c.date, shift), deadline: c.deadline && addDays(c.deadline, shift) })),
  ]
}

/** 完了する。サブタスクも一緒に完了し、繰り返しなら次の回を作る */
export function completeTodo(todo: Todo, todos: Todo[], today: ISODate, now: number, makeId: () => string): TodoChanges {
  const children = childrenOf(todos, todo.id)
  const patch = { done: true, completedAt: now, updatedAt: now }
  return {
    create: nextRound(todo, children, today, now, makeId),
    update: [todo, ...children.filter((c) => !c.done)].map((t) => ({ id: t.id, patch })),
    remove: [],
  }
}

/**
 * 未完了に戻す。同じときに完了したサブタスクも戻し、完了で自動にできた次の回（まだ終えていなければ）を消す。
 * 次の回をもう終えている・消しているときは、二重に増えないよう、この ToDo の繰り返しをやめる。
 */
export function reopenTodo(todo: Todo, todos: Todo[], now: number): TodoChanges {
  const next = todos.find((t) => t.createdFrom === todo.id && !t.done)
  const patch: Partial<Todo> = { done: false, completedAt: null, updatedAt: now }
  const children = childrenOf(todos, todo.id).filter((c) => c.done && c.completedAt === todo.completedAt)
  return {
    create: [],
    update: [
      { id: todo.id, patch: todo.repeat && !next ? { ...patch, repeat: null, repeatStart: null } : patch },
      ...children.map((c) => ({ id: c.id, patch })),
    ],
    remove: next ? [next.id, ...childrenOf(todos, next.id).map((c) => c.id)] : [],
  }
}

/** 消す（サブタスクも）。繰り返しの「この回だけ」なら次の回を作る */
export function removeTodo(todo: Todo, todos: Todo[], only: 'all' | 'this', today: ISODate, now: number, makeId: () => string): TodoChanges {
  const children = childrenOf(todos, todo.id)
  return {
    create: only === 'this' ? nextRound(todo, children, today, now, makeId) : [],
    update: [],
    remove: [todo.id, ...children.map((c) => c.id)],
  }
}

/** 置く場所：beforeId の前（null ならいちばん下）。parentId があればそのサブタスクにする */
export interface TodoPlace {
  listId: string
  parentId: string | null
  beforeId: string | null
}

/**
 * ToDo を動かす（並べ替え・別のリストへ・サブタスクにする・サブタスクをやめる）。
 * サブタスクを持つ ToDo は、ほかの ToDo のサブタスクにはできない（入れ子は1段だけ）。
 */
export function moveTodo(todo: Todo, todos: Todo[], place: TodoPlace, now: number): TodoChanges {
  const children = childrenOf(todos, todo.id)
  if (place.parentId && (children.length > 0 || place.parentId === todo.id)) return noTodoChanges()
  if (place.beforeId === todo.id) return noTodoChanges()
  const siblings = todos
    .filter((t) => t.id !== todo.id && (place.parentId ? t.parentId === place.parentId : t.listId === place.listId && !t.parentId))
    .sort(byOrder)
  const at = place.beforeId ? siblings.findIndex((t) => t.id === place.beforeId) : siblings.length
  siblings.splice(at < 0 ? siblings.length : at, 0, todo)

  const update: TodoChanges['update'] = []
  siblings.forEach((t, order) => {
    if (t.id === todo.id) {
      const patch: Partial<Todo> = {}
      if (t.order !== order) patch.order = order
      if (t.listId !== place.listId) patch.listId = place.listId
      if (t.parentId !== place.parentId) patch.parentId = place.parentId
      if (Object.keys(patch).length) update.push({ id: t.id, patch: { ...patch, updatedAt: now } })
    } else if (t.order !== order) update.push({ id: t.id, patch: { order } })
  })
  if (todo.listId !== place.listId) for (const c of children) update.push({ id: c.id, patch: { listId: place.listId } })
  return { create: [], update, remove: [] }
}

/** ひとつ上の ToDo のサブタスクにする（できなければ null） */
export function indentPlace(todo: Todo, todos: Todo[]): TodoPlace | null {
  if (todo.parentId || todos.some((t) => t.parentId === todo.id)) return null
  const roots = todos.filter((t) => t.listId === todo.listId && !t.parentId && !t.done).sort(byOrder)
  const above = roots[roots.findIndex((t) => t.id === todo.id) - 1]
  return above ? { listId: todo.listId, parentId: above.id, beforeId: null } : null
}

/** サブタスクをやめて、親のすぐ下に置く */
export function outdentPlace(todo: Todo, todos: Todo[]): TodoPlace | null {
  if (!todo.parentId) return null
  const roots = todos.filter((t) => t.listId === todo.listId && !t.parentId).sort(byOrder)
  const next = roots[roots.findIndex((t) => t.id === todo.parentId) + 1]
  return { listId: todo.listId, parentId: null, beforeId: next?.id ?? null }
}

/** リストの順番を入れ替える */
export function moveTodoList(lists: TodoList[], id: string, delta: -1 | 1): TodoList[] {
  const next = [...lists]
  const i = next.findIndex((l) => l.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= next.length) return []
  ;[next[i], next[j]] = [next[j], next[i]]
  return next.map((l, order) => ({ ...l, order })).filter((l) => lists.find((x) => x.id === l.id)!.order !== l.order)
}

/** メモのリマインダー（v0.16〜）：未完了のもの。なければ最後に完了したもの */
export function reminderOfNote(todos: Todo[], noteId: string): Todo | null {
  const list = todos.filter((t) => t.noteId === noteId && t.date)
  return list.find((t) => !t.done) ?? list.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0] ?? null
}

// ---- 表示 ----

/** `今日`・`明日`・`昨日`・`3日前`・`12月30日(水)`（今年でなければ年つき） */
export function relativeDay(date: ISODate, today: ISODate): string {
  const diff = daysBetween(today, date)
  if (diff === 0) return '今日'
  if (diff === 1) return '明日'
  if (diff === -1) return '昨日'
  if (diff < 0 && diff >= -7) return `${-diff}日前`
  const year = date.slice(0, 4) === today.slice(0, 4) ? '' : `${Number(date.slice(0, 4))}年`
  return `${year}${formatMonthDay(date)}(${weekdayOf(date)})`
}

/** 時刻を過ぎているか（終日なら、その日が終わってから） */
export function isTodoOverdue(todo: Todo, now: number): boolean {
  if (!todo.date || todo.done) return false
  return now >= (todo.time ? jstMs(todo.date, todo.time) : jstMs(addDays(todo.date, 1), '00:00'))
}

/** 知らせる時刻（ミリ秒）。時刻のない ToDo は、その日の朝9時（Google ToDo リストと同じ） */
export function todoReminderAt(todo: Todo): number | null {
  return todo.date && !todo.done ? jstMs(todo.date, todo.time ?? '09:00') : null
}

/** from より後、to までに知らせる時刻が来た ToDo（古い順）。書いた・直した時点でもう過ぎていたものは知らせない */
export function dueTodoReminders(todos: Todo[], from: number, to: number): Todo[] {
  const at = (t: Todo) => todoReminderAt(t) ?? Infinity
  return todos.filter((t) => at(t) > Math.max(from, t.updatedAt) && at(t) <= to).sort((a, b) => at(a) - at(b))
}
