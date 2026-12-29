import { useEffect, useRef, useState } from 'react'
import { saveTodo } from '../data/commands.ts'
import { useData } from '../data/store.tsx'
import { addDays, formatMonthDay, shiftMonth, weekDates } from '../domain/date.ts'
import { toTime, type CalItem } from '../domain/events.ts'
import type { CalendarEvent, ISODate } from '../domain/types.ts'
import { useCalendarItems } from '../hooks/useCalendarItems.ts'
import { useEventActions } from '../hooks/useEventActions.ts'
import { useIsPc } from '../hooks/useLayout.ts'
import { useToday } from '../hooks/useToday.ts'
import { DateGrid } from '../components/DateTimeSheet.tsx'
import { MenuSheet } from '../components/MenuSheet.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { Button, Chevron, IconButton, PlusIcon } from '../components/ui.tsx'
import { CalendarLayers } from './calendar/CalendarMenu.tsx'
import { CreateSheet } from './calendar/CalendarSheets.tsx'
import { ScopeSheet } from './calendar/EventForm.tsx'
import { MonthView, monthDates } from './calendar/MonthView.tsx'
import { ScheduleView, SearchSheet, YearView } from './calendar/OtherViews.tsx'
import { TimeGrid } from './calendar/TimeGrid.tsx'
import { useItemSheets } from './calendar/useItemSheets.tsx'
import { Fab, usePersisted } from './lists/board.tsx'
import { NoteIcon, ToolButton, type NoteIconName } from './notes/icons.tsx'

// カレンダー（v0.11〜。v0.15 で Google カレンダーと同じ使い方にした）。
// 表示は スケジュール・日・3日・週・月・年。日付を押すとその日の時間割へ。作るのは右下の「＋」（PC版は左の「作成」）。

type View = 'schedule' | 'day' | 'days3' | 'week' | 'month' | 'year'

const VIEWS: { key: View; label: string; icon: NoteIconName; shortcut: string }[] = [
  { key: 'schedule', label: 'スケジュール', icon: 'schedule', shortcut: 'a' },
  { key: 'day', label: '日', icon: 'day', shortcut: 'd' },
  { key: 'days3', label: '3日', icon: 'days3', shortcut: 'x' },
  { key: 'week', label: '週', icon: 'week', shortcut: 'w' },
  { key: 'month', label: '月', icon: 'month', shortcut: 'm' },
  { key: 'year', label: '年', icon: 'year', shortcut: 'y' },
]

const yearOf = (d: ISODate) => Number(d.slice(0, 4))
const monthOf = (d: ISODate) => Number(d.slice(5, 7))
const firstOf = (year: number, month: number): ISODate => `${year}-${String(month).padStart(2, '0')}-01`

export function CalendarScreen() {
  const { uid, events, todos } = useData()
  const today = useToday()
  const pc = useIsPc()
  const [view, setView] = usePersisted<View>('studyplan.calendar.view', 'month')
  const [hidden, setHidden] = usePersisted<string[]>('studyplan.calendar.hidden', [])
  const [date, setDate] = useState<ISODate>(today)
  const [range, setRange] = useState({ from: today, to: addDays(today, 60) })
  const [picking, setPicking] = useState(false)
  const [panel, setPanel] = useState<null | 'menu' | 'views' | 'search'>(null)
  const [creating, setCreating] = useState<{ date: ISODate; time?: string; endTime?: string } | null>(null)
  const [moving, setMoving] = useState<{ event: CalendarEvent; occurrence: ISODate; draft: CalendarEvent } | null>(null)
  const eventActions = useEventActions()
  const itemSheets = useItemSheets()
  const { open, check } = itemSheets

  // ---- 表示する日 ----
  const dates = view === 'day' ? [date] : view === 'days3' ? [0, 1, 2].map((n) => addDays(date, n)) : weekDates(date)
  const [from, to] =
    view === 'month'
      ? ((d) => [d[0], d[d.length - 1]])(monthDates(yearOf(date), monthOf(date)))
      : view === 'year'
        ? [`${yearOf(date)}-01-01`, `${yearOf(date)}-12-31`]
        : view === 'schedule'
          ? [range.from, range.to]
          : [dates[0], dates[dates.length - 1]]
  const items = useCalendarItems(from, to, hidden)

  function go(next: ISODate) {
    setDate(next)
    if (view === 'schedule') setRange({ from: next, to: addDays(next, 60) })
  }
  function step(delta: -1 | 1) {
    if (view === 'day') go(addDays(date, delta))
    else if (view === 'days3') go(addDays(date, delta * 3))
    else if (view === 'week') go(addDays(date, delta * 7))
    else {
      const next = view === 'year' ? { year: yearOf(date) + delta, month: monthOf(date) } : shiftMonth({ year: yearOf(date), month: monthOf(date) }, delta)
      // 今月へ戻ったときは今日、ほかの月は1日にする
      go(today.startsWith(firstOf(next.year, next.month).slice(0, 7)) ? today : firstOf(next.year, next.month))
    }
  }
  function show(next: View, on: ISODate = date) {
    setView(next)
    setDate(on)
    if (next === 'schedule') setRange({ from: on, to: addDays(on, 60) })
  }

  // 指で左右に払うと、前・次の期間へ（スケジュールは縦に続くので払わない）
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swipeProps =
    pc || view === 'schedule'
      ? {}
      : {
          onTouchStart: (e: React.TouchEvent) => (swipe.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null),
          onTouchEnd: (e: React.TouchEvent) => {
            const s = swipe.current
            swipe.current = null
            if (!s) return
            const dx = e.changedTouches[0].clientX - s.x
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - s.y) * 2) step(dx < 0 ? 1 : -1)
          },
        }

  // PC版のキーボード（Google カレンダーと同じ：t 今日、j/k 次・前、c 作成、d/w/m/y/a/x 表示）
  const keys = useRef({ step, show, go, create: () => setCreating({ date }) })
  keys.current = { step, show, go, create: () => setCreating({ date }) }
  useEffect(() => {
    if (!pc) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input,textarea,select,[contenteditable]') || document.querySelector('[role="dialog"]')) return
      const key = e.key.toLowerCase()
      const found = VIEWS.find((v) => v.shortcut === key)
      if (found) keys.current.show(found.key)
      else if (key === 't') keys.current.go(today)
      else if (key === 'j' || key === 'n') keys.current.step(1)
      else if (key === 'k' || key === 'p') keys.current.step(-1)
      else if (key === 'c') keys.current.create()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pc, today])

  // ---- 動かす・作る ----
  function move(item: CalItem, dayDelta: number, start: number, end: number) {
    const day = addDays(item.startDate, dayDelta)
    if (item.kind === 'todo') {
      const todo = todos.find((t) => t.id === item.refId)
      if (todo) saveTodo(uid, { ...todo, date: addDays(todo.date!, dayDelta), time: toTime(start), repeatStart: todo.repeat ? addDays(todo.date!, dayDelta) : null, updatedAt: Date.now() })
      return
    }
    const event = events.find((e) => e.id === item.refId)
    if (!event) return
    const draft: CalendarEvent = { ...event, startDate: day, startTime: toTime(start), endDate: end > 1440 ? addDays(day, 1) : day, endTime: toTime(end % 1440) }
    if (event.repeat) setMoving({ event, occurrence: item.startDate, draft })
    else eventActions.edit(event, item.startDate, draft, 'all')
  }
  const create = (on: ISODate, start?: number, end = 0) =>
    setCreating(start === undefined ? { date: on } : { date: on, time: toTime(start), endTime: toTime(end % 1440) })

  // ---- 見出し ----
  const current = VIEWS.find((v) => v.key === view)!
  const title =
    view === 'year'
      ? `${yearOf(date)}年`
      : view === 'day' && pc
        ? `${yearOf(date)}年${formatMonthDay(date)}`
        : dates.length === 7 && view === 'week' && dates[0].slice(0, 7) !== dates[6].slice(0, 7)
          ? `${pc ? `${yearOf(dates[0])}年` : ''}${monthOf(dates[0])}月〜${monthOf(dates[6])}月`
          : `${yearOf(date) === yearOf(today) && !pc ? '' : `${yearOf(date)}年`}${monthOf(date)}月`

  const todayButton = pc ? (
    <Button variant="secondary" className="px-4 py-1.5" onClick={() => go(today)}>
      今日
    </Button>
  ) : (
    <button type="button" onClick={() => go(today)} aria-label="今日へ" title="今日へ" className="flex h-9 w-9 items-center justify-center text-stone-600 active:scale-90">
      <span className="num flex h-[22px] w-[22px] items-center justify-center text-[11px] font-semibold ring-[1.6px] ring-current">{Number(today.slice(8))}</span>
    </button>
  )

  const header = pc ? (
    <header className="mb-4 flex items-center gap-2">
      {todayButton}
      <IconButton label="前へ" onClick={() => step(-1)}>
        <Chevron direction="left" />
      </IconButton>
      <IconButton label="次へ" onClick={() => step(1)}>
        <Chevron direction="right" />
      </IconButton>
      <h1 className="num mr-auto ml-1 text-2xl font-semibold tracking-wide">{title}</h1>
      <ToolButton icon="search" label="予定を検索" onClick={() => setPanel('search')} />
      <div className="flex ring-1 ring-stone-300" role="group" aria-label="表示">
        {VIEWS.map((v) => (
          <button key={v.key} type="button" aria-pressed={v.key === view} title={`${v.label}（${v.shortcut.toUpperCase()}）`} onClick={() => show(v.key)} className={`px-3 py-1.5 text-sm transition ${v.key === view ? 'bg-navy-200 font-semibold text-ink' : 'text-stone-600 hover:bg-stone-100'}`}>
            {v.label}
          </button>
        ))}
      </div>
    </header>
  ) : (
    <header className="mb-1.5 flex items-center">
      <span className="-ml-2">
        <ToolButton icon="menu" label="カレンダーのメニュー" onClick={() => setPanel('menu')} />
      </span>
      <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} className="num mr-auto flex items-center gap-1 px-1.5 py-1 text-xl font-semibold tracking-wide">
        <h1>{title}</h1>
        <Chevron direction={picking ? 'up' : 'down'} className="h-4 w-4 text-stone-500" />
      </button>
      <ToolButton icon="search" label="予定を検索" onClick={() => setPanel('search')} />
      <ToolButton icon={current.icon} label={`表示：${current.label}`} onClick={() => setPanel('views')} />
      {todayButton}
    </header>
  )

  const body =
    view === 'month' ? (
      <MonthView year={yearOf(date)} month={monthOf(date)} items={items} today={today} pc={pc} onDay={(d) => show('day', d)} onOpen={open} onCreate={(d) => create(d)} />
    ) : view === 'year' ? (
      <YearView year={yearOf(date)} items={items} today={today} onDay={(d) => show('day', d)} onMonth={(m) => show('month', firstOf(yearOf(date), m))} />
    ) : view === 'schedule' ? (
      <ScheduleView
        from={from}
        to={to}
        items={items}
        today={today}
        onOpen={open}
        onCheck={check}
        onDay={(d) => show('day', d)}
        onMore={(d) => setRange(d === 'before' ? { ...range, from: addDays(range.from, -60) } : { ...range, to: addDays(range.to, 60) })}
      />
    ) : (
      <TimeGrid key={view} dates={dates} items={items} today={today} onDay={(d) => show('day', d)} onOpen={open} onCheck={check} onCreate={create} onMove={move} />
    )

  const sheets = (
    <>
      {panel === 'views' && (
        <MenuSheet title="表示" onClose={() => setPanel(null)} options={VIEWS.map((v) => ({ label: v.label, icon: v.icon, checked: v.key === view, onClick: () => show(v.key) }))} />
      )}
      {panel === 'menu' && (
        <Sheet title="カレンダー" onClose={() => setPanel(null)}>
          <div className="grid grid-cols-3 gap-2">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-pressed={v.key === view}
                onClick={() => (show(v.key), setPanel(null))}
                className={`flex flex-col items-center gap-1 py-2.5 text-xs ring-1 transition active:scale-95 ${v.key === view ? 'bg-navy-100 font-semibold text-navy-700 ring-navy-600' : 'text-stone-600 ring-stone-200'}`}
              >
                <NoteIcon name={v.icon} />
                {v.label}
              </button>
            ))}
          </div>
          <CalendarLayers hidden={hidden} onChange={setHidden} />
        </Sheet>
      )}
      {panel === 'search' && <Search today={today} hidden={hidden} onOpen={open} onClose={() => setPanel(null)} />}
      {creating && <CreateSheet date={creating.date} time={creating.time} endTime={creating.endTime} onClose={() => setCreating(null)} />}
      {itemSheets.sheets}
      {moving && <ScopeSheet title="繰り返しの予定の移動" onPick={(scope) => eventActions.edit(moving.event, moving.occurrence, moving.draft, scope)} onClose={() => setMoving(null)} />}
    </>
  )

  // PC版：左に作成・小さな月・カレンダーの一覧、右に表示
  if (pc) {
    return (
      <div className="grid grid-cols-[13.5rem_minmax(0,1fr)] items-start gap-6">
        <aside className="thin-scroll sticky top-8 max-h-[calc(100dvh-6rem)] overflow-y-auto p-px pr-1.5">
          <Button className="mb-4 flex w-full items-center justify-center gap-2" onClick={() => create(date)}>
            <PlusIcon />
            作成
          </Button>
          <div className="[&_button>span]:h-7 [&_button>span]:w-7 [&_button>span]:text-xs">
            <DateGrid key={date.slice(0, 7)} value={date} onChange={go} />
          </div>
          <CalendarLayers hidden={hidden} onChange={setHidden} />
        </aside>
        <div>
          {header}
          <div className="h-[calc(100dvh-9.5rem)] min-h-[30rem]">{body}</div>
        </div>
        {sheets}
      </div>
    )
  }

  return (
    <div className="-mt-2">
      {header}
      {picking && (
        <div className="mb-2 bg-surface p-2 ring-1 ring-stone-200">
          <DateGrid key={date.slice(0, 7)} value={date} onChange={go} />
        </div>
      )}
      <div {...swipeProps} className="-mx-3 h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-8.75rem)] min-h-[24rem] -mb-6">
        {body}
      </div>
      <Fab label="作成" onClick={() => create(date)} />
      {sheets}
    </div>
  )
}

/** 検索は開いているあいだだけ、前後1年分を集める */
function Search({ today, hidden, onOpen, onClose }: { today: ISODate; hidden: string[]; onOpen: (item: CalItem) => void; onClose: () => void }) {
  const items = useCalendarItems(addDays(today, -366), addDays(today, 366), hidden)
  return <SearchSheet items={items} today={today} onOpen={onOpen} onClose={onClose} />
}
