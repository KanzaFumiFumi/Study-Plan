import { describe, expect, test } from 'vitest'
import { calendarDays, calendarMarks } from './calendar.ts'
import { addDays } from './date.ts'
import {
  fitEvents,
  formatSyncRange,
  formatSyncedAt,
  googleEventTime,
  googleEventsByDate,
  jstDateTime,
  mergeCalendars,
  syncRange,
  toGoogleEvent,
} from './googleCalendar.ts'
import { makeExam, makeTask } from './test-helpers.ts'
import type { GoogleEvent } from './types.ts'

function makeEvent(overrides: Partial<GoogleEvent> = {}): GoogleEvent {
  return {
    id: 'g1',
    calendarId: 'me',
    title: '部活',
    startDate: '2026-12-24',
    endDate: '2026-12-24',
    startTime: '14:00',
    endTime: '16:00',
    ...overrides,
  }
}

describe('Google カレンダーの予定を読む（v0.12）', () => {
  test('時刻は日本時間に直す（ほかのタイムゾーンで書かれていても）', () => {
    expect(jstDateTime('2026-12-20T14:05:00+09:00')).toEqual({ date: '2026-12-20', time: '14:05' })
    expect(jstDateTime('2026-12-20T15:30:00Z')).toEqual({ date: '2026-12-21', time: '00:30' })
    expect(jstDateTime('2026-12-20T10:00:00-08:00')).toEqual({ date: '2026-12-21', time: '03:00' })
    expect(jstDateTime('こわれた値')).toBeNull()
  })

  test('終日の予定：終わりの日（含まない）を1日戻す', () => {
    expect(toGoogleEvent('me', { id: 'a', summary: '終業式', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } })).toEqual(
      makeEvent({ id: 'a', title: '終業式', startTime: null, endTime: null }),
    )
    // 3日間の旅行
    expect(toGoogleEvent('me', { id: 'b', summary: '旅行', start: { date: '2026-12-28' }, end: { date: '2026-12-31' } })).toMatchObject({
      startDate: '2026-12-28',
      endDate: '2026-12-30',
    })
  })

  test('時刻のある予定：日付と時刻。0:00 に終わる予定は前の日まで', () => {
    expect(
      toGoogleEvent('me', { id: 'c', summary: ' 塾 ', start: { dateTime: '2026-12-24T19:00:00+09:00' }, end: { dateTime: '2026-12-24T21:30:00+09:00' } }),
    ).toEqual(makeEvent({ id: 'c', title: '塾', startTime: '19:00', endTime: '21:30' }))
    expect(
      toGoogleEvent('me', { id: 'd', start: { dateTime: '2026-12-24T22:00:00+09:00' }, end: { dateTime: '2026-12-25T00:00:00+09:00' } }),
    ).toMatchObject({ title: '（タイトルなし）', startDate: '2026-12-24', endDate: '2026-12-24', endTime: '00:00' })
    expect(
      toGoogleEvent('me', { id: 'e', start: { dateTime: '2026-12-24T22:00:00+09:00' }, end: { dateTime: '2026-12-25T07:00:00+09:00' } }),
    ).toMatchObject({ startDate: '2026-12-24', endDate: '2026-12-25', startTime: '22:00', endTime: '07:00' })
  })

  test('取り消した予定・勤務場所・自分が「いいえ」と答えた招待・IDや日付のない予定は表示しない', () => {
    const start = { dateTime: '2026-12-24T10:00:00+09:00' }
    expect(toGoogleEvent('me', { id: 'x', status: 'cancelled', start })).toBeNull()
    expect(toGoogleEvent('me', { id: 'x', eventType: 'workingLocation', start: { date: '2026-12-24' } })).toBeNull()
    expect(
      toGoogleEvent('me', { id: 'x', start, attendees: [{ responseStatus: 'accepted' }, { self: true, responseStatus: 'declined' }] }),
    ).toBeNull()
    expect(toGoogleEvent('me', { start })).toBeNull()
    expect(toGoogleEvent('me', { id: 'x' })).toBeNull()
    // 「はい」「未回答」の招待は表示する
    expect(toGoogleEvent('me', { id: 'x', start, attendees: [{ self: true, responseStatus: 'needsAction' }] })).not.toBeNull()
  })

  test('カレンダーの一覧：前に選んだ表示を引き継ぎ、初めてのものは Google で表示しているものだけ。隠したものは入れない', () => {
    const merged = mergeCalendars(
      [
        { id: 'holiday', name: '祝日', primary: false, shown: false },
        { id: 'school', name: '学校', primary: false, shown: true },
      ],
      [
        { id: 'holiday', summary: '日本の祝日', selected: true },
        { id: 'school', summary: '学校', summaryOverride: '学校行事', selected: false },
        { id: 'me@example.com', summary: 'me@example.com', primary: true, selected: true },
        { id: 'birthday', summary: '誕生日', selected: false },
        { id: 'hidden', summary: '隠した', selected: true, hidden: true },
      ],
    )
    expect(merged).toEqual([
      { id: 'me@example.com', name: 'me@example.com', primary: true, shown: true },
      { id: 'holiday', name: '日本の祝日', primary: false, shown: false },
      { id: 'school', name: '学校行事', primary: false, shown: true },
      { id: 'birthday', name: '誕生日', primary: false, shown: false },
    ])
  })

  test('読み込む期間は、先月の1日から12か月先の月の終わりまで', () => {
    expect(syncRange('2026-12-20')).toEqual({ start: '2026-11-01', end: '2027-12-31' })
    expect(syncRange('2027-01-05')).toEqual({ start: '2026-12-01', end: '2028-01-31' })
  })

  test('保存の上限を超えたら、遠い先の予定から省く', () => {
    // 先の日の予定から順に並べておく
    const events = Array.from({ length: 50 }, (_, i) => {
      const date = addDays('2027-01-01', 49 - i)
      return makeEvent({ id: `e${i}`, startDate: date, endDate: date })
    })
    const all = fitEvents(events)
    expect(all.truncated).toBe(false)
    expect(all.events).toHaveLength(50)
    // 始まる日の順に並ぶ
    expect(all.events[0].id).toBe('e49')
    expect(all.events.map((e) => e.startDate)).toEqual([...all.events.map((e) => e.startDate)].sort())

    const one = new TextEncoder().encode(JSON.stringify(all.events[0])).length + 1
    const fitted = fitEvents(events, one * 10)
    expect(fitted.truncated).toBe(true)
    expect(fitted.events).toHaveLength(10)
    expect(fitted.events).toEqual(all.events.slice(0, 10))
  })
})

describe('Google カレンダーの予定をカレンダーに出す（v0.12）', () => {
  const events = [
    makeEvent({ id: 'late', title: '塾', startTime: '19:00', endTime: '21:00' }),
    makeEvent({ id: 'early', title: '部活', startTime: '08:00', endTime: '10:00' }),
    makeEvent({ id: 'allday', title: '終業式', startTime: null, endTime: null }),
    makeEvent({ id: 'trip', title: '旅行', startDate: '2026-12-23', endDate: '2026-12-25', startTime: '21:00', endTime: '09:00' }),
    makeEvent({ id: 'other', calendarId: 'holiday', title: 'クリスマス', startTime: null, endTime: null }),
  ]

  test('表示するカレンダーの予定だけを、続く日すべてに入れる。前の日から続く予定と終日が先、ほかは時刻の順', () => {
    const days = googleEventsByDate(events, new Set(['me']))
    expect(days.get('2026-12-24')!.map((e) => e.id)).toEqual(['trip', 'allday', 'early', 'late'])
    expect(days.get('2026-12-23')!.map((e) => e.id)).toEqual(['trip'])
    expect(days.get('2026-12-25')!.map((e) => e.id)).toEqual(['trip'])
    expect(days.get('2026-12-26')).toBeUndefined()
    expect(googleEventsByDate(events, new Set(['me', 'holiday'])).get('2026-12-24')).toHaveLength(5)
    expect(googleEventsByDate(events, new Set()).size).toBe(0)
  })

  test('その日に見せる時刻', () => {
    const trip = events[3]
    expect(googleEventTime(events[0], '2026-12-24')).toBe('19:00〜21:00')
    expect(googleEventTime(events[2], '2026-12-24')).toBe('終日')
    expect(googleEventTime(trip, '2026-12-23')).toBe('21:00〜')
    expect(googleEventTime(trip, '2026-12-24')).toBe('終日')
    expect(googleEventTime(trip, '2026-12-25')).toBe('〜09:00')
    expect(googleEventTime(makeEvent({ startTime: '22:00', endTime: '00:00' }), '2026-12-24')).toBe('22:00〜24:00')
    expect(googleEventTime(makeEvent({ startTime: '09:00', endTime: null }), '2026-12-24')).toBe('09:00')
    expect(googleEventTime(makeEvent({ startTime: '09:00', endTime: '09:00' }), '2026-12-24')).toBe('09:00')
  })

  test('カレンダーのマスと目印に、Google の予定も入る（予定・タスクとは別に数える）', () => {
    const google = googleEventsByDate(events, new Set(['me']))
    const tasks = [makeTask({ id: 't', dueDate: '2026-12-24' })]
    const exams = [makeExam({ id: 'e', date: '2026-12-24' })]
    const marks = calendarMarks(tasks, exams, new Set(), google)
    expect(marks.get('2026-12-24')).toEqual({ events: 1, memorize: 0, tasks: 1, google: 4 })
    expect(marks.get('2026-12-23')).toEqual({ events: 0, memorize: 0, tasks: 0, google: 1 })
    const days = calendarDays(tasks, exams, new Set(), google)
    expect(days.get('2026-12-24')!.google.map((e) => e.id)).toEqual(['trip', 'allday', 'early', 'late'])
    expect(days.get('2026-12-23')!.exams).toEqual([])
  })

  test('同期した時刻は日本時間で、読み込んだ期間は年つきで表示する', () => {
    expect(formatSyncedAt(Date.parse('2026-12-20T05:03:00Z'))).toBe('12月20日 14:03')
    expect(formatSyncRange('2026-11-01', '2027-12-31')).toBe('2026年11月1日〜2027年12月31日')
  })
})
