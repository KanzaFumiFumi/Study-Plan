import { describe, expect, test } from 'vitest'
import { jstMs } from './date.ts'
import { WEEKDAYS_REPEAT, describeRepeat, nextOccurrence, occurrencesBetween, simpleRepeat } from './repeat.ts'
import {
  completeTodo,
  doneRows,
  dueTodoReminders,
  indentPlace,
  invertTodoChanges,
  isTodoOverdue,
  listIdOf,
  makeTodo,
  moveTodo,
  moveTodoList,
  outdentPlace,
  relativeDay,
  removeTodo,
  reopenTodo,
  starredTodos,
  todoSections,
  todosForToday,
  topOrder,
  visibleTodoLists,
  type TodoChanges,
} from './todos.ts'
import type { RepeatRule, Todo, TodoList } from './types.ts'

const NOW = 1000
const T = '2026-12-30' // 水曜日。第5水曜日で、最終水曜日
const todo = (id: string, o: Partial<Todo> = {}) => makeTodo({ id, listId: 'default', order: 0, title: id, ...o }, 1)
const ids = () => {
  let n = 0
  return () => `new${++n}`
}
/** 変更を当てた後の ToDo */
function apply(todos: Todo[], c: TodoChanges): Todo[] {
  const patch = new Map(c.update.map((u) => [u.id, u.patch]))
  return [...todos.filter((t) => !c.remove.includes(t.id)).map((t) => ({ ...t, ...patch.get(t.id) })), ...c.create]
}
const names = (todos: Todo[], listId = 'default') =>
  todoSections(todos.filter((t) => t.listId === listId), 'manual', T).flatMap((s) => s.rows.map((r) => (r.depth ? `-${r.todo.title}` : r.todo.title)))

describe('繰り返しの日付（v0.14）', () => {
  const rule = (o: Partial<RepeatRule>): RepeatRule => ({ ...simpleRepeat('day', T), ...o })

  test('毎日・3日ごと・回数・終わりの日', () => {
    expect(occurrencesBetween(T, rule({}), T, '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(occurrencesBetween(T, rule({ interval: 3 }), '2027-01-01', '2027-01-08')).toEqual(['2027-01-02', '2027-01-05', '2027-01-08'])
    expect(occurrencesBetween(T, rule({ end: { type: 'count', count: 2 } }), T, '2027-02-01')).toEqual(['2026-12-30', '2026-12-31'])
    expect(occurrencesBetween(T, rule({ end: { type: 'until', date: '2026-12-31' } }), T, '2027-02-01')).toEqual(['2026-12-30', '2026-12-31'])
  })

  test('毎週の曜日。2週間ごとは、始まりの週から数える（週は日曜はじまり）', () => {
    const mw = rule({ freq: 'week', weekdays: [3, 1] })
    expect(occurrencesBetween(T, mw, T, '2027-01-12')).toEqual(['2026-12-30', '2027-01-04', '2027-01-06', '2027-01-11'])
    expect(occurrencesBetween(T, { ...mw, interval: 2 }, T, '2027-01-20')).toEqual(['2026-12-30', '2027-01-11', '2027-01-13'])
    // 始まりの日が曜日に入っていなければ、次に当たる日から数える
    expect(occurrencesBetween('2027-01-02', { ...WEEKDAYS_REPEAT, end: { type: 'count', count: 2 } }, '2027-01-01', '2027-02-01')).toEqual(['2027-01-04', '2027-01-05'])
  })

  test('毎月：同じ日（ない月は飛ばす）・第N曜日・最終曜日。毎年の2月29日はうるう年だけ', () => {
    const month = (o: Partial<RepeatRule>) => rule({ freq: 'month', ...o })
    expect(occurrencesBetween('2027-01-31', month({}), '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31'])
    expect(occurrencesBetween('2027-01-20', month({ monthly: 'nth' }), '2027-01-01', '2027-03-31')).toEqual(['2027-01-20', '2027-02-17', '2027-03-17'])
    expect(occurrencesBetween(T, month({ monthly: 'last' }), T, '2027-02-28')).toEqual(['2026-12-30', '2027-01-27', '2027-02-24'])
    expect(nextOccurrence('2028-02-29', rule({ freq: 'year' }), '2028-02-29')).toBe('2032-02-29')
    expect(nextOccurrence(T, rule({ end: { type: 'count', count: 1 } }), T)).toBeNull()
  })

  test('表示の文', () => {
    expect(describeRepeat(rule({}), T)).toBe('毎日')
    expect(describeRepeat(WEEKDAYS_REPEAT, T)).toBe('毎週 平日（月〜金）')
    expect(describeRepeat(rule({ freq: 'week', interval: 2, weekdays: [3, 1] }), T)).toBe('2週間ごと 月・水曜日')
    expect(describeRepeat(rule({ freq: 'month', monthly: 'last', end: { type: 'count', count: 5 } }), T)).toBe('毎月 最終水曜日、5回')
    expect(describeRepeat(rule({ freq: 'year', end: { type: 'until', date: '2030-01-01' } }), T)).toBe('毎年 12月30日、2030年1月1日まで')
  })
})

describe('ToDo（v0.14）', () => {
  const tree = [
    todo('A', { order: 0 }),
    todo('a1', { parentId: 'A', order: 0 }),
    todo('a2', { parentId: 'A', order: 1 }),
    todo('B', { order: 1 }),
    todo('C', { order: 2 }),
  ]

  test('「マイタスク」は保存していなくても先頭にある。消したリストの ToDo はマイタスクに出す', () => {
    const list: TodoList = { id: 'x', name: '買い物', order: 0, sort: 'manual', createdAt: 5 }
    const lists = visibleTodoLists([list])
    expect(lists.map((l) => l.name)).toEqual(['マイタスク', '買い物'])
    expect(visibleTodoLists([{ ...list, id: 'default', name: 'やること', order: 3 }, list]).map((l) => l.name)).toEqual(['買い物', 'やること'])
    expect(listIdOf(todo('t', { listId: 'gone' }), lists)).toBe('default')
    expect(moveTodoList(lists, 'x', -1).map((l) => [l.id, l.order])).toEqual([['default', 1]])
    expect(moveTodoList(lists, 'x', 1)).toEqual([])
  })

  test('指定した順序：サブタスクは親のすぐ下。新しい ToDo はいちばん上', () => {
    expect(names(tree)).toEqual(['A', '-a1', '-a2', 'B', 'C'])
    expect(names([...tree, todo('N', { order: topOrder(tree, 'default') })])[0]).toBe('N')
    // 親だけ完了したサブタスクは単独で出す
    expect(names(tree.map((t) => (t.id === 'A' ? { ...t, done: true } : t)))).toEqual(['a1', 'a2', 'B', 'C'])
  })

  test('日付の順は、期限切れ・今日・明日・先の日・日付なしの見出しで分ける', () => {
    const list = [
      todo('none'),
      todo('late', { date: '2026-12-28' }),
      todo('today2', { date: T, time: '17:00' }),
      todo('today1', { date: T }),
      todo('tomorrow', { date: '2026-12-31' }),
      todo('next', { date: '2027-01-04' }),
    ]
    expect(todoSections(list, 'date', T).map((s) => [s.label, s.rows.map((r) => r.todo.title)])).toEqual([
      ['期限切れ', ['late']],
      ['今日', ['today1', 'today2']],
      ['明日', ['tomorrow']],
      ['2027年1月4日(月)', ['next']],
      ['日付なし', ['none']],
    ])
    expect(todoSections([todo('い'), todo('あ')], 'title', T)[0].rows.map((r) => r.todo.title)).toEqual(['あ', 'い'])
    expect(todosForToday([...list, todo('dl', { deadline: T })], T).map((t) => t.title)).toEqual(['late', 'today1', 'today2', 'dl'])
    expect(starredTodos([todo('s1', { starred: true, starredAt: 1 }), todo('s2', { starred: true, starredAt: 9 }), todo('n')]).map((t) => t.title)).toEqual(['s2', 's1'])
  })

  test('親を完了するとサブタスクも完了し、戻すと同じときに完了したサブタスクだけ戻る', () => {
    const before = tree.map((t) => (t.id === 'a1' ? { ...t, done: true, completedAt: 5 } : t))
    const after = apply(before, completeTodo(before[0], before, T, NOW, ids()))
    expect(names(after)).toEqual(['B', 'C'])
    expect(doneRows(after).map((r) => [r.todo.title, r.depth])).toEqual([['A', 0], ['a1', 1], ['a2', 1]])
    const back = apply(after, reopenTodo(after[0], after, NOW + 1))
    expect(names(back)).toEqual(['A', '-a2', 'B', 'C'])
  })

  test('繰り返し：完了すると次の回を1つ作る。遅れて完了したら今日以降の回。戻すと次の回は消える', () => {
    const weekly = todo('塾の予習', { date: T, time: '18:00', deadline: '2026-12-31', repeat: simpleRepeat('week', T), repeatStart: T })
    const list = [weekly, todo('教科書', { parentId: weekly.id, done: true, completedAt: 3 })]
    const after = apply(list, completeTodo(weekly, list, T, NOW, ids()))
    const next = after.find((t) => t.createdFrom === weekly.id)!
    expect(next).toMatchObject({ id: 'new1', date: '2027-01-06', time: '18:00', deadline: '2027-01-07', done: false, repeatStart: T })
    expect(after.find((t) => t.parentId === 'new1')).toMatchObject({ title: '教科書', done: false })
    expect(apply(after, reopenTodo(after[0], after, NOW)).map((t) => t.title)).toEqual(['塾の予習', '教科書'])

    // 3週間ためてから完了
    expect(completeTodo(weekly, [weekly], '2027-01-20', NOW, ids()).create[0].date).toBe('2027-01-20')
    // 決めた回数を終えたら、もう作らない
    const last = { ...weekly, repeat: { ...weekly.repeat!, end: { type: 'count' as const, count: 1 } } }
    expect(completeTodo(last, [last], T, NOW, ids()).create).toEqual([])
    // 次の回を先に終えていたら、戻しても二重に増えないよう繰り返しをやめる
    const both = after.map((t) => (t.id === 'new1' ? { ...t, done: true } : t))
    expect(reopenTodo(both[0], both, NOW)).toMatchObject({ remove: [], update: [{ id: weekly.id, patch: { repeat: null } }] })
  })

  test('消す：サブタスクも消える。繰り返しの「この回だけ」は次の回を残す', () => {
    expect(removeTodo(tree[0], tree, 'all', T, NOW, ids()).remove).toEqual(['A', 'a1', 'a2'])
    const daily = todo('日記', { date: T, repeat: simpleRepeat('day', T), repeatStart: T })
    expect(removeTodo(daily, [daily], 'this', T, NOW, ids())).toMatchObject({ remove: ['日記'], create: [{ date: '2026-12-31' }] })
  })

  test('動かす：並べ替え・サブタスクにする・やめる・別のリストへ（サブタスクもついていく）', () => {
    const at = (id: string, list = tree) => list.find((t) => t.id === id)!
    const move = (id: string, place: Parameters<typeof moveTodo>[2]) => apply(tree, moveTodo(at(id), tree, place, NOW))
    expect(names(move('C', { listId: 'default', parentId: null, beforeId: 'A' }))).toEqual(['C', 'A', '-a1', '-a2', 'B'])
    expect(names(move('B', { listId: 'default', parentId: 'A', beforeId: 'a2' }))).toEqual(['A', '-a1', '-B', '-a2', 'C'])
    expect(names(move('B', indentPlace(at('B'), tree)!))).toEqual(['A', '-a1', '-a2', '-B', 'C'])
    expect(names(move('a1', outdentPlace(at('a1'), tree)!))).toEqual(['A', '-a2', 'a1', 'B', 'C'])
    const other = move('A', { listId: 'x', parentId: null, beforeId: null })
    expect(names(other)).toEqual(['B', 'C'])
    expect(names(other, 'x')).toEqual(['A', '-a1', '-a2'])
    // サブタスクを持つものは、ほかのサブタスクにできない。いちばん上はインデントできない
    expect(moveTodo(at('A'), tree, { listId: 'default', parentId: 'B', beforeId: null }, NOW).update).toEqual([])
    expect(indentPlace(at('A'), tree)).toBeNull()
  })

  test('「元に戻す」は、変える前の形にそっくり戻す', () => {
    const daily = todo('日記', { date: T, repeat: simpleRepeat('day', T), repeatStart: T, order: 3 })
    const list = [...tree, daily]
    const sorted = (l: Todo[]) => [...l].sort((a, b) => a.id.localeCompare(b.id))
    for (const change of [completeTodo(daily, list, T, NOW, ids()), removeTodo(tree[0], list, 'all', T, NOW, ids()), moveTodo(tree[4], list, { listId: 'x', parentId: null, beforeId: null }, NOW)]) {
      const undo = invertTodoChanges(change, list)
      const after = apply(list, change)
      const restored = [...after.filter((t) => !undo.remove.includes(t.id) && !undo.create.some((c) => c.id === t.id)), ...undo.create]
      expect(sorted(restored)).toEqual(sorted(list))
    }
  })

  test('遅れと、知らせる時刻（終日は朝9時）', () => {
    const timed = todo('t', { date: T, time: '17:00' })
    const allDay = todo('d', { date: T })
    expect(isTodoOverdue(timed, jstMs(T, '16:59'))).toBe(false)
    expect(isTodoOverdue(timed, jstMs(T, '17:00'))).toBe(true)
    expect(isTodoOverdue(allDay, jstMs(T, '23:59'))).toBe(false)
    const due = (from: string, to: string) => dueTodoReminders([timed, allDay, todo('x')], jstMs(T, from), jstMs(T, to)).map((t) => t.title)
    expect(due('08:59', '09:00')).toEqual(['d'])
    expect(due('08:00', '17:30')).toEqual(['d', 't'])
    expect(due('09:00', '16:00')).toEqual([])
    // 午後に「今日」の ToDo を書いても、朝9時の分は知らせない
    expect(dueTodoReminders([{ ...allDay, updatedAt: jstMs(T, '14:00') }], jstMs(T, '08:00'), jstMs(T, '15:00'))).toEqual([])
    expect(['2026-12-30', '2026-12-29', '2026-12-26', '2026-12-31', '2027-02-01'].map((d) => relativeDay(d, T))).toEqual(['今日', '昨日', '4日前', '明日', '2027年2月1日(月)'])
  })
})
