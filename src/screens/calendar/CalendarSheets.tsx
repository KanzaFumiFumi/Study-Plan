import { useState, type ReactNode } from 'react'
import { deleteCalendar, newCalendarId, newEventId, saveCalendar, saveChangeSet } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { formatMonthDay, isISODate, weekdayOf } from '../../domain/date.ts'
import { BIRTHDAY_CALENDAR_ID, DEFAULT_CALENDAR_ID, itemTimeText, reminderLabel, type CalItem } from '../../domain/events.ts'
import { rangeKey } from '../../domain/lookup.ts'
import { isRangeFinished, scheduleRanges } from '../../domain/memorize.ts'
import { describeRepeat, simpleRepeat } from '../../domain/repeat.ts'
import type { CalendarEvent, CalendarInfo, EventColor, ISODate } from '../../domain/types.ts'
import { useEventActions } from '../../hooks/useEventActions.ts'
import { useToday } from '../../hooks/useToday.ts'
import { MenuSheet } from '../../components/MenuSheet.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { RangePicker } from '../../components/UnitPicker.tsx'
import { Button, Field, inputClass } from '../../components/ui.tsx'
import { ExamFormSheet } from '../exams/ExamFormSheet.tsx'
import { AddTodoSheet } from '../lists/TodoSheets.tsx'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { ColorDots, EventFormSheet, ScopeSheet, newEvent } from './EventForm.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'

// カレンダーの「＋」で開く作成画面と、予定の詳細・カレンダーの設定（v0.15〜）

export type CreateType = 'event' | 'todo' | 'exam' | 'memorize' | 'birthday'

/** 作成画面。上のボタンで種類を切り替える（書いたタイトルは引き継ぐ） */
export function CreateSheet({ type: first = 'event', date, time = null, endTime = null, onClose }: { type?: CreateType; date: ISODate; time?: string | null; endTime?: string | null; onClose: () => void }) {
  const { uid, materials } = useData()
  const [type, setType] = useState<CreateType>(first)
  const [title, setTitle] = useState('')
  const types: { key: CreateType; label: string }[] = [
    { key: 'event', label: '予定' },
    { key: 'todo', label: 'タスク' },
    { key: 'exam', label: '試験・目標' },
    ...(materials.some((m) => m.kind === 'memorize' && !m.archived) ? [{ key: 'memorize' as const, label: '暗記' }] : []),
    { key: 'birthday', label: '誕生日' },
  ]
  const top = (
    <div role="tablist" aria-label="作るもの" className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 py-px [scrollbar-width:none]">
      {types.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={t.key === type}
          onClick={() => setType(t.key)}
          className={`shrink-0 px-3.5 py-1.5 text-sm ring-1 transition active:scale-95 ${t.key === type ? 'bg-navy-100 font-semibold text-ink ring-navy-600' : 'text-stone-600 ring-stone-300 pc:hover:bg-stone-100'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
  if (type === 'todo') return <AddTodoSheet top={top} init={{ title, date, time }} onTitleChange={setTitle} onClose={onClose} />
  if (type === 'exam') return <ExamFormSheet top={top} defaultDate={date} initialName={title} onNameChange={setTitle} onClose={onClose} />
  if (type === 'memorize') return <MemorizeSheet top={top} date={date} onClose={onClose} />
  if (type === 'birthday') return <BirthdaySheet top={top} date={date} initialName={title} onNameChange={setTitle} onClose={onClose} />
  return (
    <EventFormSheet
      top={top}
      initial={newEvent(uid, { title, startDate: date, startTime: time, endTime: time && (endTime ?? time) })}
      onTitleChange={setTitle}
      onClose={onClose}
    />
  )
}

/** 暗記の範囲を、選んだ日に割り当てる（ホームの DaySheet と同じ計算） */
function MemorizeSheet({ top, date: initial, onClose }: { top: ReactNode; date: ISODate; onClose: () => void }) {
  const { uid, ranges, materials, openTasks } = useData()
  const today = useToday()
  const toast = useToast()
  const [date, setDate] = useState(initial < today ? today : initial)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  function save() {
    const targets = ranges
      .filter((r) => selected.has(rangeKey({ materialId: r.materialId, rangeId: r.id })))
      .flatMap((range) => {
        const material = materials.find((m) => m.id === range.materialId)
        return material ? [{ range, material }] : []
      })
    const { changes, created, already, full } = scheduleRanges({ targets, openTasks, date })
    saveChangeSet(uid, changes)
    toast([created && `${created}件を割り当てました`, already && `${already}件はすでにこの日にあります`, full && `${full}件は目標の周回数まで入っています`].filter(Boolean).join('・') || '変更はありません')
    onClose()
  }
  return (
    <Sheet
      title="暗記を割り当てる"
      onClose={onClose}
      footer={
        <Button className="w-full" disabled={selected.size === 0 || !isISODate(date) || date < today} onClick={save}>
          {selected.size ? `この日に割り当てる（${selected.size}件）` : '暗記の範囲を選んでください'}
        </Button>
      }
    >
      {top}
      <Field label="やる日">
        <input type="date" min={today} className={`${inputClass} num`} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <p className="mt-5 mb-2 text-sm font-medium text-stone-700">範囲</p>
      <RangePicker selected={selected} onChange={setSelected} filter={(range, material) => !isRangeFinished(range, material)} />
    </Sheet>
  )
}

/** 誕生日：名前と日付だけ。毎年くり返す終日の予定として「誕生日」のカレンダーに入る */
function BirthdaySheet({ top, date: initial, initialName, onNameChange, onClose }: { top: ReactNode; date: ISODate; initialName: string; onNameChange: (name: string) => void; onClose: () => void }) {
  const { uid } = useData()
  const actions = useEventActions()
  const [name, setName] = useState(initialName)
  const [date, setDate] = useState(initial)
  function save() {
    actions.create(newEvent(uid, { title: `${name.trim()}の誕生日`, calendarId: BIRTHDAY_CALENDAR_ID, startDate: date, repeat: simpleRepeat('year', date), reminders: [-540], busy: false }), '誕生日を保存しました')
    onClose()
  }
  return (
    <Sheet
      title="誕生日を追加"
      onClose={onClose}
      footer={
        <Button className="w-full" disabled={!name.trim() || !isISODate(date)} onClick={save}>
          保存
        </Button>
      }
    >
      {top}
      <div className="space-y-5">
        <Field label="だれの誕生日？">
          <input
            autoFocus
            className={inputClass}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              onNameChange(e.target.value)
            }}
            placeholder="例：お母さん"
          />
        </Field>
        <Field label="日付" hint="毎年くり返します">
          <input type="date" className={`${inputClass} num`} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}

function dateRangeText(item: CalItem): string {
  const day = (d: ISODate) => `${formatMonthDay(d)}(${weekdayOf(d)})`
  if (item.startDate === item.endDate) return `${day(item.startDate)} ${itemTimeText(item, item.startDate)}`
  return `${day(item.startDate)}${item.startTime ? ` ${item.startTime}` : ''}〜${day(item.endDate)}${item.endTime ? ` ${item.endTime === '00:00' ? '24:00' : item.endTime}` : ''}`
}

function Line({ icon, children }: { icon: Parameters<typeof NoteIcon>[0]['name']; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 py-2.5 text-[15px]">
      <NoteIcon name={icon} className="mt-0.5 h-5 w-5 shrink-0 text-stone-500" />
      <div className="min-w-0 flex-1 break-words whitespace-pre-line">{children}</div>
    </div>
  )
}

/** 予定の詳細。鉛筆で編集、⋮ でコピーと削除 */
export function EventDetailSheet({ event, item, onEdit, onClose }: { event: CalendarEvent; item: CalItem; onEdit: (draft?: CalendarEvent) => void; onClose: () => void }) {
  const { uid, calendars } = useData()
  const actions = useEventActions()
  const [menu, setMenu] = useState<null | 'more' | 'delete'>(null)
  const calendar = calendars.find((c) => c.id === event.calendarId) ?? calendars[0]
  return (
    <>
      <Sheet
        title={item.title}
        hideTitle
        onClose={onClose}
        headerExtra={
          <>
            <ToolButton icon="edit" label="予定を編集" onClick={() => onEdit()} />
            <ToolButton icon="trash" label="予定を削除" onClick={() => (event.repeat ? setMenu('delete') : (actions.remove(event, item.startDate, 'all'), onClose()))} />
            <ToolButton icon="more" label="その他" onClick={() => setMenu('more')} />
          </>
        }
      >
        <div className="flex items-start gap-4 pb-2">
          <span className="mt-2 h-4 w-4 shrink-0" style={{ backgroundColor: EVENT_COLOR_HEX[item.color ?? 'gold'].dot }} aria-hidden />
          <div className="min-w-0">
            <h3 className="text-xl leading-snug font-semibold break-words">{item.title}</h3>
            <p className="num mt-1 text-sm text-stone-600">{dateRangeText(item)}</p>
            {event.repeat && <p className="mt-0.5 text-sm text-stone-600">{describeRepeat(event.repeat, event.startDate)}</p>}
          </div>
        </div>
        {event.location && (
          <Line icon="place">
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`} target="_blank" rel="noreferrer" className="text-navy-700 underline underline-offset-4">
              {event.location}
            </a>
          </Line>
        )}
        {event.description && <Line icon="text">{event.description}</Line>}
        {event.reminders.length > 0 && <Line icon="bell">{event.reminders.map((m) => reminderLabel(m, event.startTime === null)).join('\n')}</Line>}
        <Line icon="calendar">{calendar.name}</Line>
        {!event.busy && <Line icon="briefcase">予定なし（空き時間）</Line>}
      </Sheet>
      {menu === 'more' && (
        <MenuSheet
          title="その他"
          subtitle={item.title}
          onClose={() => setMenu(null)}
          options={[
            {
              label: '複製',
              icon: 'copy',
              hint: '同じ内容で新しい予定を作る',
              onClick: () => onEdit({ ...event, id: newEventId(uid), startDate: item.startDate, endDate: item.endDate, repeat: null, exdates: [], seriesId: null, originalDate: null, createdAt: Date.now() }),
            },
          ]}
        />
      )}
      {menu === 'delete' && (
        <ScopeSheet
          title="繰り返しの予定の削除"
          danger
          onClose={() => setMenu(null)}
          onPick={(scope) => {
            actions.remove(event, item.startDate, scope)
            onClose()
          }}
        />
      )}
    </>
  )
}

/** Google から読み込んだ予定（見るだけ） */
export function GoogleDetailSheet({ item, calendarName, onClose }: { item: CalItem; calendarName: string; onClose: () => void }) {
  return (
    <Sheet title={item.title} subtitle="Google カレンダーの予定（見るだけ）" onClose={onClose}>
      <Line icon="clock">{dateRangeText(item)}</Line>
      <Line icon="calendar">{calendarName}</Line>
      <p className="mt-2 text-xs leading-relaxed text-stone-500">変えるときは Google カレンダーで直し、左上のメニューの「同期」を押してください。</p>
    </Sheet>
  )
}

/** カレンダーの追加・名前と色・削除 */
export function CalendarEditSheet({ calendar, onClose }: { calendar?: CalendarInfo; onClose: () => void }) {
  const { uid, calendars, events } = useData()
  const toast = useToast()
  const [name, setName] = useState(calendar?.name ?? '')
  const [color, setColor] = useState<EventColor>(calendar?.color ?? 'peacock')
  const [confirming, setConfirming] = useState(false)
  const builtin = calendar?.id === DEFAULT_CALENDAR_ID || calendar?.id === BIRTHDAY_CALENDAR_ID
  const mine = calendar ? events.filter((e) => e.calendarId === calendar.id) : []
  function save() {
    const now = Date.now()
    const own = calendars.filter((c) => c.id !== BIRTHDAY_CALENDAR_ID).map((c) => c.order)
    saveCalendar(uid, calendar ? { ...calendar, name: name.trim(), color } : { id: newCalendarId(uid), name: name.trim(), color, order: Math.max(0, ...own) + 1, createdAt: now })
    onClose()
  }
  return (
    <>
      <Sheet
        title={calendar ? 'カレンダーの設定' : '新しいカレンダーを作成'}
        onClose={onClose}
        footer={
          <Button className="w-full" disabled={!name.trim()} onClick={save}>
            保存
          </Button>
        }
      >
        <div className="space-y-5">
          <Field label="名前">
            <input autoFocus={!calendar} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="例：学校" />
          </Field>
          <div>
            <p className="mb-2.5 text-sm font-medium text-stone-700">色</p>
            <ColorDots value={color} onChange={(c) => c && setColor(c)} />
          </div>
          {calendar && !builtin && (
            <Button variant="danger" className="w-full" onClick={() => setConfirming(true)}>
              このカレンダーを削除
            </Button>
          )}
        </div>
      </Sheet>
      {confirming && calendar && (
        <MenuSheet
          title="このカレンダーを削除しますか？"
          subtitle={calendar.name}
          onClose={() => setConfirming(false)}
          options={[
            {
              label: mine.length ? `カレンダーと予定${mine.length}件を削除` : 'カレンダーを削除',
              hint: '元に戻せません',
              icon: 'trash',
              danger: true,
              onClick: () => {
                deleteCalendar(uid, calendar.id, mine.map((e) => e.id))
                toast(`カレンダー「${calendar.name}」を削除しました`)
                onClose()
              },
            },
          ]}
        />
      )}
    </>
  )
}
