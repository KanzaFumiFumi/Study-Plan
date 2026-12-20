import { describe, expect, test } from 'vitest'
import { calendarDays, calendarMarks } from './calendar.ts'
import { makeExam, makeTask } from './test-helpers.ts'

describe('カレンダーの画面（v0.11）', () => {
  const tasks = [
    makeTask({ id: 'cy', type: 'cycle', dueDate: '2026-12-24', createdAt: 1 }),
    makeTask({ id: 'as', type: 'assignment', dueDate: '2026-12-24', createdAt: 2 }),
    makeTask({ id: 'm2', type: 'memorize', dueDate: '2026-12-24', createdAt: 5 }),
    makeTask({ id: 'm1', type: 'memorize', dueDate: '2026-12-24', createdAt: 3 }),
    makeTask({ id: 'done', dueDate: '2026-12-24', status: 'done' }),
    makeTask({ id: 'hid', dueDate: '2026-12-24', materialId: 'hidden' }),
    makeTask({ id: 'next', type: 'first', dueDate: '2026-12-25' }),
  ]
  const exams = [makeExam({ id: 'e2', name: '模試', date: '2026-12-24' }), makeExam({ id: 'e1', name: '期末考査', date: '2026-12-24' })]

  test('日付ごとに予定・タスク・暗記を分け、今日の一覧と同じ順に並べる。完了済みとアーカイブした教材は入れない', () => {
    const days = calendarDays(tasks, exams, new Set(['hidden']))
    const day = days.get('2026-12-24')!
    expect(day.exams.map((e) => e.id)).toEqual(['e1', 'e2'])
    expect(day.tasks.map((t) => t.id)).toEqual(['as', 'cy'])
    expect(day.memorize.map((t) => t.id)).toEqual(['m1', 'm2'])
    expect(days.get('2026-12-25')!.tasks.map((t) => t.id)).toEqual(['next'])
    expect(days.get('2026-12-26')).toBeUndefined()
  })

  test('件数はホームのカレンダーの目印と同じ', () => {
    const hidden = new Set(['hidden'])
    const days = calendarDays(tasks, exams, hidden)
    for (const [date, mark] of calendarMarks(tasks, exams, hidden)) {
      const day = days.get(date)!
      expect({ events: day.exams.length, memorize: day.memorize.length, tasks: day.tasks.length, google: day.google.length }).toEqual(mark)
    }
  })
})
