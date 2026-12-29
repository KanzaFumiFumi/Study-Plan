import { useData } from '../../data/store.tsx'
import { notesLinkedTo, pinnedForHome } from '../../domain/notes.ts'
import { useNav } from '../../hooks/useNav.ts'
import { SectionHeader } from '../../components/ui.tsx'
import { NoteIcon } from './icons.tsx'
import { NoteGrid } from './NoteGrid.tsx'
import { useNoteEditor } from './NoteEditorContext.tsx'

/** 教材・予定にひも付いたメモ（v0.8〜。教材の画面と、予定の編集の画面の下に出す）。その場で新しいメモも書ける */
export function LinkedNotes({ materialId, examId }: { materialId?: string; examId?: string }) {
  const { notes } = useData()
  const editor = useNoteEditor()
  const list = notesLinkedTo(notes, { materialId, examId })
  return (
    <section>
      <SectionHeader aside={list.length > 0 && `${list.length}件`}>メモ</SectionHeader>
      {list.length > 0 && (
        <div className="mb-3">
          <NoteGrid notes={list} view="grid" columns={2} onOpen={(n) => editor.open(n.id)} />
        </div>
      )}
      <button
        type="button"
        onClick={() => editor.create({ materialIds: materialId ? [materialId] : [], examIds: examId ? [examId] : [] })}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-300 py-2.5 text-sm font-medium text-stone-500 transition active:bg-stone-100 pc:hover:bg-stone-100 pc:hover:text-stone-700"
      >
        <NoteIcon name="plus" className="h-4 w-4" />
        {materialId ? 'この教材のメモを書く' : 'この試験・目標のメモを書く'}
      </button>
    </section>
  )
}

/** ホームに出すピン留めのメモ（v0.8〜、4件まで）。ピン留めがなければ何も出さない */
export function PinnedNotes() {
  const { notes } = useData()
  const editor = useNoteEditor()
  const nav = useNav()
  const list = pinnedForHome(notes, 4)
  if (list.length === 0) return null
  return (
    <section>
      <SectionHeader
        aside={
          <button type="button" onClick={() => nav('notes')} className="font-semibold text-navy-700 pc:hover:underline">
            メモへ
          </button>
        }
      >
        ピン留めしたメモ
      </SectionHeader>
      <NoteGrid notes={list} view="grid" columns={2} onOpen={(n) => editor.open(n.id)} />
    </section>
  )
}
