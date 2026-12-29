import type { CalItem } from '../../domain/events.ts'
import { CheckBox } from '../../components/TaskCheck.tsx'
import { CircleCheck } from '../lists/TodoItem.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'

// カレンダーに出す帯・行（v0.15〜）。種類は形で見分ける：
// 試験・目標＝金の帯に ◆、予定＝選んだ色の帯（PC版の時刻つきは点）、Google＝枠だけに ◇、ToDo＝丸、学習・暗記＝四角。
// 予定のほかも、メニューで色を選ぶとその色の帯になる（v0.17〜）。印（◆◇○□）はそのままなので、同じ色にしても見分けられる。

/** 帯の前につける印 */
export function Mark({ item }: { item: CalItem }) {
  if (item.kind === 'exam') return <span aria-hidden>◆</span>
  if (item.kind === 'google') return <span aria-hidden>◇</span>
  if (item.kind === 'todo') return <span className={`mr-0.5 inline-block h-[7px] w-[7px] rounded-full is-circle align-[0.02em] ring-1 ring-current ${item.done ? 'bg-current' : ''}`} aria-hidden />
  if (item.kind === 'task' || item.kind === 'memorize') return <span className={`mr-0.5 inline-block h-[7px] w-[7px] align-[0.02em] ring-1 ring-current ${item.done ? 'bg-current' : ''}`} aria-hidden />
  return null
}

/** 帯の色（面と文字） */
export function barStyle(item: CalItem): { className: string; style?: { backgroundColor: string } } {
  if (item.kind === 'exam' && (item.color === null || item.color === 'gold')) return { className: 'bg-navy-400 font-semibold text-paper' }
  if (item.color) {
    return {
      className: `text-ink ${item.kind === 'exam' ? 'font-semibold' : ''} ${item.done ? 'line-through opacity-60' : ''}`,
      style: { backgroundColor: EVENT_COLOR_HEX[item.color].bg },
    }
  }
  if (item.kind === 'google') return { className: 'text-stone-700 ring-1 ring-inset ring-stone-300' }
  return { className: `bg-stone-100 text-stone-700 ${item.done ? 'line-through opacity-60' : ''}` }
}

/** 月・週の終日の欄の帯。dotted なら、時刻のある予定を「点・時刻・題名」で出す（PC版の月） */
export function ItemBar({ item, dotted = false, before = false, after = false, past = false }: { item: CalItem; dotted?: boolean; before?: boolean; after?: boolean; past?: boolean }) {
  const fade = past ? 'opacity-60' : ''
  if (dotted && item.startTime !== null && item.startDate === item.endDate && item.kind !== 'exam') {
    return (
      <span className={`num flex h-full items-center gap-1 truncate px-1 text-[11.5px] leading-none text-stone-700 ${item.done ? 'line-through' : ''} ${fade}`}>
        {item.kind === 'event' && item.color ? (
          <span className="h-2 w-2 shrink-0 rounded-full is-circle" style={{ backgroundColor: EVENT_COLOR_HEX[item.color].dot }} aria-hidden />
        ) : (
          <span className="shrink-0" style={{ color: item.color ? EVENT_COLOR_HEX[item.color].dot : undefined }}>
            <Mark item={item} />
          </span>
        )}
        <span className="shrink-0 text-stone-500">{item.startTime}</span>
        <span className="truncate">{item.title}</span>
      </span>
    )
  }
  const { className, style } = barStyle(item)
  return (
    <span className={`block h-full truncate px-1 text-[10px] leading-[15px] pc:text-[11.5px] pc:leading-[18px] ${className} ${fade}`} style={style}>
      {before && <span aria-hidden>‹</span>}
      <Mark item={item} />
      {item.title}
      {after && <span aria-hidden>›</span>}
    </span>
  )
}

/** 日・スケジュールの1行。ToDo と学習は、その場でチェックできる */
export function ItemRow({ item, time, onOpen, onCheck }: { item: CalItem; time?: string; onOpen: () => void; onCheck?: () => void }) {
  const { className, style } = barStyle(item)
  const checkable = item.kind === 'todo' || item.kind === 'task' || item.kind === 'memorize'
  return (
    <div className={`flex min-h-10 items-center ${className.replace('line-through opacity-60', '')}`} style={style}>
      {checkable && onCheck && (
        <span className="-my-1 -mr-1.5 shrink-0">
          {item.kind === 'todo' ? (
            <CircleCheck done={item.done} label={item.done ? `「${item.title}」を未完了に戻す` : `「${item.title}」を完了する`} onClick={onCheck} />
          ) : (
            <button type="button" onClick={onCheck} aria-label={`「${item.title}」を完了する`} className="flex h-11 w-11 items-center justify-center active:opacity-60">
              <CheckBox checked={false} />
            </button>
          )}
        </span>
      )}
      <button type="button" onClick={onOpen} className={`min-w-0 flex-1 py-2 pr-3 text-left ${checkable ? 'pl-1.5' : 'pl-3'}`}>
        <span className={`block truncate text-sm leading-snug ${item.done ? 'line-through opacity-60' : ''}`}>
          {!checkable && <Mark item={item} />}
          {item.title}
        </span>
        {time && <span className="num mt-0.5 block text-xs opacity-75">{time}</span>}
      </button>
    </div>
  )
}
