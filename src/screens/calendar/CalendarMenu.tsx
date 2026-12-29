import { useState } from 'react'
import { saveCalendarColors } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { setCalendarColor } from '../../domain/events.ts'
import { formatSyncedAt } from '../../domain/googleCalendar.ts'
import type { CalendarColors, CalendarInfo, CalendarLayerKey, EventColor } from '../../domain/types.ts'
import { useGoogleCalendarSync } from '../../hooks/useGoogleCalendar.ts'
import { useNav } from '../../hooks/useNav.ts'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { CalendarEditSheet } from './CalendarSheets.tsx'
import { ColorDots } from './EventForm.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'

/** 四角のチェックつきの1行。色は、そのカレンダーの色 */
function LayerRow({ label, color, checked, onToggle, onEdit, onColor }: { label: string; color: EventColor; checked: boolean; onToggle: () => void; onEdit?: () => void; onColor?: () => void }) {
  const hex = EVENT_COLOR_HEX[color].dot
  return (
    <div className="flex items-center">
      <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left text-sm text-stone-700 transition active:bg-stone-100 pc:hover:bg-stone-100">
        <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center text-paper ring-[1.5px] ring-inset" style={{ backgroundColor: checked ? hex : 'transparent', ['--tw-ring-color' as string]: hex }} aria-hidden>
          {checked && <NoteIcon name="check" className="h-3.5 w-3.5" />}
        </span>
        <span className="truncate">{label}</span>
      </button>
      {onEdit && <ToolButton icon="more" label={`「${label}」の設定`} onClick={onEdit} />}
      {onColor && <ToolButton icon="palette" label={`「${label}」の色`} onClick={onColor} />}
    </div>
  )
}

const LAYERS: { key: CalendarLayerKey; label: string }[] = [
  { key: 'exam', label: '試験・目標' },
  { key: 'todo', label: 'ToDo' },
  { key: 'assignment', label: '課題' },
  { key: 'cycle', label: '周回' },
  { key: 'memorize', label: '暗記' },
]
/** 色を選んでいないときの色（試験・目標は金茶、ほかは目立たない灰） */
const plainColor = (key?: CalendarLayerKey): EventColor => (key === 'exam' ? 'gold' : 'graphite')

/** 色を選ぶシートの1つ分。選んだそばから保存する */
interface ColorTarget {
  group: keyof CalendarColors
  key: string
  label: string
  /** 選んでいないときの色と、その呼び名 */
  fallback: EventColor
  defaultLabel: string
}

function ColorSheet({ title, targets, onClose }: { title: string; targets: ColorTarget[]; onClose: () => void }) {
  const { uid, calendarColors } = useData()
  return (
    <Sheet title={title} subtitle="カレンダーでの色" onClose={onClose}>
      <div className="space-y-6">
        {targets.map((t) => (
          <div key={`${t.group}-${t.key}`}>
            {targets.length > 1 && <p className="mb-2 truncate text-sm font-medium text-stone-700">{t.label}</p>}
            <ColorDots
              allowDefault
              fallback={t.fallback}
              defaultLabel={t.defaultLabel}
              value={(calendarColors[t.group] as Record<string, EventColor>)[t.key] ?? null}
              onChange={(color) => saveCalendarColors(uid, setCalendarColor(calendarColors, t.group, t.key, color))}
            />
          </div>
        ))}
      </div>
    </Sheet>
  )
}

/** 左のメニュー（スマホ版は ≡ から）：自分のカレンダー・学習・Google の表示を切り替える */
export function CalendarLayers({ hidden, onChange }: { hidden: string[]; onChange: (hidden: string[]) => void }) {
  const { calendars, calendarColors, todoLists } = useData()
  const nav = useNav()
  const google = useGoogleCalendarSync()
  const [editing, setEditing] = useState<{ calendar?: CalendarInfo } | null>(null)
  const [coloring, setColoring] = useState<{ title: string; targets: ColorTarget[] } | null>(null)

  function colorLayer(key: CalendarLayerKey, label: string) {
    const whole: ColorTarget = { group: 'layers', key, label: key === 'todo' ? 'ToDo 全体' : label, fallback: plainColor(key), defaultLabel: '元の色' }
    // ToDo は、リストごとにも変えられる（選んでいないリストは全体の色）
    const lists: ColorTarget[] = key === 'todo' ? todoLists.map((l) => ({ group: 'lists', key: l.id, label: l.name, fallback: calendarColors.layers.todo ?? plainColor(), defaultLabel: '全体と同じ' })) : []
    setColoring({ title: label, targets: [whole, ...lists] })
  }
  const toggle = (key: string) => onChange(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])
  const heading = 'mt-4 mb-1 flex items-center px-2 text-xs font-semibold tracking-wide text-stone-500'

  return (
    <div>
      <div className={heading}>
        <span className="flex-1">マイカレンダー</span>
        <ToolButton icon="plus" label="新しいカレンダーを作成" onClick={() => setEditing({})} />
      </div>
      {calendars.map((c) => (
        <LayerRow key={c.id} label={c.name} color={c.color} checked={!hidden.includes(`cal:${c.id}`)} onToggle={() => toggle(`cal:${c.id}`)} onEdit={() => setEditing({ calendar: c })} />
      ))}
      <p className={heading}>やること・学習</p>
      {LAYERS.map((l) => (
        <LayerRow key={l.key} label={l.label} color={calendarColors.layers[l.key] ?? plainColor(l.key)} checked={!hidden.includes(l.key)} onToggle={() => toggle(l.key)} onColor={() => colorLayer(l.key, l.label)} />
      ))}
      <p className={heading}>Google カレンダー</p>
      {google.cache ? (
        <>
          {google.cache.calendars.map((c) => (
            <LayerRow
              key={c.id}
              label={c.name}
              color={calendarColors.google[c.id] ?? plainColor()}
              checked={c.shown}
              onToggle={() => google.setShown(c.id, !c.shown)}
              onColor={() => setColoring({ title: c.name, targets: [{ group: 'google', key: c.id, label: c.name, fallback: plainColor(), defaultLabel: '元の色' }] })}
            />
          ))}
          <div className="flex items-center gap-2 px-2 pt-1.5 text-xs text-stone-500">
            <span className="num min-w-0 flex-1">{formatSyncedAt(google.cache.syncedAt)} に同期</span>
            <button type="button" onClick={() => void google.sync()} disabled={google.syncing} className="shrink-0 px-3 py-1 font-semibold text-stone-600 ring-1 ring-stone-300 transition active:scale-95 disabled:opacity-50 pc:hover:bg-stone-100">
              {google.syncing ? '同期中…' : '同期'}
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => nav('settings')} className="px-2 py-1.5 text-left text-sm text-navy-700 underline-offset-4 active:underline pc:hover:underline">
          設定でつなぐ
        </button>
      )}
      {coloring && <ColorSheet {...coloring} onClose={() => setColoring(null)} />}
      {editing && <CalendarEditSheet calendar={editing.calendar} onClose={() => setEditing(null)} />}
    </div>
  )
}
