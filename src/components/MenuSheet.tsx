import type { ReactNode } from 'react'
import { NoteIcon, type NoteIconName } from '../screens/notes/icons.tsx'
import { Sheet } from './Sheet.tsx'

export interface MenuOption {
  label: string
  icon?: NoteIconName
  /** 選んでいる印（並べ替えなど） */
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  hint?: string
  onClick: () => void
}

/** 選択肢を縦に並べたシート（v0.14〜、Google のアプリの「⋮」や並べ替え）。選ぶと閉じる */
export function MenuSheet({ title, subtitle, options, onClose, children }: { title: string; subtitle?: string; options: MenuOption[]; onClose: () => void; children?: ReactNode }) {
  return (
    <Sheet title={title} subtitle={subtitle} onClose={onClose}>
      <ul className="-mx-2">
        {options.map((o) => (
          <li key={o.label}>
            <button
              type="button"
              disabled={o.disabled}
              aria-pressed={o.checked}
              onClick={() => {
                onClose()
                o.onClick()
              }}
              className={`flex w-full items-center gap-3.5 px-3 py-3 text-left text-[15px] transition active:bg-stone-100 disabled:opacity-40 pc:hover:bg-stone-100 ${
                o.danger ? 'text-red-700' : o.checked ? 'font-semibold text-navy-700' : 'text-stone-800'
              }`}
            >
              {o.icon && <NoteIcon name={o.icon} className="h-5 w-5 shrink-0" />}
              <span className="min-w-0 flex-1">
                {o.label}
                {o.hint && <span className="mt-0.5 block text-xs font-normal text-stone-500">{o.hint}</span>}
              </span>
              {o.checked && <NoteIcon name="check" className="h-5 w-5 shrink-0" />}
            </button>
          </li>
        ))}
      </ul>
      {children}
    </Sheet>
  )
}
