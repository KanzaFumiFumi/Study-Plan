import { createContext, useContext, useState, type ReactNode } from 'react'
import { newNoteDocId } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import type { Note } from '../../domain/types.ts'
import { NoteEditor } from './NoteEditor.tsx'

interface NoteEditorApi {
  /** 保存済みのメモを開く */
  open: (noteId: string) => void
  /** 新しいメモを書き始める（init で種類・ひも付けなどを決めておける） */
  create: (init?: Partial<Note>, options?: { startWith?: 'drawing' | 'audio'; files?: File[] }) => void
}

const NoteEditorContext = createContext<NoteEditorApi | null>(null)

export function useNoteEditor(): NoteEditorApi {
  const api = useContext(NoteEditorContext)
  if (!api) throw new Error('NoteEditorProvider の外で useNoteEditor が呼ばれました')
  return api
}

/**
 * メモの編集画面をどこからでも開けるようにする（v0.8〜。メモ・ホーム・本棚・予定・アーカイブから）。
 * 編集画面は1つだけで、Shell の中に置く。
 */
export function NoteEditorProvider({ children }: { children: ReactNode }) {
  const { uid, notes } = useData()
  const [state, setState] = useState<{
    note: Note
    isNew: boolean
    startWith?: 'drawing' | 'audio'
    files?: File[]
    key: number
  } | null>(null)

  const api: NoteEditorApi = {
    open(noteId) {
      const note = notes.find((n) => n.id === noteId)
      if (note) setState({ note, isNew: false, key: Date.now() })
    },
    create(init = {}, options = {}) {
      const now = Date.now()
      const note: Note = {
        id: newNoteDocId(uid),
        kind: 'text',
        title: '',
        html: '',
        text: '',
        items: [],
        color: 'default',
        background: 'none',
        pinned: false,
        archived: false,
        trashedAt: null,
        labelIds: [],
        materialIds: [],
        examIds: [],
        attachments: [],
        order: -now,
        createdAt: now,
        updatedAt: now,
        ...init,
      }
      setState({ note, isNew: true, startWith: options.startWith, files: options.files, key: now })
    },
  }

  return (
    <NoteEditorContext.Provider value={api}>
      {children}
      {state && (
        <NoteEditor
          key={state.key}
          initial={state.note}
          isNew={state.isNew}
          startWith={state.startWith}
          startFiles={state.files}
          onClose={() => setState(null)}
        />
      )}
    </NoteEditorContext.Provider>
  )
}
