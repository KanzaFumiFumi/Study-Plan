import { useState } from 'react'
import { useData } from '../../data/store.tsx'
import { formatSyncedAt } from '../../domain/googleCalendar.ts'
import type { CalendarInfo } from '../../domain/types.ts'
import { useGoogleCalendarSync } from '../../hooks/useGoogleCalendar.ts'
import { useNav } from '../../hooks/useNav.ts'
import { NoteIcon, ToolButton } from '../notes/icons.tsx'
import { CalendarEditSheet } from './CalendarSheets.tsx'
import { EVENT_COLOR_HEX } from './eventStyle.ts'

/** 四角のチェックつきの1行。色は、そのカレンダーの色 */
function LayerRow({ label, color, checked, onToggle, onEdit }: { label: string; color: string; checked: boolean; onToggle: () => void; onEdit?: () => void }) {
  return (
    <div className="flex items-center">
      <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left text-sm text-stone-700 transition active:bg-stone-100 pc:hover:bg-stone-100">
        <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center text-paper ring-[1.5px] ring-inset" style={{ backgroundColor: checked ? color : 'transparent', ['--tw-ring-color' as string]: color }} aria-hidden>
          {checked && <NoteIcon name="check" className="h-3.5 w-3.5" />}
        </span>
        <span className="truncate">{label}</span>
      </button>
      {onEdit && <ToolButton icon="more" label={`「${label}」の設定`} onClick={onEdit} />}
    </div>
  )
}

const LAYERS = [
  { key: 'exam', label: '試験・目標', color: '#c5a059' },
  { key: 'todo', label: 'ToDo', color: '#8c8881' },
  { key: 'assignment', label: '課題', color: '#8c8881' },
  { key: 'cycle', label: '周回', color: '#8c8881' },
  { key: 'memorize', label: '暗記', color: '#8c8881' },
]

/** 左のメニュー（スマホ版は ≡ から）：自分のカレンダー・学習・Google の表示を切り替える */
export function CalendarLayers({ hidden, onChange }: { hidden: string[]; onChange: (hidden: string[]) => void }) {
  const { calendars } = useData()
  const nav = useNav()
  const google = useGoogleCalendarSync()
  const [editing, setEditing] = useState<{ calendar?: CalendarInfo } | null>(null)
  const toggle = (key: string) => onChange(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])
  const heading = 'mt-4 mb-1 flex items-center px-2 text-xs font-semibold tracking-wide text-stone-500'

  return (
    <div>
      <div className={heading}>
        <span className="flex-1">マイカレンダー</span>
        <ToolButton icon="plus" label="新しいカレンダーを作成" onClick={() => setEditing({})} />
      </div>
      {calendars.map((c) => (
        <LayerRow key={c.id} label={c.name} color={EVENT_COLOR_HEX[c.color].dot} checked={!hidden.includes(`cal:${c.id}`)} onToggle={() => toggle(`cal:${c.id}`)} onEdit={() => setEditing({ calendar: c })} />
      ))}
      <p className={heading}>やること・学習</p>
      {LAYERS.map((l) => (
        <LayerRow key={l.key} label={l.label} color={l.color} checked={!hidden.includes(l.key)} onToggle={() => toggle(l.key)} />
      ))}
      <p className={heading}>Google カレンダー</p>
      {google.cache ? (
        <>
          {google.cache.calendars.map((c) => (
            <LayerRow key={c.id} label={c.name} color="#8c8881" checked={c.shown} onToggle={() => google.setShown(c.id, !c.shown)} />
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
      {editing && <CalendarEditSheet calendar={editing.calendar} onClose={() => setEditing(null)} />}
    </div>
  )
}
