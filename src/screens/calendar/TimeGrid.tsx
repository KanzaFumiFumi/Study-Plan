import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatMonthDay, jstMs, weekdayOf } from '../../domain/date.ts'
import { isAllDayItem, itemTimeText, itemsOn, layoutBars, layoutDay, toTime, type CalItem, type TimeBox } from '../../domain/events.ts'
import type { ISODate } from '../../domain/types.ts'
import { useIsPc } from '../../hooks/useLayout.ts'
import { useNow } from '../../hooks/useNow.ts'
import { Chevron } from '../../components/ui.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'
import { ItemBar, ItemRow, Mark } from './ItemBar.tsx'
import { foldMemorize } from './MonthView.tsx'

// 日・3日・週の時間割（v0.15〜、Google カレンダーと同じ操作）。
// - 空いたところを押すと、その時刻から1時間の予定を作る。マウスなら、なぞった長さで作る
// - 予定をドラッグすると時刻・日が動く（指は長押ししてから）。マウスなら下の端で長さを変えられる

const SNAP = 15
const LABEL_W = 44

interface Drag {
  mode: 'create' | 'move' | 'resize'
  box?: TimeBox
  /** 動かし始めた日の列と、いまの列 */
  startCol: number
  col: number
  /** 分 */
  start: number
  end: number
  moved: boolean
}

export function TimeGrid({
  dates,
  items,
  today,
  onDay,
  onOpen,
  onCheck,
  onCreate,
  onMove,
}: {
  dates: ISODate[]
  items: CalItem[]
  today: ISODate
  onDay: (date: ISODate) => void
  onOpen: (item: CalItem) => void
  onCheck: (item: CalItem) => void
  /** end は次の日の 0:00 のとき 24*60 */
  onCreate: (date: ISODate, start: number, end: number) => void
  /** dayDelta 日ずらし、start〜end 分にする */
  onMove: (item: CalItem, dayDelta: number, start: number, end: number) => void
}) {
  const single = dates.length === 1
  // スマホの週表示は幅がないので、題名だけを折り返して出す
  const pc = useIsPc()
  const narrow = dates.length >= 7 && !pc
  const hourH = 50
  const now = useNow()
  const nowMinutes = Math.floor((now - jstMs(today, '00:00')) / 60_000)
  const allDay = useMemo(() => items.filter(isAllDayItem), [items])
  const bars = useMemo(() => layoutBars(foldMemorize(allDay), dates), [allDay, dates])
  const [expanded, setExpanded] = useState(false)
  const laneCount = Math.max(0, ...bars.map((b) => b.lane + 1))
  const shownLanes = expanded ? laneCount : Math.min(3, laneCount)

  // 開いたとき、今日なら今の少し前、ほかの日は朝7時のところを出す
  const scroller = useRef<HTMLDivElement>(null)
  const hasToday = dates.includes(today)
  useEffect(() => {
    scroller.current?.scrollTo({ top: Math.max(0, ((hasToday ? nowMinutes - 90 : 7 * 60) / 60) * hourH) })
    // 今の時刻が進むたびには動かさない
  }, [dates.length, hasToday])

  // ---- なぞって作る・動かす・長さを変える ----
  const columns = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const session = useRef<{ drag: Drag; x: number; y: number; grab: number; touch: boolean; active: boolean; timer?: number } | null>(null)
  const callbacks = useRef({ onCreate, onMove, dates })
  callbacks.current = { onCreate, onMove, dates }

  useEffect(() => {
    const root = columns.current
    if (!root) return
    const at = (e: PointerEvent) => {
      const r = root.getBoundingClientRect()
      const n = callbacks.current.dates.length
      return { col: Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))), minutes: ((e.clientY - r.top) / hourH) * 60 }
    }
    const snap = (m: number) => Math.round(m / SNAP) * SNAP
    const finish = () => {
      window.clearTimeout(session.current?.timer)
      session.current = null
      setDrag(null)
    }
    const move = (e: PointerEvent) => {
      const s = session.current
      if (!s) return
      if (!s.active) {
        const far = Math.hypot(e.clientX - s.x, e.clientY - s.y)
        if (s.touch) {
          if (far > 10) finish()
          return
        }
        if (far < 5) return
        s.active = true
      }
      const { col, minutes } = at(e)
      const d = s.drag
      if (d.mode === 'create') {
        const a = Math.floor(s.grab / SNAP) * SNAP
        const b = snap(minutes)
        s.drag = { ...d, start: Math.max(0, Math.min(a, b)), end: Math.min(1440, Math.max(a + SNAP, b)), moved: true }
      } else if (d.mode === 'move') {
        const length = d.end - d.start
        const start = Math.min(1440 - Math.min(length, SNAP), Math.max(0, snap(minutes - s.grab)))
        s.drag = { ...d, col, start, end: start + length, moved: true }
      } else {
        s.drag = { ...d, end: Math.min(1440, Math.max(d.start + SNAP, snap(minutes))), moved: true }
      }
      setDrag(s.drag)
    }
    const up = (e: PointerEvent) => {
      const s = session.current
      if (!s) return
      const d = s.drag
      const done = s.active && d.moved && e.type === 'pointerup'
      if (s.active) {
        const stop = (c: MouseEvent) => {
          c.stopPropagation()
          c.preventDefault()
        }
        window.addEventListener('click', stop, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50)
      }
      finish()
      if (!done) return
      if (d.mode === 'create') callbacks.current.onCreate(callbacks.current.dates[d.startCol], d.start, d.end)
      else if (d.col !== d.startCol || d.start !== d.box!.start || d.end !== d.box!.end) callbacks.current.onMove(d.box!.item, d.col - d.startCol, d.start, d.end)
    }
    const touchMove = (e: TouchEvent) => {
      if (session.current?.active) e.preventDefault()
    }
    root.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      finish()
      root.removeEventListener('touchmove', touchMove)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  function begin(e: ReactPointerEvent, mode: Drag['mode'], col: number, box?: TimeBox) {
    if (e.button !== 0) return
    const touch = e.pointerType !== 'mouse'
    if (touch && mode !== 'move') return
    e.stopPropagation()
    const minutes = ((e.clientY - columns.current!.getBoundingClientRect().top) / hourH) * 60
    const d: Drag = { mode, box, startCol: col, col, start: box?.start ?? minutes, end: box?.end ?? minutes, moved: false }
    const s = { drag: d, x: e.clientX, y: e.clientY, grab: mode === 'move' ? minutes - box!.start : minutes, touch, active: false, timer: undefined as number | undefined }
    if (touch) {
      s.timer = window.setTimeout(() => {
        if (session.current !== s) return
        s.active = true
        navigator.vibrate?.(10)
        setDrag(d)
      }, 350)
    }
    session.current = s
  }

  /** 動かせるもの：この日に始まって終わる予定と、時刻つきの未完了の ToDo */
  const movable = (box: TimeBox) => (box.item.kind === 'event' && box.item.startDate === box.item.endDate) || (box.item.kind === 'todo' && !box.item.done)

  const boxClass = (item: CalItem) =>
    item.color ? `text-ink ${item.done ? 'line-through opacity-60' : ''}` : item.kind === 'google' ? 'bg-surface text-stone-700 ring-1 ring-inset ring-stone-300' : `bg-stone-100 text-stone-800 ring-1 ring-inset ring-stone-300 ${item.done ? 'line-through opacity-60' : ''}`

  return (
    <section aria-label={single ? `${formatMonthDay(dates[0])}の時間割` : `${formatMonthDay(dates[0])}〜${formatMonthDay(dates[dates.length - 1])}の時間割`} className="flex h-full flex-col bg-surface ring-1 ring-stone-200">
      {/* 日付の見出し */}
      <div className="flex border-b border-stone-200" style={{ paddingLeft: LABEL_W }}>
        {dates.map((date) => (
          <button key={date} type="button" onClick={() => onDay(date)} disabled={single} aria-label={`${formatMonthDay(date)}(${weekdayOf(date)})`} className={`flex min-w-0 flex-1 flex-col items-center py-1.5 ${single ? 'items-start pl-1' : ''}`}>
            <span className={`text-[11px] ${date === today ? 'text-shu' : 'text-stone-500'} ${single ? 'w-9 text-center' : ''}`}>{weekdayOf(date)}</span>
            <span className={`num flex h-9 w-9 items-center justify-center rounded-full is-circle text-xl ${date === today ? 'bg-shu text-ink' : date < today ? 'text-stone-500' : 'text-stone-800'}`}>{Number(date.slice(8))}</span>
          </button>
        ))}
      </div>

      {/* 終日の欄 */}
      {single
        ? allDay.length > 0 && (
            <div className="thin-scroll max-h-[38%] shrink-0 space-y-1 overflow-y-auto border-b border-stone-200 p-1.5" style={{ paddingLeft: LABEL_W }}>
              {itemsOn(allDay, dates[0]).map((i) => (
                <ItemRow key={i.key} item={i} time={i.startTime ? itemTimeText(i, dates[0]) : undefined} onOpen={() => onOpen(i)} onCheck={() => onCheck(i)} />
              ))}
            </div>
          )
        : laneCount > 0 && (
            <div className="thin-scroll flex max-h-[38%] shrink-0 overflow-y-auto border-b border-stone-200 py-1">
              <div className="flex shrink-0 items-start justify-center" style={{ width: LABEL_W }}>
                {laneCount > 3 && (
                  <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-label={expanded ? '終日の欄をたたむ' : `終日の欄をすべて見る（あと${laneCount - 3}段）`} className="p-1 text-stone-500">
                    <Chevron direction={expanded ? 'up' : 'down'} />
                  </button>
                )}
              </div>
              <div className="relative flex-1" style={{ height: shownLanes * 21 }}>
                {bars
                  .filter((b) => b.lane < shownLanes)
                  .map((b) => (
                    <button
                      key={b.item.key}
                      type="button"
                      onClick={() => (b.item.refId ? onOpen(b.item) : onDay(b.item.startDate))}
                      style={{ left: `calc(${(b.col / dates.length) * 100}% + 1px)`, width: `calc(${(b.span / dates.length) * 100}% - 3px)`, top: b.lane * 21, height: 19 }}
                      className="absolute text-left pc:hover:brightness-125 [&>span]:leading-[19px]"
                    >
                      <ItemBar item={b.item} before={b.before} after={b.after} />
                    </button>
                  ))}
              </div>
            </div>
          )}

      {/* 時間割 */}
      {/* スクロールバーの幅で曜日の見出しと列がずれないよう、バーは出さない */}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
        <div className="relative flex" style={{ height: 24 * hourH }}>
          <div className="relative shrink-0" style={{ width: LABEL_W }} aria-hidden>
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="num absolute right-1.5 -translate-y-1/2 text-[10px] text-stone-500" style={{ top: (i + 1) * hourH }}>
                {i + 1}:00
              </span>
            ))}
          </div>
          <div ref={columns} className="relative flex min-w-0 flex-1">
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="pointer-events-none absolute inset-x-0 border-t border-stone-200/60" style={{ top: (i + 1) * hourH }} aria-hidden />
            ))}
            {dates.map((date, col) => (
              <div
                key={date}
                data-date={date}
                className="relative min-w-0 flex-1 border-l border-stone-200"
                onPointerDown={(e) => begin(e, 'create', col)}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  const start = Math.min(23 * 60, Math.floor(((e.clientY - r.top) / hourH) * 2) * 30)
                  onCreate(date, start, start + 60)
                }}
              >
                {layoutDay(items, date).map((box) => {
                  const dragging = drag?.box?.item.key === box.item.key && drag.startCol === col
                  const tall = box.end - box.start >= 45
                  return (
                    <div
                      key={box.item.key}
                      className={`absolute overflow-hidden select-none ${boxClass(box.item)} ${dragging ? 'opacity-30' : ''} ${box.item.endDate < today || (date === today && box.end < nowMinutes) ? 'opacity-70' : ''}`}
                      style={{
                        top: (box.start / 60) * hourH + 1,
                        height: ((box.end - box.start) / 60) * hourH - 2,
                        left: `calc(${(box.col / box.cols) * 100}% + 1px)`,
                        width: `calc(${100 / box.cols}% - ${box.col === box.cols - 1 ? 4 : 2}px)`,
                        backgroundColor: box.item.color ? EVENT_COLOR_HEX[box.item.color].bg : undefined,
                        WebkitTouchCallout: 'none',
                      }}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => (movable(box) ? begin(e, 'move', col, box) : e.stopPropagation())}
                    >
                      <button type="button" onClick={() => onOpen(box.item)} aria-label={`${box.item.title} ${itemTimeText(box.item, date)}`} className={`flex h-full w-full flex-col items-stretch justify-start py-0.5 text-left ${narrow ? 'px-0.5' : 'px-1.5'}`}>
                        <span className={`block font-medium ${narrow ? 'text-[10px] leading-[1.2] break-all' : `text-[11.5px] leading-tight pc:text-xs ${box.end - box.start >= 75 ? 'line-clamp-2' : 'truncate'}`}`}>
                          <Mark item={box.item} />
                          {box.item.title}
                        </span>
                        {tall && !narrow && <span className="num block truncate text-[10.5px] opacity-80">{itemTimeText(box.item, date)}</span>}
                      </button>
                      {box.item.kind === 'event' && movable(box) && <span onPointerDown={(e) => begin(e, 'resize', col, box)} className="absolute inset-x-0 bottom-0 hidden h-2 cursor-ns-resize pc:block" aria-hidden />}
                    </div>
                  )
                })}
                {drag && drag.moved !== false && drag.col === col && (
                  <div
                    className="pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden px-1.5 py-0.5 text-xs text-ink ring-1 ring-navy-600"
                    style={{ top: (drag.start / 60) * hourH, height: ((drag.end - drag.start) / 60) * hourH, backgroundColor: drag.box?.item.color ? EVENT_COLOR_HEX[drag.box.item.color].bg : '#2b2416' }}
                  >
                    <span className="block truncate font-medium">{drag.box?.item.title ?? '（タイトルなし）'}</span>
                    <span className="num block text-[10.5px]">
                      {toTime(drag.start)}〜{drag.end >= 1440 ? '24:00' : toTime(drag.end)}
                    </span>
                  </div>
                )}
                {date === today && (
                  <span className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-shu" style={{ top: (nowMinutes / 60) * hourH }} aria-hidden>
                    <span className="absolute -top-[6px] -left-[5px] h-2.5 w-2.5 rounded-full is-circle bg-shu" />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
