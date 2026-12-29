import { useEffect, useRef, useState } from 'react'
import { addDays, calendarWeeks, daysBetween, formatMonthDay, weekdayOf } from '../../domain/date.ts'
import { itemTimeText, itemsOn, searchItems, type CalItem } from '../../domain/events.ts'
import { WEEKDAY_NAMES } from '../../domain/repeat.ts'
import type { ISODate } from '../../domain/types.ts'
import { Sheet } from '../../components/Sheet.tsx'
import { NoteIcon } from '../notes/icons.tsx'
import { ItemRow, Mark, barStyle } from './ItemBar.tsx'

/** スケジュール表示：予定のある日だけを上から並べる（今日は予定がなくても出す） */
export function ScheduleView({ from, to, items, today, onOpen, onCheck, onDay, onMore }: { from: ISODate; to: ISODate; items: CalItem[]; today: ISODate; onOpen: (item: CalItem) => void; onCheck: (item: CalItem) => void; onDay: (date: ISODate) => void; onMore: (direction: 'before' | 'after') => void }) {
  const days: { date: ISODate; list: CalItem[] }[] = []
  for (let i = 0; i <= daysBetween(from, to); i += 1) {
    const date = addDays(from, i)
    const list = itemsOn(items, date)
    if (list.length || date === today) days.push({ date, list })
  }
  const more = 'w-full py-3 text-center text-sm font-semibold text-navy-700 active:bg-stone-100 pc:hover:bg-stone-100'
  return (
    <section aria-label="スケジュール" className="thin-scroll h-full overflow-y-auto bg-surface ring-1 ring-stone-200">
      <button type="button" onClick={() => onMore('before')} className={more}>
        前の予定を見る
      </button>
      {days.map(({ date, list }, i) => {
        const newMonth = i === 0 || days[i - 1].date.slice(0, 7) !== date.slice(0, 7)
        return (
          <div key={date}>
            {newMonth && (
              <h3 className="num border-b-[3px] border-double border-stone-200 px-4 pt-6 pb-2 text-xl tracking-wide">
                {Number(date.slice(0, 4))}年{Number(date.slice(5, 7))}月
              </h3>
            )}
            <div className="flex border-b border-stone-200/60 py-2 pr-2">
              <button type="button" onClick={() => onDay(date)} aria-label={`${formatMonthDay(date)}の時間割`} className="flex w-14 shrink-0 flex-col items-center self-start">
                <span className={`text-[11px] ${date === today ? 'text-shu' : 'text-stone-500'}`}>{weekdayOf(date)}</span>
                <span className={`num flex h-8 w-8 items-center justify-center rounded-full is-circle text-lg ${date === today ? 'bg-shu text-ink' : 'text-stone-800'}`}>{Number(date.slice(8))}</span>
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                {list.length === 0 && <p className="py-2 text-sm text-stone-500">今日の予定はありません</p>}
                {list.map((item) => (
                  <ItemRow key={item.key} item={item} time={item.startTime ? itemTimeText(item, date) : undefined} onOpen={() => onOpen(item)} onCheck={() => onCheck(item)} />
                ))}
              </div>
            </div>
          </div>
        )
      })}
      <button type="button" onClick={() => onMore('after')} className={more}>
        先の予定を見る
      </button>
      <div className="h-20 pc:h-0" />
    </section>
  )
}

/** 年表示：12か月の小さなカレンダー。何かある日は下に点、試験・目標の日は金の枠 */
export function YearView({ year, items, today, onDay, onMonth }: { year: number; items: CalItem[]; today: ISODate; onDay: (date: ISODate) => void; onMonth: (month: number) => void }) {
  const marked = new Map<ISODate, 'exam' | 'other'>()
  for (const i of items) {
    for (let d = i.startDate < `${year}-01-01` ? `${year}-01-01` : i.startDate; d <= i.endDate && d <= `${year}-12-31`; d = addDays(d, 1)) {
      if (i.kind === 'exam' || !marked.has(d)) marked.set(d, i.kind === 'exam' ? 'exam' : 'other')
    }
  }
  return (
    <section aria-label={`${year}年`} className="thin-scroll h-full overflow-y-auto">
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 px-3 pb-24 pc:grid-cols-4 pc:gap-x-6 pc:px-1 pc:pb-2">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
          <div key={month}>
            <button type="button" onClick={() => onMonth(month)} className="num mb-1 px-1 text-sm font-semibold text-stone-800 active:text-navy-700 pc:hover:text-navy-700">
              {month}月
            </button>
            <div className="grid grid-cols-7 text-center text-[9px] text-stone-500" aria-hidden>
              {WEEKDAY_NAMES.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {calendarWeeks(year, month)
                .flat()
                .map((date, i) =>
                  date ? (
                    <button key={date} type="button" onClick={() => onDay(date)} aria-label={formatMonthDay(date)} className="relative flex justify-center py-px">
                      <span
                        className={`num flex h-[22px] w-[22px] items-center justify-center rounded-full is-circle text-[10.5px] ${
                          date === today ? 'bg-shu font-semibold text-ink' : marked.get(date) === 'exam' ? 'text-navy-700 ring-1 ring-navy-600' : date < today ? 'text-stone-500' : 'text-stone-700'
                        }`}
                      >
                        {Number(date.slice(8))}
                      </span>
                      {marked.get(date) === 'other' && <span className="absolute bottom-0 h-[3px] w-[3px] rounded-full is-circle bg-navy-600" aria-hidden />}
                    </button>
                  ) : (
                    <span key={`empty-${i}`} />
                  ),
                )}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/** 検索：題名・場所・説明・ToDo の詳細から探す（前後1年） */
export function SearchSheet({ items, today, onOpen, onClose }: { items: CalItem[]; today: ISODate; onOpen: (item: CalItem) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const found = searchItems(items, query).slice(0, 200)
  const nextRef = useRef<HTMLLIElement>(null)
  const nextIndex = found.findIndex((i) => i.endDate >= today)
  // 今日より先のいちばん近いものが見えるところまで送る
  useEffect(() => {
    nextRef.current?.scrollIntoView({ block: 'start' })
  }, [query])
  return (
    <Sheet title="予定を検索" onClose={onClose}>
      <label className="sticky -top-1 z-10 mb-3 flex items-center gap-2 bg-stone-100 px-4 ring-1 ring-stone-200 focus-within:ring-navy-600">
        <NoteIcon name="search" className="h-[18px] w-[18px] shrink-0 text-stone-500" />
        <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="題名・場所・説明" aria-label="予定を検索" className="min-w-0 flex-1 bg-transparent py-2.5 text-ink outline-none placeholder:text-stone-500" />
      </label>
      {query.trim() && found.length === 0 && <p className="py-8 text-center text-sm text-stone-500">「{query.trim()}」に一致するものはありません</p>}
      <ul className="space-y-1">
        {found.map((item, i) => {
          const { className, style } = barStyle(item)
          return (
            <li key={item.key} ref={i === nextIndex ? nextRef : undefined} className="scroll-mt-14">
              <button type="button" onClick={() => onOpen(item)} className={`w-full px-3 py-2 text-left ${className}`} style={style}>
                <span className="block truncate text-sm">
                  <Mark item={item} />
                  {item.title}
                </span>
                <span className="num block text-xs opacity-75">
                  {Number(item.startDate.slice(0, 4))}年{formatMonthDay(item.startDate)}({weekdayOf(item.startDate)}){item.startTime && ` ${itemTimeText(item, item.startDate)}`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
