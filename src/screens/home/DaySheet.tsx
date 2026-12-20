import { useState, type ReactNode } from 'react'
import { saveChangeSet } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { viewTask } from '../../data/taskView.ts'
import { daysBetween, formatMonthDay, weekdayOf } from '../../domain/date.ts'
import { formatSyncRange, googleEventTime } from '../../domain/googleCalendar.ts'
import { rangeKey } from '../../domain/lookup.ts'
import { isRangeFinished, scheduleRanges, unscheduleTask } from '../../domain/memorize.ts'
import { tasksDueOn } from '../../domain/sort.ts'
import type { Exam, GoogleCalendarCache, GoogleEvent, ISODate, Task } from '../../domain/types.ts'
import { useGoogleEventsByDate } from '../../hooks/useGoogleCalendar.ts'
import { useToday } from '../../hooks/useToday.ts'
import { Sheet } from '../../components/Sheet.tsx'
import { CheckBox, useTaskActions } from '../../components/TaskCheck.tsx'
import { TaskBadge } from '../../components/TaskBadge.tsx'
import { useToast } from '../../components/Toast.tsx'
import { RangePicker } from '../../components/UnitPicker.tsx'
import { Button, PlusIcon } from '../../components/ui.tsx'

function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 px-1 text-[13px] font-bold tracking-[0.12em] text-stone-500">{title}</h3>
      {children}
    </section>
  )
}

/** その日のタスクの1行。四角で完了、行で完了のシート。暗記は × でその日から外せる */
function TaskLine({
  task,
  onCheck,
  onOpen,
  onRemove,
}: {
  task: Task
  onCheck: () => void
  onOpen: () => void
  onRemove?: () => void
}) {
  const data = useData()
  const view = viewTask(task, data)
  return (
    <li className="flex items-center">
      <button type="button" onClick={onCheck} aria-label={`「${view.heading}」を完了する`} className="py-3 pr-1.5 pl-3.5 active:opacity-60">
        <CheckBox checked={false} />
      </button>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 py-2.5 pr-2 pl-1.5 text-left">
        <TaskBadge task={task} unit={view.unit} />
        <span className="mt-0.5 block truncate text-sm font-medium">{view.heading}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`「${view.heading}」をこの日から外す`}
          className="mr-2 flex h-8 w-8 items-center justify-center rounded-full is-circle text-stone-400 transition active:bg-stone-100 pc:hover:bg-stone-100 pc:hover:text-stone-700"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </li>
  )
}

/** その日の Google カレンダーの予定（v0.12〜、見るだけ）。読み込んだ期間の外の日は、そう書く */
function GoogleEvents({ date, cache, events }: { date: ISODate; cache: GoogleCalendarCache; events: GoogleEvent[] }) {
  if (date < cache.rangeStart || date > cache.rangeEnd) {
    return (
      <p className="px-1 text-xs leading-relaxed text-stone-400">
        読み込んだ期間（{formatSyncRange(cache.rangeStart, cache.rangeEnd)}）の外の日です。
      </p>
    )
  }
  if (events.length === 0) return <p className="px-1 text-sm text-stone-400">なし</p>
  const names = new Map(cache.calendars.map((c) => [c.id, c.name]))
  // カレンダーを2つ以上表示しているときだけ、どのカレンダーの予定かを添える
  const several = cache.calendars.filter((c) => c.shown).length > 1
  return (
    <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200">
      {events.map((event) => (
        <li key={`${event.calendarId}|${event.id}`} className="flex items-baseline gap-3 px-4 py-3">
          <span className="num w-[5.75rem] shrink-0 text-xs text-stone-500">{googleEventTime(event, date)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{event.title}</span>
            {several && <span className="mt-0.5 block truncate text-[11px] text-stone-400">{names.get(event.calendarId)}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

interface DayProps {
  date: ISODate
  onOpenTask: (task: Task) => void
  onEditExam: (exam: Exam) => void
  onAddExam: (date: ISODate) => void
}

/**
 * 選んだ日の中身（v0.4〜。v0.11 でホームのシートとカレンダーの画面の両方で使うよう分けた）。
 * その日の予定・タスク・暗記を見て、暗記の範囲をその日に割り当てる（1つの範囲に、残りの周回数まで先の日を入れられる）。
 * body が中身、footer が「この日に割り当てる」ボタン（割り当てられないときは undefined）。
 */
function useDayDetail({ date, onOpenTask, onEditExam, onAddExam }: DayProps) {
  const data = useData()
  const { uid, exams, materials, ranges, openTasks, googleCalendar } = data
  const googleEvents = useGoogleEventsByDate().get(date) ?? []
  const today = useToday()
  const toast = useToast()
  const actions = useTaskActions(onOpenTask)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const hidden = new Set(materials.filter((m) => m.archived).map((m) => m.id))
  const dayExams = exams.filter((e) => e.date === date)
  const dayTasks = tasksDueOn(openTasks, date, hidden)
  const memorize = dayTasks.filter((t) => t.type === 'memorize')
  const others = dayTasks.filter((t) => t.type !== 'memorize')
  const isPast = date < today
  const hasMemorizeMaterials = materials.some((m) => m.kind === 'memorize' && !m.archived)
  const diff = daysBetween(today, date)
  const relative = diff === 0 ? '今日' : diff === 1 ? '明日' : diff === -1 ? '昨日' : diff > 0 ? `${diff}日後` : `${-diff}日前`

  function handleAssign() {
    const targets = ranges
      .filter((r) => selected.has(rangeKey({ materialId: r.materialId, rangeId: r.id })))
      .map((range) => ({ range, material: materials.find((m) => m.id === range.materialId)! }))
      .filter((t) => t.material)
    const { changes, created, already, full } = scheduleRanges({ targets, openTasks, date })
    saveChangeSet(uid, changes)
    const parts = [
      created && `${created}件を割り当てました`,
      already && `${already}件はすでにこの日にあります`,
      full && `${full}件は目標の周回数まで予定が入っています`,
    ].filter(Boolean)
    toast(parts.join('・') || '変更はありません')
    setSelected(new Set())
  }

  function handleUnassign(task: Task) {
    saveChangeSet(uid, unscheduleTask(task))
    toast('この日の暗記を外しました')
  }

  const listClass = 'divide-y divide-stone-200 overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200'
  const none = <p className="px-1 text-sm text-stone-400">なし</p>

  const footer =
    hasMemorizeMaterials && !isPast ? (
      <Button className="w-full" disabled={selected.size === 0} onClick={handleAssign}>
        {selected.size ? `この日に割り当てる（${selected.size}件）` : '割り当てる暗記の範囲を選んでください'}
      </Button>
    ) : undefined

  const body = (
      <div className="space-y-6">
        <SheetSection title="予定">
          {dayExams.length > 0 && (
            <ul className="mb-2 space-y-2">
              {dayExams.map((exam) => (
                <li key={exam.id}>
                  <button
                    type="button"
                    onClick={() => onEditExam(exam)}
                    className="flex w-full items-center gap-2.5 rounded-2xl bg-stone-100 px-4 py-3 text-left ring-1 ring-stone-200 transition active:scale-[0.99] pc:hover:bg-stone-200/70"
                  >
                    <span className="h-2 w-2 rotate-45 bg-navy-600" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-semibold">{exam.name}</span>
                    {exam.category && <span className="text-xs text-stone-400">{exam.category}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!isPast && (
            <button
              type="button"
              onClick={() => onAddExam(date)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-300 py-2.5 text-sm font-medium text-stone-500 transition active:bg-stone-100 pc:hover:bg-stone-100 pc:hover:text-stone-700"
            >
              <PlusIcon />
              この日に予定を追加
            </button>
          )}
          {isPast && dayExams.length === 0 && none}
        </SheetSection>

        {googleCalendar && (
          <SheetSection title="Google カレンダー">
            <GoogleEvents date={date} cache={googleCalendar} events={googleEvents} />
          </SheetSection>
        )}

        <SheetSection title="この日のタスク">
          {others.length === 0 ? (
            none
          ) : (
            <ul className={listClass}>
              {others.map((task) => (
                <TaskLine key={task.id} task={task} onCheck={() => actions.check(task)} onOpen={() => onOpenTask(task)} />
              ))}
            </ul>
          )}
        </SheetSection>

        <SheetSection title="この日の暗記">
          {memorize.length === 0 ? (
            none
          ) : (
            <ul className={listClass}>
              {memorize.map((task) => (
                <TaskLine
                  key={task.id}
                  task={task}
                  onCheck={() => actions.check(task)}
                  onOpen={() => onOpenTask(task)}
                  onRemove={() => handleUnassign(task)}
                />
              ))}
            </ul>
          )}
        </SheetSection>

        {hasMemorizeMaterials && !isPast && (
          <SheetSection title="暗記を割り当てる">
            <p className="mb-2.5 px-1 text-xs leading-relaxed text-stone-500">
              選んだ範囲を、この日にやる暗記にします。1つの範囲に、目標の周回数まで別の日を入れられます。
            </p>
            <RangePicker
              selected={selected}
              onChange={setSelected}
              filter={(range, material) => !isRangeFinished(range, material)}
            />
          </SheetSection>
        )}
        {isPast && <p className="px-1 text-xs text-stone-400">過ぎた日には暗記を割り当てられません。</p>}
        {!hasMemorizeMaterials && (
          <p className="px-1 text-xs text-stone-400">
            暗記系の教材（単語帳など）を本棚に登録すると、ここで日付に割り当てられます。
          </p>
        )}
      </div>
  )

  return { title: `${formatMonthDay(date)}(${weekdayOf(date)})`, relative, body, footer }
}

/** カレンダーで選んだ日（ホーム、v0.6〜）。下から出るシート */
export function DaySheet({ onClose, ...props }: DayProps & { onClose: () => void }) {
  const { title, relative, body, footer } = useDayDetail(props)
  return (
    <Sheet title={title} subtitle={relative} onClose={onClose} footer={footer}>
      {body}
    </Sheet>
  )
}

/** カレンダーの画面（v0.11〜）の、選んだ日の欄。シートと同じ中身をその場に出す */
export function DayPanel(props: DayProps) {
  const { title, relative, body, footer } = useDayDetail(props)
  return (
    <section aria-label={`${title}の内容`} className="rounded-3xl bg-surface p-4 ring-1 ring-stone-200 pc:p-5">
      <div className="mb-4 flex items-baseline gap-2 border-b-[3px] border-double border-stone-200 pb-3">
        <h2 className="num text-lg font-semibold tracking-wide">{title}</h2>
        <span className="text-xs text-stone-500">{relative}</span>
      </div>
      {body}
      {footer && <div className="mt-5">{footer}</div>}
    </section>
  )
}

