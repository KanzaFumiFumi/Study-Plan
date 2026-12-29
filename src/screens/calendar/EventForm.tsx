import { useState, type ReactNode } from 'react'
import { newEventId } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { addDays, daysBetween, isISODate } from '../../domain/date.ts'
import {
  ALL_DAY_REMINDERS,
  DEFAULT_CALENDAR_ID,
  TIMED_REMINDERS,
  endToForm,
  endToSaved,
  reminderLabel,
  toMinutes,
  toTime,
  type EditScope,
} from '../../domain/events.ts'
import { describeRepeat, sameRepeat } from '../../domain/repeat.ts'
import { EVENT_COLORS, type CalendarEvent, type EventColor, type ISODate } from '../../domain/types.ts'
import { useEventActions } from '../../hooks/useEventActions.ts'
import { PickRow, RepeatSheet } from '../../components/DateTimeSheet.tsx'
import { MenuSheet } from '../../components/MenuSheet.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { Button, inputBaseClass } from '../../components/ui.tsx'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'

/** 新しい予定の元 */
export function newEvent(uid: string, init: Partial<CalendarEvent> & Pick<CalendarEvent, 'startDate'>): CalendarEvent {
  const now = Date.now()
  return {
    id: newEventId(uid),
    calendarId: DEFAULT_CALENDAR_ID,
    title: '',
    endDate: init.startDate,
    startTime: null,
    endTime: null,
    location: '',
    description: '',
    color: null,
    reminders: init.startTime ? [10] : [],
    busy: true,
    repeat: null,
    exdates: [],
    seriesId: null,
    originalDate: null,
    createdAt: now,
    updatedAt: now,
    ...init,
  }
}

/** 入り・切りのスイッチ */
export function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full is-circle transition ${checked ? 'bg-navy-400' : 'bg-stone-200'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full is-circle transition-[left] ${checked ? 'left-[22px] bg-paper' : 'left-0.5 bg-stone-600'}`} />
    </button>
  )
}

/** 色を選ぶ丸の列。allowDefault なら「カレンダーの色」など、選ばないとき（null）も選べる。fallback はそのときの色 */
export function ColorDots({
  value,
  fallback,
  allowDefault = false,
  defaultLabel = 'カレンダーの色',
  onChange,
}: {
  value: EventColor | null
  fallback?: EventColor
  allowDefault?: boolean
  defaultLabel?: string
  onChange: (color: EventColor | null) => void
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="色">
      {allowDefault && fallback && (
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
          className={`flex h-8 items-center gap-2 px-2.5 text-xs ring-1 ${value === null ? 'text-ink ring-navy-600' : 'text-stone-600 ring-stone-300'}`}
        >
          <span className="h-3 w-3 rounded-full is-circle" style={{ backgroundColor: EVENT_COLOR_HEX[fallback].dot }} />
          {defaultLabel}
        </button>
      )}
      {EVENT_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={value === c.value}
          aria-label={c.label}
          title={c.label}
          onClick={() => onChange(c.value)}
          className={`flex h-8 w-8 items-center justify-center rounded-full is-circle text-paper transition active:scale-90 ${value === c.value ? 'ring-2 ring-ink ring-offset-2 ring-offset-raised' : ''}`}
          style={{ backgroundColor: EVENT_COLOR_HEX[c.value].dot }}
        >
          {value === c.value && <NoteIcon name="check" className="h-4 w-4" />}
        </button>
      ))}
    </div>
  )
}

const line = 'flex items-start gap-4 py-3'
const lineIcon = 'mt-0.5 h-5 w-5 shrink-0 text-stone-500'
const plain = 'min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-stone-500'

/**
 * 予定の作成と編集（v0.15〜、Google カレンダーと同じ順の項目）。
 * original があれば編集。繰り返しの予定は、保存のときに「この予定／これ以降／すべて」を選ぶ。
 * initial の日付は、開いた回の日付（occurrence）にそろえておく。
 */
export function EventFormSheet({
  initial,
  original,
  occurrence,
  top,
  onTitleChange,
  onClose,
}: {
  initial: CalendarEvent
  original?: CalendarEvent
  occurrence?: ISODate
  top?: ReactNode
  onTitleChange?: (title: string) => void
  onClose: () => void
}) {
  const { calendars } = useData()
  const actions = useEventActions()
  const [draft, setDraft] = useState(initial)
  // 画面では、終わりを「次の日の 0:00」のまま見せる
  const [end, setEnd] = useState(() => (initial.endTime ? endToForm(initial.endDate, initial.endTime) : { endDate: initial.endDate, endTime: '10:00' }))
  const [picking, setPicking] = useState<null | 'repeat' | 'reminder' | 'scope'>(null)
  const patch = (p: Partial<CalendarEvent>) => setDraft((d) => ({ ...d, ...p }))
  const allDay = draft.startTime === null
  const calendar = calendars.find((c) => c.id === draft.calendarId) ?? calendars[0]

  const valid = isISODate(draft.startDate) && isISODate(end.endDate) && (end.endDate > draft.startDate || (end.endDate === draft.startDate && (allDay || end.endTime >= draft.startTime!)))
  const changedRule = !!original?.repeat && !sameRepeat(draft.repeat, original.repeat)

  /** 始まりを動かしたら、長さを保って終わりも動かす */
  function setStart(startDate: ISODate, startTime: string | null) {
    if (!isISODate(startDate)) return
    if (startTime === null || draft.startTime === null) {
      setEnd({ ...end, endDate: addDays(end.endDate, daysBetween(draft.startDate, startDate)) })
    } else {
      const length = daysBetween(draft.startDate, end.endDate) * 1440 + toMinutes(end.endTime) - toMinutes(draft.startTime)
      const total = toMinutes(startTime) + Math.max(0, length)
      setEnd({ endDate: addDays(startDate, Math.floor(total / 1440)), endTime: toTime(total % 1440) })
    }
    patch({ startDate, startTime })
  }

  function toggleAllDay(on: boolean) {
    if (on) {
      setEnd({ ...end, endDate: end.endTime === '00:00' && end.endDate > draft.startDate ? addDays(end.endDate, -1) : end.endDate })
      patch({ startTime: null, endTime: null, reminders: [] })
    } else {
      const start = initial.startTime ?? '09:00'
      const total = toMinutes(start) + 60
      setEnd({ endDate: addDays(end.endDate, Math.floor(total / 1440)), endTime: toTime(total % 1440) })
      patch({ startTime: start, reminders: [10] })
    }
  }

  const result = (): CalendarEvent => ({
    ...draft,
    title: draft.title.trim(),
    ...(allDay ? { endDate: end.endDate, endTime: null } : endToSaved(draft.startDate, end.endDate, end.endTime)),
  })

  function save(scope: EditScope = 'all') {
    if (original) actions.edit(original, occurrence ?? original.startDate, result(), scope)
    else actions.create(result())
    onClose()
  }

  const reminderOptions = (allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS).filter((m) => !draft.reminders.includes(m))
  const dateInput = `${inputBaseClass} num min-w-0 flex-1 py-1.5`
  const timeInput = `${inputBaseClass} num w-28 shrink-0 py-1.5`

  return (
    <>
      <Sheet
        title={original ? '予定を編集' : '予定を追加'}
        onClose={onClose}
        footer={
          <Button className="w-full" disabled={!valid} onClick={() => (original?.repeat ? setPicking('scope') : save())}>
            保存
          </Button>
        }
      >
        {top}
        <input
          autoFocus={!original}
          value={draft.title}
          onChange={(e) => {
            patch({ title: e.target.value })
            onTitleChange?.(e.target.value)
          }}
          placeholder="タイトルを追加"
          aria-label="タイトル"
          className="mb-2 w-full bg-transparent py-1 text-2xl text-ink outline-none placeholder:text-stone-500"
        />
        <div className="divide-y divide-stone-200 border-y border-stone-200">
          <div className="py-3">
            <div className="flex items-center gap-4">
              <NoteIcon name="clock" className="h-5 w-5 shrink-0 text-stone-500" />
              <span className="flex-1 text-[15px]">終日</span>
              <Switch checked={allDay} label="終日" onChange={toggleAllDay} />
            </div>
            <div className="mt-3 space-y-2 pl-9">
              <div className="flex items-center gap-2">
                <input type="date" aria-label="開始日" className={dateInput} value={draft.startDate} onChange={(e) => setStart(e.target.value, draft.startTime)} />
                {!allDay && <input type="time" aria-label="開始時刻" className={timeInput} value={draft.startTime!} onChange={(e) => e.target.value && setStart(draft.startDate, e.target.value)} />}
              </div>
              <div className="flex items-center gap-2">
                <input type="date" aria-label="終了日" min={draft.startDate} className={dateInput} value={end.endDate} onChange={(e) => e.target.value && setEnd({ ...end, endDate: e.target.value })} />
                {!allDay && <input type="time" aria-label="終了時刻" className={timeInput} value={end.endTime} onChange={(e) => e.target.value && setEnd({ ...end, endTime: e.target.value })} />}
              </div>
              {!valid && <p className="text-xs text-red-700">終わりは、始まりより後にしてください</p>}
            </div>
          </div>
          <PickRow icon="repeat" label={draft.repeat && describeRepeat(draft.repeat, draft.startDate)} empty="繰り返さない" onClick={() => setPicking('repeat')} onClear={() => patch({ repeat: null })} />
          <div className={line}>
            <NoteIcon name="place" className={lineIcon} />
            <input value={draft.location} onChange={(e) => patch({ location: e.target.value })} placeholder="場所を追加" aria-label="場所" className={plain} />
          </div>
          <div className="py-1">
            {[...draft.reminders]
              .sort((a, b) => a - b)
              .map((m) => (
                <div key={m} className="flex items-center gap-4">
                  <NoteIcon name="bell" className="h-5 w-5 shrink-0 text-stone-500" />
                  <span className="flex-1 text-[15px]">{reminderLabel(m, allDay)}</span>
                  <ToolButton icon="close" label={`通知「${reminderLabel(m, allDay)}」を消す`} onClick={() => patch({ reminders: draft.reminders.filter((x) => x !== m) })} />
                </div>
              ))}
            <button type="button" onClick={() => setPicking('reminder')} disabled={reminderOptions.length === 0} className="flex w-full items-center gap-4 py-2 text-left text-[15px] text-stone-500 disabled:opacity-40">
              {draft.reminders.length === 0 ? <NoteIcon name="bell" className="h-5 w-5 shrink-0" /> : <span className="w-5" />}
              通知を追加
            </button>
          </div>
          <label className="flex items-center gap-4 py-2">
            <NoteIcon name="calendar" className="h-5 w-5 shrink-0 text-stone-500" />
            <span className="h-3 w-3 shrink-0 rounded-full is-circle" style={{ backgroundColor: EVENT_COLOR_HEX[calendar.color].dot }} aria-hidden />
            <select aria-label="カレンダー" value={calendar.id} onChange={(e) => patch({ calendarId: e.target.value })} className="-ml-1 min-w-0 flex-1 bg-transparent py-1.5 text-ink outline-none">
              {calendars.map((c) => (
                <option key={c.id} value={c.id} className="bg-surface">
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className={line}>
            <NoteIcon name="palette" className={lineIcon} />
            <ColorDots value={draft.color} fallback={calendar.color} allowDefault onChange={(color) => patch({ color })} />
          </div>
          <div className={line}>
            <NoteIcon name="text" className={lineIcon} />
            <textarea
              rows={Math.min(8, Math.max(1, draft.description.split('\n').length))}
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="説明を追加"
              aria-label="説明"
              className={`${plain} resize-none leading-relaxed`}
            />
          </div>
          <div className="flex items-center gap-4 py-3">
            <NoteIcon name="briefcase" className="h-5 w-5 shrink-0 text-stone-500" />
            <span className="flex-1 text-[15px]">{draft.busy ? '予定あり' : '予定なし（空き時間）'}</span>
            <Switch checked={draft.busy} label="予定あり" onChange={(busy) => patch({ busy })} />
          </div>
        </div>
      </Sheet>
      {picking === 'repeat' && <RepeatSheet start={draft.startDate} value={draft.repeat} onSave={(repeat) => patch({ repeat })} onClose={() => setPicking(null)} />}
      {picking === 'reminder' && (
        <MenuSheet
          title="通知"
          subtitle="アプリを開いているときに知らせます"
          options={reminderOptions.map((m) => ({ label: reminderLabel(m, allDay), icon: 'bell' as const, onClick: () => patch({ reminders: [...draft.reminders, m] }) }))}
          onClose={() => setPicking(null)}
        />
      )}
      {picking === 'scope' && (
        <ScopeSheet title="繰り返しの予定の編集" allowThis={!changedRule} onPick={save} onClose={() => setPicking(null)} />
      )}
    </>
  )
}

/** 繰り返しの予定を直す・消すときの範囲 */
export function ScopeSheet({ title, allowThis = true, danger = false, onPick, onClose }: { title: string; allowThis?: boolean; danger?: boolean; onPick: (scope: EditScope) => void; onClose: () => void }) {
  return (
    <MenuSheet
      title={title}
      onClose={onClose}
      options={[
        ...(allowThis ? [{ label: 'この予定', danger, onClick: () => onPick('this') }] : []),
        { label: 'これ以降のすべての予定', danger, onClick: () => onPick('following') },
        { label: 'すべての予定', danger, onClick: () => onPick('all') },
      ]}
    />
  )
}
