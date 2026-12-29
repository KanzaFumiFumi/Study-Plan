import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, calendarWeeks, formatMonthDay, weekdayIndex, weekdayOf } from '../../domain/date.ts'
import { itemsOn, layoutBars, type CalItem } from '../../domain/events.ts'
import { WEEKDAY_NAMES } from '../../domain/repeat.ts'
import type { ISODate } from '../../domain/types.ts'
import { ItemBar } from './ItemBar.tsx'

/** 月表示に並ぶ日（前後の月の日も含む、日曜はじまり） */
export function monthDates(year: number, month: number): ISODate[] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const start = addDays(first, -weekdayIndex(first))
  return Array.from({ length: calendarWeeks(year, month).length * 7 }, (_, i) => addDays(start, i))
}

/** 同じ日の暗記が2つ以上あれば「暗記 N」の1つにまとめる */
export function foldMemorize(items: CalItem[]): CalItem[] {
  const byDate = new Map<ISODate, CalItem[]>()
  const rest: CalItem[] = []
  for (const i of items) {
    if (i.kind !== 'memorize') rest.push(i)
    else byDate.set(i.startDate, [...(byDate.get(i.startDate) ?? []), i])
  }
  for (const [date, list] of byDate) rest.push(list.length === 1 ? list[0] : { ...list[0], key: `memorize-${date}`, title: `暗記 ${list.length}`, refId: '' })
  return rest
}

/**
 * 月表示（v0.15〜）。帯は続く予定を1本でつなぎ、入りきらない分は「+N」。
 * スマホ版はマスのどこを押してもその日の時間割へ。PC版は日付の数字で時間割へ、帯で詳細、空いたところで新しい予定（Google の Web 版と同じ）。
 */
export function MonthView({
  year,
  month,
  items,
  today,
  pc,
  onDay,
  onOpen,
  onCreate,
}: {
  year: number
  month: number
  items: CalItem[]
  today: ISODate
  pc: boolean
  onDay: (date: ISODate) => void
  onOpen: (item: CalItem) => void
  onCreate: (date: ISODate) => void
}) {
  const dates = useMemo(() => monthDates(year, month), [year, month])
  const folded = useMemo(() => foldMemorize(items), [items])
  const weeks = Array.from({ length: dates.length / 7 }, (_, i) => dates.slice(i * 7, i * 7 + 7))
  const inMonth = (d: ISODate) => Number(d.slice(5, 7)) === month
  const laneH = pc ? 20 : 17
  const headH = pc ? 30 : 27

  // マスの高さから、出せる段の数を決める
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(560)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(el.clientHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const lanes = Math.max(1, Math.floor((height / weeks.length - headH - 3) / laneH))

  return (
    <section aria-label={`${year}年${month}月のカレンダー`} className="flex h-full flex-col bg-surface ring-1 ring-stone-200">
      <div className="grid grid-cols-7 border-b border-stone-200 py-1 text-center text-[11px] text-stone-500" aria-hidden>
        {WEEKDAY_NAMES.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div ref={ref} className="flex min-h-0 flex-1 flex-col">
        {weeks.map((week) => {
          const bars = layoutBars(folded, week)
          const count = week.map((d) => bars.filter((b) => week.indexOf(d) >= b.col && week.indexOf(d) < b.col + b.span))
          // いちばん下の段は、入りきらない日の「+N」に使う
          const over = count.map((list) => list.some((b) => b.lane >= lanes))
          const hiddenAt = (col: number, lane: number) => lane >= lanes || (lane === lanes - 1 && over[col])
          return (
            <div key={week[0]} className="relative grid min-h-0 flex-1 grid-cols-7 border-b border-stone-200 last:border-b-0">
              {week.map((date, col) => {
                const isToday = date === today
                const label = [`${formatMonthDay(date)}(${weekdayOf(date)})`, ...itemsOn(folded, date).map((i) => i.title)].join('・')
                const number = (
                  <span
                    className={`num flex h-6 w-6 items-center justify-center rounded-full is-circle text-[12px] pc:h-7 pc:w-7 pc:text-[13px] ${
                      isToday ? 'bg-shu font-semibold text-ink' : !inMonth(date) ? 'text-stone-300' : date < today ? 'text-stone-500' : 'text-stone-800'
                    }`}
                  >
                    {date.endsWith('-01') && pc ? <span className="whitespace-nowrap">{Number(date.slice(5, 7))}/1</span> : Number(date.slice(8))}
                  </span>
                )
                const hiddenCount = count[col].filter((b) => hiddenAt(col, b.lane)).length
                return (
                  <div key={date} data-date={date} className="relative min-w-0 border-r border-stone-200 last:border-r-0">
                    <button
                      type="button"
                      aria-label={pc ? `${formatMonthDay(date)}に予定を追加` : label}
                      onClick={() => (pc ? onCreate(date) : onDay(date))}
                      className="absolute inset-0 transition active:bg-stone-100 pc:hover:bg-stone-100/50"
                    />
                    <div className="pointer-events-none relative flex justify-center pt-0.5">
                      {pc ? (
                        <button type="button" aria-label={label} onClick={() => onDay(date)} className="pointer-events-auto rounded-full is-circle hover:ring-1 hover:ring-stone-300">
                          {number}
                        </button>
                      ) : (
                        number
                      )}
                    </div>
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        tabIndex={pc ? 0 : -1}
                        aria-hidden={!pc}
                        aria-label={`ほか${hiddenCount}件を見る`}
                        onClick={() => onDay(date)}
                        style={{ top: headH + (lanes - 1) * laneH, height: laneH }}
                        className="num absolute inset-x-0 truncate px-1 text-left text-[10px] leading-none text-stone-500 pc:text-[11.5px] pc:hover:text-ink"
                      >
                        +{hiddenCount}
                      </button>
                    )}
                  </div>
                )
              })}
              {bars.flatMap((b) => {
                // 「+N」にする日のところで帯を切る
                const cols = Array.from({ length: b.span }, (_, i) => b.col + i).filter((c) => !hiddenAt(c, b.lane))
                if (cols.length === 0) return []
                const from = cols[0]
                const to = cols[cols.length - 1]
                return (
                  <button
                    key={b.item.key}
                    type="button"
                    tabIndex={pc ? 0 : -1}
                    aria-hidden={!pc}
                    onClick={() => (b.item.refId ? onOpen(b.item) : onDay(week[from]))}
                    style={{ left: `calc(${(from / 7) * 100}% + 1px)`, width: `calc(${((to - from + 1) / 7) * 100}% - 3px)`, top: headH + b.lane * laneH, height: laneH - 2 }}
                    className={`absolute text-left ${pc ? 'hover:brightness-125' : 'pointer-events-none'}`}
                  >
                    <ItemBar item={b.item} dotted={pc} before={b.before} after={b.after} past={week[to] < today && b.item.endDate < today} />
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
