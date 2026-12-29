import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Chevron, PlusIcon } from '../../components/ui.tsx'
import { NoteIcon } from '../notes/icons.tsx'

// リストの画面の骨組み（v0.14〜、Google ToDo リストの配置）。ToDo と学習で共通。
// スマホ版：上にタブ、下に選んだリスト、右下に「＋」。PC版：左にリストの一覧、右にリストを横に並べる。

/** 上のタブ（横にスクロール）。選んだタブは金茶の下線 */
export function TabStrip({ tabs, current, onSelect, children }: { tabs: { key: string; label: ReactNode; name: string }[]; current: string; onSelect: (key: string) => void; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // 選んだタブが見えるところまで送る
  useEffect(() => {
    const strip = ref.current
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (strip && tab) strip.scrollTo({ left: tab.offsetLeft - strip.clientWidth / 2 + tab.clientWidth / 2 })
  }, [current, tabs.length])
  return (
    <div ref={ref} role="tablist" className="relative -mx-4 mb-4 flex overflow-x-auto border-b border-stone-200 px-2 [scrollbar-width:none]">
      {tabs.map((t) => {
        const active = t.key === current
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={t.name}
            onClick={() => onSelect(t.key)}
            className={`relative flex h-11 shrink-0 items-center px-3.5 text-sm whitespace-nowrap transition ${active ? 'font-semibold text-navy-700' : 'text-stone-600'}`}
          >
            {t.label}
            {active && <span className="absolute inset-x-2 bottom-0 h-[3px] bg-navy-600" aria-hidden />}
          </button>
        )
      })}
      {children}
    </div>
  )
}

/** 1つのリスト（見出しと中身のカード） */
export function ListPanel({ title, count, actions, children, listId, sortable }: { title: string; count?: number; actions?: ReactNode; children: ReactNode; listId?: string; sortable?: boolean }) {
  return (
    <section
      aria-label={title}
      data-todo-list={listId}
      data-sortable={sortable}
      className="bg-surface ring-1 ring-stone-200 pc:w-[20rem] pc:shrink-0"
    >
      <header className="flex min-h-13 items-center gap-1 py-1 pr-1.5 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-wide">
          {title}
          {count !== undefined && <span className="num ml-2 text-xs font-normal text-stone-500">{count}</span>}
        </h2>
        {actions}
      </header>
      {children}
    </section>
  )
}

/** 「完了（3 件）」。押すと開く */
export function DoneSection({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (count === 0) return null
  return (
    <div className="border-t border-stone-200">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-stone-600 pc:hover:bg-stone-100">
        <Chevron direction={open ? 'down' : 'right'} className="h-4 w-4" />
        <span className="num">完了（{count} 件）</span>
      </button>
      {open && <ul className="pb-2">{children}</ul>}
    </div>
  )
}

export function EmptyList({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <NoteIcon name="check" className="mb-3 h-10 w-10 text-stone-300" />
      <p className="text-sm font-semibold text-stone-700">{title}</p>
      {children && <p className="mt-1 text-xs leading-relaxed text-stone-500">{children}</p>}
    </div>
  )
}

/** 右下の「＋」 */
export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-30 flex h-14 w-14 items-center justify-center rounded-full is-circle bg-navy-400 text-paper shadow-[0_8px_24px_rgba(0,0,0,0.5)] transition active:scale-90 motion-safe:animate-pop"
    >
      <PlusIcon className="h-6 w-6" />
    </button>
  )
}

/** PC版の左の欄の1行。checked があれば、そのリストを右に並べるかのチェック */
export function SideRow({ label, icon, active = false, checked, count, onClick }: { label: string; icon?: Parameters<typeof NoteIcon>[0]['name']; active?: boolean; checked?: boolean; count?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={checked ?? active}
      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition ${active ? 'bg-navy-100 font-semibold text-ink' : 'text-stone-600 hover:bg-stone-100 hover:text-ink'}`}
    >
      {icon && <NoteIcon name={icon} className="h-[18px] w-[18px] shrink-0" />}
      {checked !== undefined && (
        <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center ${checked ? 'bg-navy-400 text-paper' : 'ring-[1.5px] ring-stone-400 ring-inset'}`} aria-hidden>
          {checked && <NoteIcon name="check" className="h-3.5 w-3.5" />}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!!count && <span className="num text-xs text-stone-500">{count}</span>}
    </button>
  )
}

/** 端末ごとに覚えておく、選んだタブ・右に並べないリストなど */
export function usePersisted<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved === null ? initial : (JSON.parse(saved) as T)
    } catch {
      return initial
    }
  })
  return [
    value,
    (next) => {
      setValue(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // 覚えられなくても、今の表示は変わる
      }
    },
  ]
}
