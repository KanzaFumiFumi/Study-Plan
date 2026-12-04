import { useRef, useState } from 'react'
import { newNoteDocId } from '../data/commands.ts'
import { useData } from '../data/store.tsx'
import { filterNotes, notesIn } from '../domain/notes.ts'
import { useIsPc } from '../hooks/useLayout.ts'
import { EmptyState, ScreenTitle } from '../components/ui.tsx'
import { NoteIcon, ToolButton } from './notes/icons.tsx'
import { NoteBrowser } from './notes/NoteBrowser.tsx'
import { useNoteEditor } from './notes/NoteEditorContext.tsx'
import { LabelManagerSheet } from './notes/NotePickers.tsx'

// メモ（v0.8〜、Google Keep のようなメモ）。アーカイブとゴミ箱は、アプリの「アーカイブ」の画面にある。

const DISPLAY_KEY = 'studyplan.notes.display'

function loadDisplay(): 'grid' | 'list' {
  try {
    return localStorage.getItem(DISPLAY_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

export function NotesScreen() {
  const { uid, notes, noteLabels } = useData()
  const editor = useNoteEditor()
  const pc = useIsPc()
  const [query, setQuery] = useState('')
  const [labelId, setLabelId] = useState<string | null>(null)
  const [display, setDisplay] = useState(loadDisplay)
  const [reorder, setReorder] = useState(false)
  const [managing, setManaging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const searching = query.trim() !== ''
  // 検索するときは、アーカイブしたメモも探す（Keep と同じ。ゴミ箱は除く）
  const pool = searching ? [...notesIn(notes, 'active'), ...notesIn(notes, 'archived')] : notesIn(notes, 'active')
  const shown = filterNotes(pool, { labelId, query, labels: noteLabels })
  const activeLabel = noteLabels.find((l) => l.id === labelId)
  const newInit = () => ({ labelIds: labelId ? [labelId] : [] })

  function toggleDisplay() {
    const next = display === 'grid' ? 'list' : 'grid'
    setDisplay(next)
    try {
      localStorage.setItem(DISPLAY_KEY, next)
    } catch {
      // 覚えられなくても切り替えはできる
    }
  }

  const chip = (active: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap ring-1 transition active:scale-95 ${
      active ? 'bg-navy-100 font-semibold text-ink ring-navy-500' : 'text-stone-600 ring-stone-300 pc:hover:bg-stone-100'
    }`

  return (
    <>
      <ScreenTitle
        eyebrow={`メモ ${notesIn(notes, 'active').length}件`}
        action={
          <>
            <ToolButton icon={display === 'grid' ? 'list' : 'grid'} label={display === 'grid' ? 'リスト表示' : 'グリッド表示'} onClick={toggleDisplay} />
            <ToolButton icon="grip" label={reorder ? '並べ替えを終える' : '並べ替え'} active={reorder} onClick={() => setReorder(!reorder)} />
          </>
        }
      >
        メモ
      </ScreenTitle>

      {/* 検索 */}
      <label className="mb-3 flex items-center gap-2 rounded-full bg-stone-100 px-4 ring-1 ring-stone-200/70 focus-within:ring-2 focus-within:ring-navy-500">
        <NoteIcon name="search" className="h-[18px] w-[18px] shrink-0 text-stone-500" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="メモを検索"
          aria-label="メモを検索"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-ink outline-none placeholder:text-stone-400"
        />
        {searching && (
          <button type="button" onClick={() => setQuery('')} aria-label="検索を消す" className="text-stone-500">
            <NoteIcon name="close" className="h-4 w-4" />
          </button>
        )}
      </label>

      {/* ラベルで絞り込む */}
      <div className="thin-scroll -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 pc:mx-0 pc:flex-wrap pc:overflow-visible pc:px-0">
        <button type="button" onClick={() => setLabelId(null)} aria-pressed={!labelId} className={chip(!labelId)}>
          すべて
        </button>
        {noteLabels.map((l) => (
          <button key={l.id} type="button" onClick={() => setLabelId(l.id === labelId ? null : l.id)} aria-pressed={l.id === labelId} className={chip(l.id === labelId)}>
            {l.name}
          </button>
        ))}
        <button type="button" onClick={() => setManaging(true)} className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm whitespace-nowrap text-stone-500 transition pc:hover:text-stone-700">
          <NoteIcon name="edit" className="h-4 w-4" />
          ラベルを編集
        </button>
      </div>

      {/* メモを書き始める（Keep の「メモを入力…」） */}
      {!searching && (
        <div className="mb-7 flex items-center gap-0.5 rounded-2xl bg-surface py-1.5 pr-1.5 pl-4 ring-1 ring-stone-200/70 pc:mx-auto pc:max-w-xl">
          <button type="button" onClick={() => editor.create(newInit())} className="min-w-0 flex-1 py-2 text-left text-[15px] text-stone-400">
            メモを入力…
          </button>
          <ToolButton
            icon="checkbox"
            label="新しいリスト"
            onClick={() => editor.create({ ...newInit(), kind: 'checklist', items: [{ id: newNoteDocId(uid), text: '', checked: false, indent: false }] })}
          />
          <ToolButton icon="brush" label="手書きで新しいメモ" onClick={() => editor.create(newInit(), { startWith: 'drawing' })} />
          <ToolButton icon="image" label="画像で新しいメモ" onClick={() => fileRef.current?.click()} />
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              if (files.length) editor.create(newInit(), { files })
            }}
          />
        </div>
      )}

      {shown.length === 0 ? (
        <div className="flex flex-col items-center py-14 text-center text-stone-500">
          <NoteIcon name={searching ? 'search' : 'bulb'} className="mb-4 h-16 w-16 text-stone-300" />
          {searching ? (
            <p className="text-sm">「{query.trim()}」に一致するメモはありません</p>
          ) : activeLabel ? (
            <p className="text-sm">ラベル「{activeLabel.name}」のメモはまだありません</p>
          ) : (
            <EmptyState>追加したメモはここに表示されます</EmptyState>
          )}
        </div>
      ) : (
        <NoteBrowser notes={shown} view="active" display={display} columns={pc ? 4 : 2} reorderable={reorder && !searching} />
      )}

      {managing && <LabelManagerSheet onClose={() => setManaging(false)} />}
    </>
  )
}
