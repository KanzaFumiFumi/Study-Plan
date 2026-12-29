import { describe, expect, test } from 'vitest'
import { calendarItems, setCalendarColor, visibleCalendars, type CalSources } from './events.ts'
import { makeExam, makeTask } from './test-helpers.ts'
import { makeTodo } from './todos.ts'
import { NO_CALENDAR_COLORS, type CalendarColors } from './types.ts'

const D = '2026-12-30'
const google = (id: string, calendarId: string) => ({ id, calendarId, title: id, startDate: D, endDate: D, startTime: null, endTime: null })
const src: CalSources = {
  exams: [makeExam({ id: 'e', name: '模試', date: D })],
  events: [],
  calendars: visibleCalendars([]),
  google: [google('祝日', 'ja.japanese#holiday@group.v.calendar.google.com'), google('部活', 'club')],
  todos: [makeTodo({ id: 't1', listId: 'default', order: 0, title: 'やること', date: D }, 1), makeTodo({ id: 't2', listId: 'shop', order: 0, title: '買い物', date: D }, 1)],
  tasks: [
    makeTask({ id: 'a', type: 'assignment', dueDate: D }),
    makeTask({ id: 'c', type: 'cycle', dueDate: D }),
    makeTask({ id: 'f', type: 'first', dueDate: D }),
    makeTask({ id: 'm', type: 'memorize', dueDate: D }),
  ],
  taskTitle: (t) => t.id,
}
const colorsOf = (colors?: CalendarColors) => Object.fromEntries(calendarItems({ ...src, colors }, D, D).map((i) => [i.title, i.color]))

describe('カレンダーの色（v0.17）', () => {
  test('選んでいなければ、どれも元の見た目（null）', () => {
    expect(new Set(Object.values(colorsOf()))).toEqual(new Set([null]))
  })

  test('種類・Google のカレンダー・ToDo のリストごとの色。リストの色は ToDo 全体の色より優先する', () => {
    let c = NO_CALENDAR_COLORS
    c = setCalendarColor(c, 'layers', 'exam', 'tomato')
    c = setCalendarColor(c, 'layers', 'assignment', 'tangerine')
    c = setCalendarColor(c, 'layers', 'cycle', 'basil')
    c = setCalendarColor(c, 'layers', 'memorize', 'grape')
    c = setCalendarColor(c, 'layers', 'todo', 'peacock')
    c = setCalendarColor(c, 'lists', 'shop', 'banana')
    c = setCalendarColor(c, 'google', 'ja.japanese#holiday@group.v.calendar.google.com', 'flamingo')
    expect(colorsOf(c)).toEqual({ 模試: 'tomato', 祝日: 'flamingo', 部活: null, やること: 'peacock', 買い物: 'banana', a: 'tangerine', c: 'basil', f: 'basil', m: 'grape' })
    // 元に戻すと、そのキーごとなくなる（リストは全体の色に戻る）
    c = setCalendarColor(setCalendarColor(c, 'lists', 'shop', null), 'layers', 'exam', null)
    expect(c.lists).toEqual({})
    expect(colorsOf(c)).toMatchObject({ 模試: null, 買い物: 'peacock' })
    expect(NO_CALENDAR_COLORS).toEqual({ layers: {}, google: {}, lists: {} })
  })
})
