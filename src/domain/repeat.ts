import { addDays, daysInMonth, formatMonthDay, makeDate, shiftMonth, weekdayIndex } from './date.ts'
import type { ISODate, RepeatRule } from './types.ts'

// 繰り返し（v0.14〜）：始まりの日とルールから、くり返す日付を計算する。
// 31日や2月29日のように、その月にない日は飛ばす（Google カレンダーと同じ）。

export const WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土']

/** よく使う繰り返しの元（終わりなし） */
export function simpleRepeat(freq: RepeatRule['freq'], start: ISODate): RepeatRule {
  return { freq, interval: 1, weekdays: freq === 'week' ? [weekdayIndex(start)] : [], monthly: 'day', end: { type: 'never' } }
}

/** 平日（月〜金）の繰り返し */
export const WEEKDAYS_REPEAT: RepeatRule = { freq: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5], monthly: 'day', end: { type: 'never' } }

/** その日が、その月の第何週目の曜日か（1〜5） */
export function nthOfMonth(date: ISODate): number {
  return Math.ceil(Number(date.slice(8)) / 7)
}

/** その日が、その月で最後のその曜日か */
export function isLastWeekdayOfMonth(date: ISODate): boolean {
  return addDays(date, 7).slice(0, 7) !== date.slice(0, 7)
}

function monthlyDate(year: number, month: number, start: ISODate, monthly: RepeatRule['monthly']): ISODate | null {
  if (monthly === 'day') return makeDate(year, month, Number(start.slice(8)))
  const weekday = weekdayIndex(start)
  if (monthly === 'last') {
    const last = makeDate(year, month, daysInMonth(year, month))!
    return addDays(last, -((weekdayIndex(last) - weekday + 7) % 7))
  }
  const first = makeDate(year, month, 1)!
  return makeDate(year, month, 1 + ((weekday - weekdayIndex(first) + 7) % 7) + (nthOfMonth(start) - 1) * 7)
}

/** くり返す日付を古い順に（始まりの日も含む。終わりの条件つき）。数え続けないよう、日付は to まで */
function* occurrences(start: ISODate, rule: RepeatRule, to: ISODate): Generator<ISODate> {
  const interval = Math.max(1, Math.floor(rule.interval))
  const limit = rule.end.type === 'until' && rule.end.date < to ? rule.end.date : to
  let left = rule.end.type === 'count' ? rule.end.count : Infinity

  if (rule.freq === 'day') {
    for (let d = start; d <= limit && left > 0; d = addDays(d, interval)) {
      yield d
      left -= 1
    }
    return
  }
  if (rule.freq === 'week') {
    const days = [...new Set(rule.weekdays.length ? rule.weekdays : [weekdayIndex(start)])].sort((a, b) => a - b)
    for (let week = addDays(start, -weekdayIndex(start)); week <= limit; week = addDays(week, interval * 7)) {
      for (const w of days) {
        const d = addDays(week, w)
        if (d < start) continue
        if (d > limit || left <= 0) return
        yield d
        left -= 1
      }
    }
    return
  }
  const step = rule.freq === 'year' ? interval * 12 : interval
  let ym = { year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) }
  while (makeDate(ym.year, ym.month, 1)! <= limit && left > 0) {
    const d = monthlyDate(ym.year, ym.month, start, rule.freq === 'year' ? 'day' : rule.monthly)
    if (d && d >= start && d <= limit) {
      yield d
      left -= 1
    }
    ym = shiftMonth(ym, step)
  }
}

/** from〜to（両端を含む）にある、くり返す日付 */
export function occurrencesBetween(start: ISODate, rule: RepeatRule, from: ISODate, to: ISODate): ISODate[] {
  const list: ISODate[] = []
  for (const d of occurrences(start, rule, to)) if (d >= from) list.push(d)
  return list
}

/** after より後で、notBefore 以降の最初の回。もうなければ null */
export function nextOccurrence(start: ISODate, rule: RepeatRule, after: ISODate, notBefore: ISODate = after): ISODate | null {
  // 4年に1度（2月29日）や「何年ごと」でも見つかる広さまで探す
  const span = rule.freq === 'year' ? 366 * 8 * Math.max(1, rule.interval) : 31 * 14 * Math.max(1, rule.interval)
  const base = after > notBefore ? after : notBefore
  for (const d of occurrences(start, rule, addDays(base, span))) if (d > after && d >= notBefore) return d
  return null
}

/** 表示用：`毎日`・`毎週 月・水`・`2か月ごと 第3水曜日`・`毎年 12月30日、10回` など */
export function describeRepeat(rule: RepeatRule, start: ISODate): string {
  const n = rule.interval
  const every = { day: n === 1 ? '毎日' : `${n}日ごと`, week: n === 1 ? '毎週' : `${n}週間ごと`, month: n === 1 ? '毎月' : `${n}か月ごと`, year: n === 1 ? '毎年' : `${n}年ごと` }[rule.freq]
  let text = every
  if (rule.freq === 'week') {
    const days = [...(rule.weekdays.length ? rule.weekdays : [weekdayIndex(start)])].sort((a, b) => a - b)
    if (days.length === 7) text = n === 1 ? '毎日' : `${every} すべての曜日`
    else if (days.join() === '1,2,3,4,5') text = n === 1 ? '毎週 平日（月〜金）' : `${every} 平日（月〜金）`
    else text = `${every} ${days.map((d) => WEEKDAY_NAMES[d]).join('・')}曜日`
  } else if (rule.freq === 'month') text = `${every} ${describeMonthly(rule.monthly, start)}`
  else if (rule.freq === 'year') text = `${every} ${formatMonthDay(start)}`
  if (rule.end.type === 'until') return `${text}、${Number(rule.end.date.slice(0, 4))}年${formatMonthDay(rule.end.date)}まで`
  if (rule.end.type === 'count') return `${text}、${rule.end.count}回`
  return text
}

/** 月ごとの決め方の名前：`30日`・`第3水曜日`・`最終水曜日` */
export function describeMonthly(monthly: RepeatRule['monthly'], start: ISODate): string {
  const weekday = `${WEEKDAY_NAMES[weekdayIndex(start)]}曜日`
  if (monthly === 'nth') return `第${nthOfMonth(start)}${weekday}`
  if (monthly === 'last') return `最終${weekday}`
  return `${Number(start.slice(8))}日`
}

export function sameRepeat(a: RepeatRule | null, b: RepeatRule | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
