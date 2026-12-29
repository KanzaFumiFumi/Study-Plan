import { useState } from 'react'
import { calendarWeeks, formatMonthDay, shiftMonth, weekdayIndex, weekdayOf } from '../domain/date.ts'
import {
  WEEKDAYS_REPEAT,
  WEEKDAY_NAMES,
  describeMonthly,
  describeRepeat,
  isLastWeekdayOfMonth,
  nthOfMonth,
  sameRepeat,
  simpleRepeat,
} from '../domain/repeat.ts'
import type { ISODate, RepeatRule } from '../domain/types.ts'
import { useToday } from '../hooks/useToday.ts'
import { NoteIcon, ToolButton } from '../screens/notes/icons.tsx'
import { Sheet } from './Sheet.tsx'
import { Button, Chevron, IconButton, inputBaseClass } from './ui.tsx'

// 日付・時刻・繰り返しを選ぶシート（v0.14〜、Google ToDo リスト・カレンダーの日時の画面と同じ順）。ToDo と予定で共通。

/** 月のカレンダーから日付を1つ選ぶ */
export function DateGrid({ value, onChange }: { value: ISODate | null; onChange: (date: ISODate) => void }) {
  const today = useToday()
  const from = value ?? today
  const [ym, setYm] = useState({ year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)) })
  return (
    <div>
      <div className="mb-1 flex items-center">
        <p className="num mr-auto pl-2 text-[15px] font-semibold tracking-wide">
          {ym.year}年{ym.month}月
        </p>
        <IconButton label="前の月" onClick={() => setYm(shiftMonth(ym, -1))}>
          <Chevron direction="left" />
        </IconButton>
        <IconButton label="次の月" onClick={() => setYm(shiftMonth(ym, 1))}>
          <Chevron direction="right" />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-stone-500" aria-hidden>
        {WEEKDAY_NAMES.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {calendarWeeks(ym.year, ym.month)
          .flat()
          .map((date, i) =>
            date ? (
              <button
                key={date}
                type="button"
                onClick={() => onChange(date)}
                aria-label={`${formatMonthDay(date)}(${weekdayOf(date)})`}
                aria-pressed={date === value}
                className="flex justify-center py-0.5"
              >
                <span
                  className={`num flex h-10 w-10 items-center justify-center rounded-full is-circle text-[15px] transition ${
                    date === value
                      ? 'bg-navy-400 font-semibold text-paper'
                      : date === today
                        ? 'font-semibold text-shu ring-1 ring-shu'
                        : date < today
                          ? 'text-stone-500 pc:hover:bg-stone-100'
                          : 'text-stone-800 pc:hover:bg-stone-100'
                  }`}
                >
                  {Number(date.slice(8))}
                </span>
              </button>
            ) : (
              <span key={`empty-${i}`} />
            ),
          )}
      </div>
    </div>
  )
}

/** 1行の項目（左にアイコン、押すと開く。clear があれば右に ×） */
export function PickRow({
  icon,
  label,
  empty,
  onClick,
  onClear,
  danger = false,
}: {
  icon: Parameters<typeof NoteIcon>[0]['name']
  /** 決まっている値（なければ empty をうすく出す） */
  label: string | null
  empty: string
  onClick: () => void
  onClear?: () => void
  danger?: boolean
}) {
  return (
    <div className="flex items-center">
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-4 py-3 text-left transition active:bg-stone-100 pc:hover:bg-stone-100/60">
        <NoteIcon name={icon} className="h-5 w-5 shrink-0 text-stone-500" />
        <span className={`min-w-0 flex-1 text-[15px] ${label ? (danger ? 'text-red-700' : 'text-ink') : 'text-stone-500'}`}>{label ?? empty}</span>
      </button>
      {label && onClear && <ToolButton icon="close" label={`${empty}：消す`} onClick={onClear} />}
    </div>
  )
}

export interface DateTimeValue {
  date: ISODate | null
  time: string | null
  repeat: RepeatRule | null
}

/** 日付（と時刻・繰り返し）を選ぶ。dateOnly なら日付だけ（ToDo の期限） */
export function DateTimeSheet({
  title,
  value,
  dateOnly = false,
  onSave,
  onClose,
}: {
  title: string
  value: DateTimeValue
  dateOnly?: boolean
  onSave: (value: DateTimeValue) => void
  onClose: () => void
}) {
  const today = useToday()
  const [date, setDate] = useState<ISODate>(value.date ?? today)
  const [time, setTime] = useState(value.time)
  const [repeat, setRepeat] = useState(value.repeat)
  const [repeating, setRepeating] = useState(false)

  function pickDate(next: ISODate) {
    // 「毎週 水曜日」のように1つの曜日だけなら、日付に合わせて曜日も変える
    if (repeat?.freq === 'week' && repeat.weekdays.length === 1) setRepeat({ ...repeat, weekdays: [weekdayIndex(next)] })
    setDate(next)
  }

  return (
    <>
      <Sheet
        title={title}
        onClose={onClose}
        footer={
          <div className="flex items-center gap-2">
            {value.date && (
              <Button variant="ghost" className="-ml-2 px-2 text-stone-600" onClick={() => (onSave({ date: null, time: null, repeat: null }), onClose())}>
                日付を消す
              </Button>
            )}
            <Button variant="ghost" className="ml-auto text-stone-600" onClick={onClose}>
              キャンセル
            </Button>
            <Button className="px-6" onClick={() => (onSave({ date, time, repeat }), onClose())}>
              完了
            </Button>
          </div>
        }
      >
        <DateGrid value={date} onChange={pickDate} />
        {!dateOnly && (
          <div className="mt-3 divide-y divide-stone-200 border-y border-stone-200">
            <div className="flex items-center gap-4 py-2">
              <NoteIcon name="clock" className="h-5 w-5 shrink-0 text-stone-500" />
              {time === null ? (
                <button type="button" onClick={() => setTime('09:00')} className="flex-1 py-1.5 text-left text-[15px] text-stone-500">
                  時刻を設定
                </button>
              ) : (
                <>
                  <input
                    type="time"
                    aria-label="時刻"
                    className={`${inputBaseClass} num py-1.5`}
                    value={time}
                    onChange={(e) => e.target.value && setTime(e.target.value)}
                  />
                  <span className="ml-auto">
                    <ToolButton icon="close" label="時刻を消す" onClick={() => setTime(null)} />
                  </span>
                </>
              )}
            </div>
            <PickRow
              icon="repeat"
              label={repeat && describeRepeat(repeat, date)}
              empty="繰り返し"
              onClick={() => setRepeating(true)}
              onClear={() => setRepeat(null)}
            />
          </div>
        )}
      </Sheet>
      {repeating && <RepeatSheet start={date} value={repeat} onSave={setRepeat} onClose={() => setRepeating(false)} />}
    </>
  )
}

const UNIT_LABEL: Record<RepeatRule['freq'], string> = { day: '日', week: '週間', month: 'か月', year: '年' }

/** 繰り返しを選ぶ：よく使うもの＋カスタム（間隔・曜日・月の決め方・終わり） */
export function RepeatSheet({
  start,
  value,
  onSave,
  onClose,
}: {
  start: ISODate
  value: RepeatRule | null
  onSave: (rule: RepeatRule | null) => void
  onClose: () => void
}) {
  const presets: { label: string; rule: RepeatRule | null }[] = [
    { label: '繰り返さない', rule: null },
    ...(['day', 'week'] as const).map((f) => ({ label: describeRepeat(simpleRepeat(f, start), start), rule: simpleRepeat(f, start) })),
    ...(['day', ...(nthOfMonth(start) <= 4 ? ['nth' as const] : []), ...(isLastWeekdayOfMonth(start) ? ['last' as const] : [])] as const).map((monthly) => {
      const rule = { ...simpleRepeat('month', start), monthly }
      return { label: describeRepeat(rule, start), rule }
    }),
    { label: describeRepeat(simpleRepeat('year', start), start), rule: simpleRepeat('year', start) },
    { label: describeRepeat(WEEKDAYS_REPEAT, start), rule: WEEKDAYS_REPEAT },
  ]
  const isPreset = presets.some((p) => sameRepeat(p.rule, value))
  const [custom, setCustom] = useState(!isPreset)
  const [rule, setRule] = useState<RepeatRule>(value ?? simpleRepeat('week', start))
  const [interval, setInterval] = useState(String(rule.interval))
  const [count, setCount] = useState(rule.end.type === 'count' ? String(rule.end.count) : '10')
  const patch = (p: Partial<RepeatRule>) => setRule((r) => ({ ...r, ...p }))

  function save() {
    onSave({
      ...rule,
      interval: Math.min(999, Math.max(1, Number(interval) || 1)),
      weekdays: rule.freq === 'week' ? (rule.weekdays.length ? rule.weekdays : [weekdayIndex(start)]) : [],
      monthly: rule.freq === 'month' ? rule.monthly : 'day',
      end: rule.end.type === 'count' ? { type: 'count', count: Math.min(999, Math.max(1, Number(count) || 1)) } : rule.end,
    })
    onClose()
  }

  const radio = 'h-5 w-5 shrink-0 accent-ink'
  const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 3)

  return (
    <Sheet
      title="繰り返し"
      onClose={onClose}
      footer={
        custom ? (
          <Button className="w-full" onClick={save}>
            完了
          </Button>
        ) : undefined
      }
    >
      <ul className="-mx-2">
        {presets.map((p) => (
          <li key={p.label}>
            <label className="flex cursor-pointer items-center gap-4 px-2 py-2.5 text-[15px] pc:hover:bg-stone-100">
              <input type="radio" name="repeat" className={radio} checked={!custom && sameRepeat(p.rule, value)} onChange={() => (onSave(p.rule), onClose())} />
              {p.label}
            </label>
          </li>
        ))}
        <li>
          <label className="flex cursor-pointer items-center gap-4 px-2 py-2.5 text-[15px] pc:hover:bg-stone-100">
            <input type="radio" name="repeat" className={radio} checked={custom} onChange={() => setCustom(true)} />
            カスタム
          </label>
        </li>
      </ul>

      {custom && (
        <div className="mt-2 space-y-5 border-t border-stone-200 pt-4">
          <div>
            <p className="mb-2 text-xs text-stone-500">繰り返す間隔</p>
            <div className="flex items-center gap-2">
              <input
                className={`${inputBaseClass} num w-20 text-right`}
                inputMode="numeric"
                aria-label="間隔"
                value={interval}
                onChange={(e) => setInterval(digits(e.target.value))}
              />
              <select className={inputBaseClass} aria-label="単位" value={rule.freq} onChange={(e) => patch({ freq: e.target.value as RepeatRule['freq'] })}>
                {(['day', 'week', 'month', 'year'] as const).map((f) => (
                  <option key={f} value={f}>
                    {UNIT_LABEL[f]}ごと
                  </option>
                ))}
              </select>
            </div>
          </div>

          {rule.freq === 'week' && (
            <div>
              <p className="mb-2 text-xs text-stone-500">曜日</p>
              <div className="flex gap-1.5">
                {WEEKDAY_NAMES.map((w, i) => {
                  const on = rule.weekdays.includes(i)
                  return (
                    <button
                      key={w}
                      type="button"
                      aria-label={`${w}曜日`}
                      aria-pressed={on}
                      onClick={() => patch({ weekdays: on ? rule.weekdays.filter((x) => x !== i) : [...rule.weekdays, i].sort((a, b) => a - b) })}
                      className={`h-10 w-10 rounded-full is-circle text-sm transition active:scale-90 ${on ? 'bg-navy-400 font-semibold text-paper' : 'bg-stone-100 text-stone-600 ring-1 ring-stone-200'}`}
                    >
                      {w}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {rule.freq === 'month' && (
            <select className={`${inputBaseClass} w-full`} aria-label="月の決め方" value={rule.monthly} onChange={(e) => patch({ monthly: e.target.value as RepeatRule['monthly'] })}>
              <option value="day">毎月 {describeMonthly('day', start)}</option>
              {(nthOfMonth(start) <= 4 || rule.monthly === 'nth') && <option value="nth">毎月 {describeMonthly('nth', start)}</option>}
              {(isLastWeekdayOfMonth(start) || rule.monthly === 'last') && <option value="last">毎月 {describeMonthly('last', start)}</option>}
            </select>
          )}

          <fieldset>
            <legend className="mb-1 text-xs text-stone-500">終了日</legend>
            <label className="flex min-h-12 items-center gap-4 text-[15px]">
              <input type="radio" name="end" className={radio} checked={rule.end.type === 'never'} onChange={() => patch({ end: { type: 'never' } })} />
              なし
            </label>
            <label className="flex min-h-12 items-center gap-4 text-[15px]">
              <input type="radio" name="end" className={radio} checked={rule.end.type === 'until'} onChange={() => patch({ end: { type: 'until', date: start } })} />
              日付
              <input
                type="date"
                aria-label="終わりの日"
                className={`${inputBaseClass} num ml-auto py-1.5`}
                min={start}
                value={rule.end.type === 'until' ? rule.end.date : ''}
                onChange={(e) => e.target.value && patch({ end: { type: 'until', date: e.target.value } })}
              />
            </label>
            <label className="flex min-h-12 items-center gap-4 text-[15px]">
              <input type="radio" name="end" className={radio} checked={rule.end.type === 'count'} onChange={() => patch({ end: { type: 'count', count: Number(count) || 1 } })} />
              回数
              <span className="ml-auto flex items-center gap-2">
                <input
                  className={`${inputBaseClass} num w-20 py-1.5 text-right`}
                  inputMode="numeric"
                  aria-label="回数"
                  value={count}
                  onFocus={() => patch({ end: { type: 'count', count: Number(count) || 1 } })}
                  onChange={(e) => setCount(digits(e.target.value))}
                />
                回
              </span>
            </label>
          </fieldset>
        </div>
      )}
    </Sheet>
  )
}
