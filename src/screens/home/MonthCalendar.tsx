import type { DayMark } from '../../domain/calendar.ts'
import { calendarWeeks, formatMonthDay, weekdayOf } from '../../domain/date.ts'
import type { ISODate } from '../../domain/types.ts'

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

/**
 * カレンダーの1日（v0.4〜、v0.6 でホームに移した）。
 * 目印：◆ 試験・目標／● カレンダーの予定（v0.15〜）／◇ Google カレンダーの予定（v0.12〜）／暗N 暗記の数／・ そのほかのタスク。今日は朱の丸。
 */
export function DayCell({
  date,
  today,
  mark,
  onSelect,
  tall = false,
}: {
  date: ISODate
  today: ISODate
  mark: DayMark | undefined
  onSelect: (date: ISODate) => void
  /** PC版の月表示など、背の高いマス */
  tall?: boolean
}) {
  const isToday = date === today
  const isPast = date < today
  const label = [
    `${formatMonthDay(date)}(${weekdayOf(date)})`,
    mark?.events ? `試験・目標${mark.events}件` : '',
    mark?.own ? `予定${mark.own}件` : '',
    mark?.google ? `Google の予定${mark.google}件` : '',
    mark?.memorize ? `暗記${mark.memorize}件` : '',
    mark?.tasks ? `タスク${mark.tasks}件` : '',
  ]
    .filter(Boolean)
    .join('・')

  return (
    <button
      type="button"
      onClick={() => onSelect(date)}
      data-date={date}
      aria-label={label}
      className={`group flex flex-col items-center gap-1 rounded-xl pt-1 pb-1.5 transition active:scale-95 active:bg-stone-200/70 pc:hover:bg-stone-100 ${
        tall ? 'pc:h-20 pc:pt-2' : ''
      }`}
    >
      <span
        className={`num flex h-8 w-8 items-center justify-center rounded-full is-circle text-[15px] transition ${
          isToday ? 'bg-shu font-semibold text-ink' : isPast ? 'text-stone-400' : 'text-stone-800'
        }`}
      >
        {Number(date.slice(8))}
      </span>
      <span className="flex h-3 items-center gap-1" aria-hidden>
        {mark?.events ? <span className="h-1.5 w-1.5 rotate-45 bg-navy-600" /> : null}
        {mark?.own ? <span className="h-1.5 w-1.5 rounded-full is-circle bg-navy-600" /> : null}
        {mark?.google ? <span className="h-1.5 w-1.5 rotate-45 border border-stone-500" /> : null}
        {mark?.memorize ? <span className="num text-[9px] leading-none font-semibold text-stone-600">暗{mark.memorize}</span> : null}
        {mark?.tasks ? <span className="h-1 w-1 rounded-full bg-stone-400" /> : null}
      </span>
    </button>
  )
}

/** 曜日の見出し */
export function WeekdayRow() {
  return (
    <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-medium text-stone-400" aria-hidden>
      {WEEKDAYS.map((w) => (
        <span key={w}>{w}</span>
      ))}
    </div>
  )
}

/** 月のカレンダー（日曜はじまり） */
export function MonthGrid({
  year,
  month,
  today,
  marks,
  onSelect,
}: {
  year: number
  month: number
  today: ISODate
  marks: Map<ISODate, DayMark>
  onSelect: (date: ISODate) => void
}) {
  return (
    <div className="grid grid-cols-7 gap-y-0.5">
      {calendarWeeks(year, month)
        .flat()
        .map((date, i) =>
          date ? (
            <DayCell key={date} date={date} today={today} mark={marks.get(date)} onSelect={onSelect} tall />
          ) : (
            <span key={`empty-${i}`} />
          ),
        )}
    </div>
  )
}

/** 目印の説明。google は Google カレンダーとつないでいるとき（v0.12〜） */
export function CalendarLegend({ google = false }: { google?: boolean }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-stone-500">
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rotate-45 bg-navy-600" />
        試験・目標
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full is-circle bg-navy-600" />
        予定
      </span>
      {google && (
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rotate-45 border border-stone-500" />
          Google
        </span>
      )}
      <span>暗＝暗記</span>
      <span className="flex items-center gap-1.5">
        <span className="h-1 w-1 rounded-full bg-stone-400" />
        タスク
      </span>
      <span className="ml-auto">日付をタップして、その日の内容・暗記の割り当て</span>
    </p>
  )
}
