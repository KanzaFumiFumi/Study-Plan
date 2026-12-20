import { useState } from 'react'
import { useData } from '../data/store.tsx'
import { viewTask } from '../data/taskView.ts'
import { calendarDays, type CalendarDay } from '../domain/calendar.ts'
import { calendarWeeks, formatMonthDay, shiftMonth, weekdayOf } from '../domain/date.ts'
import { formatSyncedAt } from '../domain/googleCalendar.ts'
import type { Exam, ISODate, Task } from '../domain/types.ts'
import { useGoogleCalendarSync, useGoogleEventsByDate } from '../hooks/useGoogleCalendar.ts'
import { useIsPc } from '../hooks/useLayout.ts'
import { useToday } from '../hooks/useToday.ts'
import { Chevron, IconButton, ScreenTitle } from '../components/ui.tsx'
import { ExamFormSheet } from './exams/ExamFormSheet.tsx'
import { DayPanel } from './home/DaySheet.tsx'
import { WEEKDAYS } from './home/MonthCalendar.tsx'
import { CompleteSheet } from './today/CompleteSheet.tsx'

type YearMonth = { year: number; month: number }

const ymOf = (date: ISODate): YearMonth => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) })
const firstOf = ({ year, month }: YearMonth): ISODate => `${year}-${String(month).padStart(2, '0')}-01`

/** マスに出す1行（予定・Google カレンダーの予定・タスク・暗記） */
interface Line {
  key: string
  text: string
  tone: 'event' | 'google' | 'task' | 'memorize'
}

function linesOf(day: CalendarDay | undefined, heading: (task: Task) => string): Line[] {
  if (!day) return []
  return [
    ...day.exams.map((exam) => ({ key: `e-${exam.id}`, text: exam.name, tone: 'event' as const })),
    ...day.google.map((event) => ({ key: `g-${event.calendarId}-${event.id}`, text: event.title, tone: 'google' as const })),
    ...day.tasks.map((task) => ({ key: `t-${task.id}`, text: heading(task), tone: 'task' as const })),
    ...(day.memorize.length ? [{ key: 'memorize', text: `暗記 ${day.memorize.length}`, tone: 'memorize' as const }] : []),
  ]
}

const LINE_CLASS: Record<Line['tone'], string> = {
  event: 'text-navy-600 font-semibold',
  google: 'text-stone-500',
  task: 'text-stone-700',
  memorize: 'num text-stone-500',
}

/** 月のマス目の1日。名前を上から max 行まで出し、入りきらない分は「+N」 */
function DayBox({
  date,
  today,
  lines,
  max,
  selected,
  onSelect,
}: {
  date: ISODate
  today: ISODate
  lines: Line[]
  max: number
  selected: boolean
  onSelect: (date: ISODate) => void
}) {
  const isToday = date === today
  const isPast = date < today
  // 入りきらないときは、最後の1行を「+N」にする
  const shown = lines.length > max ? lines.slice(0, max - 1) : lines
  const rest = lines.length - shown.length
  const label = [`${formatMonthDay(date)}(${weekdayOf(date)})`, ...lines.map((l) => l.text)].join('・')

  return (
    <button
      type="button"
      onClick={() => onSelect(date)}
      data-date={date}
      aria-label={label}
      aria-pressed={selected}
      className={`flex min-h-[4.75rem] min-w-0 flex-col items-stretch gap-0.5 px-0.5 pt-1 pb-1.5 text-left transition active:bg-stone-200/70 pc:min-h-[7.5rem] pc:px-1.5 pc:pt-1.5 ${
        selected ? 'bg-navy-50 ring-1 ring-navy-600 ring-inset' : 'pc:hover:bg-stone-100'
      }`}
    >
      <span
        className={`num mx-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full is-circle text-[13px] pc:mx-0 pc:h-7 pc:w-7 pc:text-sm ${
          isToday ? 'bg-shu font-semibold text-ink' : isPast ? 'text-stone-400' : 'text-stone-800'
        }`}
      >
        {Number(date.slice(8))}
      </span>
      {shown.map((line) => (
        <span
          key={line.key}
          className={`block truncate text-[9.5px] leading-[1.35] pc:text-xs pc:leading-snug ${LINE_CLASS[line.tone]} ${isPast ? 'opacity-60' : ''}`}
        >
          {line.tone === 'event' && <span aria-hidden>◆</span>}
          {line.tone === 'google' && <span aria-hidden>◇</span>}
          {line.text}
        </span>
      ))}
      {rest > 0 && <span className="num block text-[9.5px] leading-[1.35] text-stone-500 pc:text-xs">+{rest}</span>}
    </button>
  )
}

/** Google カレンダーとつないでいるとき、マス目の下に最後に同期した日時と「同期」（v0.12〜） */
function GoogleSyncBar() {
  const { cache, syncing, sync } = useGoogleCalendarSync()
  if (!cache) return null
  return (
    <div className="flex items-center gap-2.5 border-t border-stone-200 px-4 py-2.5 text-xs text-stone-500">
      <span className="h-1.5 w-1.5 shrink-0 rotate-45 border border-stone-500" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        Google カレンダー・<span className="num">{formatSyncedAt(cache.syncedAt)}</span> に同期
      </span>
      <button
        type="button"
        onClick={() => void sync()}
        disabled={syncing}
        className="shrink-0 rounded-full px-3 py-1 font-semibold text-stone-600 ring-1 ring-stone-300 transition active:scale-95 disabled:opacity-50 pc:hover:bg-stone-50"
      >
        {syncing ? '同期中…' : '同期'}
      </button>
    </div>
  )
}

/**
 * カレンダー（v0.11〜、タブ）。ホームのカレンダー（週の帯・月）はそのまま残し、こちらは月全体を大きく見る画面。
 * マスに予定・タスクの名前を出し、日付を選ぶと下（PC版は右）にその日の内容（ホームのシートと同じ中身）を出す。
 */
export function CalendarScreen() {
  const data = useData()
  const { openTasks, exams, materials } = data
  const today = useToday()
  const pc = useIsPc()
  const [ym, setYm] = useState<YearMonth>(() => ymOf(today))
  const [selected, setSelected] = useState<ISODate>(today)
  const [completing, setCompleting] = useState<Task | null>(null)
  // 予定の編集：既存の予定、新規（日付の初期値つき）
  const [editingExam, setEditingExam] = useState<{ exam?: Exam; date?: ISODate } | null>(null)

  const hidden = new Set(materials.filter((m) => m.archived).map((m) => m.id))
  const google = useGoogleEventsByDate()
  const days = calendarDays(openTasks, exams, hidden, google)
  const heading = (task: Task) => viewTask(task, data).heading
  const isCurrent = ym.year === Number(today.slice(0, 4)) && ym.month === Number(today.slice(5, 7))

  // 月を送ったら、今日のある月なら今日、ほかの月は1日を選ぶ
  function show(next: YearMonth) {
    setYm(next)
    const current = next.year === Number(today.slice(0, 4)) && next.month === Number(today.slice(5, 7))
    setSelected(current ? today : firstOf(next))
  }

  const controls = (
    <>
      {!isCurrent && (
        <button
          type="button"
          onClick={() => show(ymOf(today))}
          className="rounded-full px-3 py-1.5 text-xs font-semibold text-stone-600 ring-1 ring-stone-300 transition active:scale-95 pc:hover:bg-stone-50"
        >
          今日
        </button>
      )}
      <IconButton label="前の月" onClick={() => show(shiftMonth(ym, -1))}>
        <Chevron direction="left" />
      </IconButton>
      <IconButton label="次の月" onClick={() => show(shiftMonth(ym, 1))}>
        <Chevron direction="right" />
      </IconButton>
    </>
  )

  const grid = (
    <section aria-label={`${ym.year}年${ym.month}月のカレンダー`} className="overflow-hidden rounded-3xl bg-surface ring-1 ring-stone-200">
      <div className="grid grid-cols-7 border-b border-stone-200 py-1.5 text-center text-[11px] font-medium text-stone-400" aria-hidden>
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px bg-stone-200">
        {calendarWeeks(ym.year, ym.month)
          .flat()
          .map((date, i) =>
            date ? (
              <div key={date} className="flex min-w-0 bg-surface [&>button]:flex-1">
                <DayBox
                  date={date}
                  today={today}
                  lines={linesOf(days.get(date), heading)}
                  max={pc ? 4 : 3}
                  selected={date === selected}
                  onSelect={setSelected}
                />
              </div>
            ) : (
              <span key={`empty-${i}`} className="bg-paper" />
            ),
          )}
      </div>
      <GoogleSyncBar />
    </section>
  )

  const panel = (
    <DayPanel
      key={selected}
      date={selected}
      onOpenTask={setCompleting}
      onEditExam={(exam) => setEditingExam({ exam })}
      onAddExam={(date) => setEditingExam({ date })}
    />
  )

  const sheets = (
    <>
      {editingExam && (
        <ExamFormSheet exam={editingExam.exam} defaultDate={editingExam.date} onClose={() => setEditingExam(null)} />
      )}
      {completing && <CompleteSheet task={completing} onClose={() => setCompleting(null)} />}
    </>
  )

  const title = (
    <ScreenTitle eyebrow={<span className="num">{ym.year}年</span>} action={controls}>
      <span className="num">{ym.month}月</span>
      <span className="ml-3 text-sm font-normal tracking-[0.2em] text-stone-500">カレンダー</span>
    </ScreenTitle>
  )

  // PC版：左に月のマス目、右に選んだ日（窓が狭いときは上下に並べる）
  if (pc) {
    return (
      <>
        {title}
        <div className="grid items-start gap-6 min-[1180px]:grid-cols-[minmax(0,1fr)_22rem] min-[1180px]:gap-8">
          {grid}
          <div className="min-[1180px]:sticky min-[1180px]:top-8">{panel}</div>
        </div>
        {sheets}
      </>
    )
  }

  return (
    <>
      {title}
      <div className="space-y-5">
        {grid}
        {panel}
      </div>
      {sheets}
    </>
  )
}
