import type { Note } from '../../domain/types.ts'
import { NoteIcon } from './icons.tsx'
import { NoteCard } from './NoteCard.tsx'
import { useDragSort } from './useDragSort.ts'

/**
 * メモを石垣状に並べる（Keep のグリッド表示。v0.8〜）。列ごとに左から順に配る。view が 'list' なら1列。
 * reorder を渡すと、カードの右下につまみが出て、ドラッグで並べ替えられる。
 */
export function NoteGrid({
  notes,
  view,
  columns,
  onOpen,
  selection,
  onTogglePin,
  reorder,
}: {
  notes: Note[]
  view: 'grid' | 'list'
  columns: number
  onOpen: (note: Note) => void
  selection?: { ids: ReadonlySet<string>; toggle: (id: string) => void }
  onTogglePin?: (note: Note) => void
  reorder?: (ids: string[]) => void
}) {
  const ids = notes.map((n) => n.id)
  const { order, draggingId, handleProps } = useDragSort(ids, (next) => reorder?.(next), 'data-note-id')
  const byId = new Map(notes.map((n) => [n.id, n]))
  const sequence = reorder ? order : ids
  const count = view === 'list' ? 1 : Math.max(1, columns)
  const cols: Note[][] = Array.from({ length: count }, () => [])
  sequence.forEach((id, i) => {
    const note = byId.get(id)
    if (note) cols[i % count].push(note)
  })
  const selecting = !!selection && selection.ids.size > 0

  return (
    <div className={`flex items-start gap-3 ${view === 'list' ? 'pc:mx-auto pc:max-w-2xl' : ''}`}>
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
              handle={
                reorder ? (
                  <button
                    type="button"
                    {...handleProps(note.id, 'ドラッグして並べ替え')}
                    className="absolute right-1.5 bottom-1.5 flex h-8 w-8 items-center justify-center rounded-full is-circle bg-black/30 text-stone-600 ring-1 ring-stone-300/50"
                  >
                    <NoteIcon name="grip" className="h-4 w-4" />
                  </button>
                ) : undefined
              }
            />
          ))}
        </div>
      ))}
    </div>
  )
}
