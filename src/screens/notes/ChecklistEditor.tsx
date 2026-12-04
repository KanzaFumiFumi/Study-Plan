import { useEffect, useRef, useState } from 'react'
import { sortChecklist } from '../../domain/notes.ts'
import type { ChecklistItem } from '../../domain/types.ts'
import { NoteIcon } from './icons.tsx'
import { useDragSort } from './useDragSort.ts'

function Box({ checked }: { checked: boolean }) {
  return (
    <span
      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] ${
        checked ? 'bg-stone-500 text-paper' : 'ring-[1.5px] ring-stone-400'
      }`}
      aria-hidden
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3}>
          <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

/**
 * チェックリストのメモ（v0.8〜、Keep と同じ動き）。
 * - Enter で次の項目、空の項目で Backspace なら消す、Tab／Shift+Tab で1段下げる・戻す（スマホは行の「→」ボタン）
 * - つまみのドラッグで並べ替え。チェックした項目は「チェック済み」として下にまとまる
 */
export function ChecklistEditor({
  items,
  onChange,
  makeId,
  readOnly = false,
}: {
  items: ChecklistItem[]
  onChange: (items: ChecklistItem[]) => void
  makeId: () => string
  readOnly?: boolean
}) {
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const [focusId, setFocusId] = useState<string | null>(null)
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const [showChecked, setShowChecked] = useState(true)
  const { unchecked, checked } = sortChecklist(items)

  useEffect(() => {
    if (!pendingFocus) return
    inputs.current.get(pendingFocus)?.focus()
    setPendingFocus(null)
  }, [pendingFocus, items])

  // 並べ替えはチェックしていない項目の中だけ（チェック済みは下にまとめる）
  const { order, draggingId, handleProps } = useDragSort(
    unchecked.map((i) => i.id),
    (ids) => {
      const byId = new Map(items.map((i) => [i.id, i]))
      onChange([...ids.map((id) => byId.get(id)!), ...checked])
    },
  )
  const byId = new Map(items.map((i) => [i.id, i]))
  const visibleUnchecked = order.map((id) => byId.get(id)).filter((i): i is ChecklistItem => !!i)

  const update = (id: string, patch: Partial<ChecklistItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  function insertAfter(id: string | null) {
    const item: ChecklistItem = { id: makeId(), text: '', checked: false, indent: id ? (byId.get(id)?.indent ?? false) : false }
    const next = [...items]
    const at = id ? next.findIndex((i) => i.id === id) + 1 : next.filter((i) => !i.checked).length
    next.splice(at, 0, item)
    onChange(next)
    setPendingFocus(item.id)
  }

  function remove(id: string, focusPrevious: boolean) {
    const list = visibleUnchecked
    const index = list.findIndex((i) => i.id === id)
    onChange(items.filter((i) => i.id !== id))
    if (focusPrevious && index > 0) setPendingFocus(list[index - 1].id)
  }

  const renderRow = (item: ChecklistItem, inChecked: boolean) => (
    <li
      key={item.id}
      data-sort-id={inChecked ? undefined : item.id}
      className={`group flex items-center gap-1.5 rounded-lg ${item.indent ? 'pl-7' : ''} ${draggingId === item.id ? 'bg-black/20' : ''}`}
    >
      {!readOnly && !inChecked ? (
        <button
          type="button"
          {...handleProps(item.id, 'ドラッグして並べ替え')}
          className="flex h-8 w-5 shrink-0 items-center justify-center text-stone-400 opacity-60 group-focus-within:opacity-100 pc:opacity-0 pc:group-hover:opacity-100"
        >
          <NoteIcon name="grip" className="h-4 w-4" />
        </button>
      ) : (
        <span className="w-5 shrink-0" />
      )}
      <button
        type="button"
        disabled={readOnly}
        onClick={() => update(item.id, { checked: !item.checked })}
        aria-label={item.checked ? `「${item.text}」のチェックを外す` : `「${item.text}」をチェック`}
        className="flex h-8 w-7 shrink-0 items-center justify-center"
      >
        <Box checked={item.checked} />
      </button>
      <input
        ref={(el) => {
          if (el) inputs.current.set(item.id, el)
          else inputs.current.delete(item.id)
        }}
        value={item.text}
        readOnly={readOnly}
        aria-label="リストの項目"
        onFocus={() => setFocusId(item.id)}
        onBlur={() => setFocusId((cur) => (cur === item.id ? null : cur))}
        onChange={(e) => update(item.id, { text: e.target.value })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') {
            e.preventDefault()
            insertAfter(item.id)
          } else if (e.key === 'Backspace' && item.text === '') {
            e.preventDefault()
            remove(item.id, true)
          } else if (e.key === 'Tab') {
            e.preventDefault()
            update(item.id, { indent: !e.shiftKey })
          }
        }}
        className={`min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none ${item.checked ? 'text-stone-500 line-through' : 'text-ink'}`}
      />
      {!readOnly && (
        <span className={`flex shrink-0 items-center ${focusId === item.id ? 'opacity-100' : 'opacity-0 pc:group-hover:opacity-100'}`}>
          {!inChecked && (
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => update(item.id, { indent: !item.indent })}
              aria-label={item.indent ? '下げを戻す' : '1段下げる'}
              title={item.indent ? '下げを戻す' : '1段下げる'}
              className="flex h-8 w-8 items-center justify-center rounded-full is-circle text-stone-500 pc:hover:bg-black/20"
            >
              <NoteIcon name={item.indent ? 'outdent' : 'indent'} className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => remove(item.id, false)}
            aria-label="項目を消す"
            title="項目を消す"
            className="flex h-8 w-8 items-center justify-center rounded-full is-circle text-stone-500 pc:hover:bg-black/20"
          >
            <NoteIcon name="close" className="h-4 w-4" />
          </button>
        </span>
      )}
    </li>
  )

  return (
    <div>
      <ul className="space-y-0.5">{visibleUnchecked.map((item) => renderRow(item, false))}</ul>
      {!readOnly && (
        <button
          type="button"
          onClick={() => insertAfter(null)}
          className="mt-1 flex items-center gap-2.5 rounded-lg py-1.5 pr-3 pl-6 text-[15px] text-stone-500 transition pc:hover:text-stone-700"
        >
          <NoteIcon name="plus" className="h-4 w-4" />
          リスト アイテム
        </button>
      )}
      {checked.length > 0 && (
        <div className="mt-3 border-t border-stone-300/40 pt-2">
          <button
            type="button"
            onClick={() => setShowChecked(!showChecked)}
            aria-expanded={showChecked}
            className="flex items-center gap-1.5 py-1 pl-1 text-sm text-stone-500"
          >
            <svg viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${showChecked ? '' : '-rotate-90'}`} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            チェック済みの項目 {checked.length}件
          </button>
          {showChecked && <ul className="mt-1 space-y-0.5">{checked.map((item) => renderRow(item, true))}</ul>}
        </div>
      )}
    </div>
  )
}
