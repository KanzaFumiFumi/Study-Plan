import { useEffect, useRef } from 'react'
import type { Note } from '../../domain/types.ts'
import { NoteCard } from './NoteCard.tsx'
import { useDragSort } from './useDragSort.ts'

/**
 * メモを石垣状に並べる（Keep のグリッド表示。v0.8〜）。列ごとに左から順に配る。view が 'list' なら1列。
 * reorder を渡すと、カードを（指は長押ししてから）ドラッグして並べ替えられる。onSwipe は横に払ったとき（v0.16〜）。
 */
export function NoteGrid({
  notes,
  view,
  columns,
  onOpen,
  selection,
  onTogglePin,
  reorder,
  onSwipe,
}: {
  notes: Note[]
  view: 'grid' | 'list'
  columns: number
  onOpen: (note: Note) => void
  selection?: { ids: ReadonlySet<string>; toggle: (id: string) => void }
  onTogglePin?: (note: Note) => void
  reorder?: (ids: string[]) => void
  onSwipe?: (note: Note) => void
}) {
  const ids = notes.map((n) => n.id)
  const { order, draggingId, begin } = useDragSort(ids, (next) => reorder?.(next), 'data-note-id')
  const byId = new Map(notes.map((n) => [n.id, n]))
  const sequence = reorder ? order : ids
  const count = view === 'list' ? 1 : Math.max(1, columns)
  const cols: Note[][] = Array.from({ length: count }, () => [])
  sequence.forEach((id, i) => {
    const note = byId.get(id)
    if (note) cols[i % count].push(note)
  })
  const selecting = !!selection && selection.ids.size > 0

  // 指で長押ししているあいだとドラッグ中は、画面が流れないようにする
  const rootRef = useRef<HTMLDivElement>(null)
  const armed = useRef(false)
  const draggingRef = useRef(false)
  draggingRef.current = draggingId !== null
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const stop = (e: TouchEvent) => {
      if (armed.current || draggingRef.current) e.preventDefault()
    }
    root.addEventListener('touchmove', stop, { passive: false })
    return () => root.removeEventListener('touchmove', stop)
  }, [])

  return (
    <div ref={rootRef} className={`flex items-start gap-3 ${view === 'list' ? 'pc:mx-auto pc:max-w-2xl' : ''}`}>
      {cols.map((col, ci) => (
        <div key={ci} className="flex min-w-0 flex-1 flex-col gap-3">
          {col.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              onOpen={() => onOpen(note)}
              selected={selection?.ids.has(note.id)}
              selecting={selecting}
              onSelect={selection ? () => selection.toggle(note.id) : undefined}
              onTogglePin={onTogglePin && !selecting ? () => onTogglePin(note) : undefined}
              dragging={draggingId === note.id}
              armed={armed}
              onDragStart={reorder ? () => begin(note.id) : undefined}
              onSwipe={onSwipe ? () => onSwipe(note) : undefined}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
