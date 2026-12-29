import { describe, expect, test } from 'vitest'
import { jstMs } from './date.ts'
import {
  alignToRepeat,
  calendarItems,
  countEventsByDate,
  deleteEvent,
  dueEventReminders,
  editEvent,
  endToForm,
  endToSaved,
  expandEvents,
  invertEventChanges,
  isAllDayItem,
  itemTimeText,
  itemsOn,
  layoutBars,
  layoutDay,
  reminderLabel,
  searchItems,
  visibleCalendars,
  type CalItem,
  type EventChanges,
} from './events.ts'
import { simpleRepeat } from './repeat.ts'
import { makeExam, makeTask } from './test-helpers.ts'
import { makeTodo } from './todos.ts'
import type { CalendarEvent } from './types.ts'

const W = '2026-12-30' // 水曜日
const NOW = 500
const event = (id: string, o: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  calendarId: 'default',
  title: id,
  startDate: W,
  endDate: o.startDate ?? W,
  startTime: '16:00',
  endTime: '17:00',
  location: '',
  description: '',
  color: null,
  reminders: [],
  busy: true,
  repeat: null,
  exdates: [],
  seriesId: null,
  originalDate: null,
  createdAt: 1,
  updatedAt: 1,
  ...o,
})
const ids = () => {
  let n = 0
  return () => `new${++n}`
}
const apply = (events: CalendarEvent[], c: EventChanges) => [...events.filter((e) => !c.remove.includes(e.id) && !c.set.some((s) => s.id === e.id)), ...c.set]
const days = (events: CalendarEvent[], from = W, to = '2027-01-31') => expandEvents(events, from, to).map((i) => `${i.startDate.slice(5)} ${i.event.title}`).sort()
const item = (key: string, o: Partial<CalItem> = {}): CalItem => ({
  key,
  kind: 'event',
  title: key,
  startDate: W,
  endDate: o.startDate ?? W,
  startTime: null,
  endTime: null,
  color: 'gold',
  done: false,
  refId: key,
  text: '',
  ...o,
})

describe('予定の繰り返し（v0.15）', () => {
  const weekly = event('塾', { repeat: simpleRepeat('week', W) })

  test('期間にかかる回だけ。外した回は出さず、前から続く予定も入れる', () => {
    expect(days([{ ...weekly, exdates: ['2027-01-06'] }], W, '2027-01-20')).toEqual(['01-13 塾', '01-20 塾', '12-30 塾'])
    const trip = event('合宿', { startDate: '2026-12-28', endDate: '2027-01-02' })
    expect(days([trip], '2027-01-01', '2027-01-05')).toEqual(['12-28 合宿'])
    expect(expandEvents([event('夜行', { endDate: '2026-12-31', repeat: simpleRepeat('week', W) })], '2027-01-07', '2027-01-07')).toMatchObject([{ startDate: '2027-01-06', endDate: '2027-01-07' }])
  })

  test('日付ごとの数（続く予定は毎日数える）', () => {
    const trip = event('合宿', { startDate: '2026-12-28', endDate: '2026-12-31' })
    expect([...countEventsByDate([weekly, trip], W, '2027-01-06')]).toEqual([[W, 2], ['2027-01-06', 1], ['2026-12-31', 1]])
  })

  test('この予定だけ直す：その回は別の予定になり、元の繰り返しからは外れる', () => {
    const c = editEvent(weekly, '2027-01-06', { ...weekly, title: '塾（振替）', startDate: '2027-01-07', endDate: '2027-01-07' }, 'this', [weekly], ids(), NOW)
    expect(days(apply([weekly], c), W, '2027-01-13')).toEqual(['01-07 塾（振替）', '01-13 塾', '12-30 塾'])
    expect(c.set[1]).toMatchObject({ seriesId: '塾', originalDate: '2027-01-06', repeat: null })
  })

  test('これ以降を直す：元は前の日までで止まり、曜日を動かすと曜日も変わる。回数は残りを引き継ぐ', () => {
    const five = { ...weekly, repeat: { ...weekly.repeat!, end: { type: 'count' as const, count: 5 } } }
    const override = event('前の振替', { seriesId: '塾', originalDate: '2027-01-20', startDate: '2027-01-21' })
    const c = editEvent(five, '2027-01-13', { ...five, title: '塾(金)', startDate: '2027-01-15', endDate: '2027-01-15' }, 'following', [five, override], ids(), NOW)
    expect(days(apply([five, override], c), W, '2027-03-31')).toEqual(['01-06 塾', '01-15 塾(金)', '01-22 塾(金)', '01-29 塾(金)', '12-30 塾'])
    expect(c.remove).toEqual(['前の振替'])
  })

  test('すべてを直す：始まりの日と外した回も同じだけ動く。繰り返しをやめることもできる', () => {
    const base = { ...weekly, exdates: ['2027-01-06'] }
    const all = editEvent(base, '2027-01-13', { ...base, startTime: '18:00', startDate: '2027-01-14', endDate: '2027-01-14' }, 'all', [base], ids(), NOW)
    expect(all.set).toMatchObject([{ id: '塾', startDate: '2026-12-31', startTime: '18:00', exdates: ['2027-01-07'] }])
    expect(days(all.set, W, '2027-01-21')).toEqual(['01-14 塾', '01-21 塾', '12-31 塾'])
    expect(editEvent(base, '2027-01-13', { ...base, repeat: null, startDate: '2027-01-13', endDate: '2027-01-13' }, 'all', [base], ids(), NOW).set).toMatchObject([{ startDate: '2027-01-13', repeat: null, exdates: [] }])
    // 最初の回から「これ以降」は、すべてと同じ
    expect(editEvent(weekly, W, { ...weekly, title: 'x' }, 'following', [weekly], ids(), NOW).set).toHaveLength(1)
    expect(alignToRepeat(event('月曜', { repeat: { ...simpleRepeat('week', W), weekdays: [1] } }))).toMatchObject({ startDate: '2027-01-04', endDate: '2027-01-04' })
  })

  test('消す：この予定だけ・これ以降・すべて。「元に戻す」で元どおり', () => {
    const override = event('振替', { seriesId: '塾', originalDate: '2027-01-20', startDate: '2027-01-21' })
    const list = [weekly, override]
    const left = (scope: 'this' | 'following' | 'all') => days(apply(list, deleteEvent(weekly, '2027-01-13', scope, list, NOW)), W, '2027-01-21')
    expect(left('this')).toEqual(['01-06 塾', '01-20 塾', '01-21 振替', '12-30 塾'])
    expect(left('following')).toEqual(['01-06 塾', '12-30 塾'])
    expect(left('all')).toEqual([])
    for (const scope of ['this', 'following', 'all'] as const) {
      const c = deleteEvent(weekly, '2027-01-13', scope, list, NOW)
      const after = apply(list, c)
      expect(apply(after, invertEventChanges(c, list)).sort((a, b) => a.id.localeCompare(b.id))).toEqual([...list].sort((a, b) => a.id.localeCompare(b.id)))
    }
  })
})

describe('カレンダーに並べる（v0.15）', () => {
  const src = {
    exams: [makeExam({ id: 'e', name: '模試', date: W })],
    events: [event('歯医者', { location: '駅前' }), event('仕事', { calendarId: 'work' }), event('孤児', { calendarId: 'gone' })],
    calendars: visibleCalendars([{ id: 'work', name: '仕事', color: 'basil', order: 1, createdAt: 2 }]),
    google: [{ id: 'g', calendarId: 'me', title: '部活', startDate: W, endDate: W, startTime: '08:00', endTime: '10:00' }],
    todos: [makeTodo({ id: 't', listId: 'default', order: 0, title: '予習', date: W, repeat: simpleRepeat('week', W), repeatStart: W }, 1), makeTodo({ id: 'n', listId: 'default', order: 0 }, 1)],
    tasks: [makeTask({ id: 'a', type: 'assignment', dueDate: W }), makeTask({ id: 'm', type: 'memorize', dueDate: W })],
    taskTitle: (t: { id: string }) => `タスク${t.id}`,
  }

  test('すべての種類を集め、左のメニューで外した種類は出さない。繰り返す ToDo はこれからの回も出す', () => {
    const all = calendarItems(src, W, '2027-01-06')
    expect(itemsOn(all, W).map((i) => i.title)).toEqual(['模試', '予習', 'タスクa', 'タスクm', '部活', '孤児', '仕事', '歯医者'])
    expect(itemsOn(all, '2027-01-06').map((i) => i.title)).toEqual(['予習'])
    expect(all.find((i) => i.title === '仕事')!.color).toBe('basil')
    const some = calendarItems(src, W, W, new Set(['exam', 'todo', 'memorize', 'assignment', 'cal:default']))
    expect(some.map((i) => i.title).sort()).toEqual(['仕事', '部活'].sort())
    expect(searchItems(all, '駅前').map((i) => i.title)).toEqual(['歯医者'])
    expect(searchItems(all, ' ')).toEqual([])
    expect(src.calendars.map((c) => c.name)).toEqual(['マイカレンダー', '仕事', '誕生日'])
  })

  test('帯は、続く予定を先に、空いたいちばん上の段へ詰める', () => {
    const week = ['27', '28', '29', '30', '31'].map((d) => `2026-12-${d}`).concat('2027-01-01', '2027-01-02')
    const bars = layoutBars(
      [
        item('旅行', { startDate: '2026-12-25', endDate: '2026-12-28' }),
        item('合宿', { startDate: '2026-12-28', endDate: '2027-01-05' }),
        item('祝日', { startDate: '2027-01-01', endDate: '2027-01-01' }),
        item('昼', { startDate: '2026-12-29', endDate: '2026-12-29', startTime: '12:00', endTime: '13:00' }),
      ],
      week,
    )
    expect(bars.map((b) => [b.item.key, b.col, b.span, b.lane, b.before, b.after])).toEqual([
      ['旅行', 0, 2, 0, true, false],
      ['合宿', 1, 6, 1, false, true],
      ['祝日', 5, 1, 0, false, false],
      ['昼', 2, 1, 0, false, false],
    ])
  })

  test('時間割：重なる予定は横に分け、日をまたぐ予定は両方の日に出す', () => {
    const at = (key: string, startTime: string, endTime: string | null, o: Partial<CalItem> = {}) => item(key, { startTime, endTime, ...o })
    const boxes = layoutDay([at('a', '09:00', '11:00'), at('b', '10:00', '12:00'), at('c', '11:00', '12:00'), at('d', '13:00', '14:00'), at('todo', '13:50', null), item('終日')], W)
    expect(boxes.map((b) => [b.item.key, b.start, b.end, b.col, b.cols])).toEqual([
      ['a', 540, 660, 0, 2],
      ['b', 600, 720, 1, 2],
      ['c', 660, 720, 0, 2],
      ['d', 780, 840, 0, 2],
      ['todo', 830, 860, 1, 2],
    ])
    const night = at('夜', '22:00', '01:00', { endDate: '2026-12-31' })
    expect(layoutDay([night], W)[0]).toMatchObject({ start: 1320, end: 1440 })
    expect(layoutDay([night], '2026-12-31')[0]).toMatchObject({ start: 0, end: 60 })
    expect([night, at('24h', '09:00', '09:00', { endDate: '2026-12-31' }), at('夜中まで', '22:00', '00:00')].map(isAllDayItem)).toEqual([false, true, false])
    expect(layoutDay([at('夜中まで', '22:00', '00:00')], W)[0].end).toBe(1440)
    expect([itemTimeText(night, W), itemTimeText(night, '2026-12-31'), itemTimeText(at('x', '22:00', '00:00'), W)]).toEqual(['22:00〜', '〜01:00', '22:00〜24:00'])
  })

  test('終わりが次の日の 0:00 なら、その日の 24:00 として保存する', () => {
    expect(endToSaved(W, '2026-12-31', '00:00')).toEqual({ endDate: W, endTime: '00:00' })
    expect(endToForm(W, '00:00')).toEqual({ endDate: '2026-12-31', endTime: '00:00' })
    expect(endToSaved(W, W, '17:00')).toEqual({ endDate: W, endTime: '17:00' })
  })

  test('知らせる時刻：何分前。終日は前の日の夕方や当日の朝。同じ回は1つにまとめる', () => {
    const timed = event('歯医者', { reminders: [10, 60] })
    const allDay = event('遠足', { startDate: '2026-12-31', startTime: null, endTime: null, reminders: [420] })
    const due = (from: string, to: string) => dueEventReminders([timed, allDay], jstMs(W, from), jstMs(W, to), W).map((r) => r.event.title)
    expect(due('14:00', '15:30')).toEqual(['歯医者'])
    expect(due('14:00', '17:30')).toEqual(['歯医者', '遠足'])
    expect(due('16:00', '16:30')).toEqual([])
    expect([reminderLabel(-540, true), reminderLabel(420, true), reminderLabel(9540, true), reminderLabel(0, false), reminderLabel(10, false), reminderLabel(120, false), reminderLabel(1440, false)]).toEqual([
      '当日の 09:00',
      '前日の 17:00',
      '1週間前の 09:00',
      '開始時刻',
      '10分前',
      '2時間前',
      '1日前',
    ])
  })
})
