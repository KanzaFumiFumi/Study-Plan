import { useState } from 'react'
import { copyNote, deleteNotesForever, patchNotes } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { reorderNotes, splitPinned, type NoteView } from '../../domain/notes.ts'
import { NOTE_COLORS, type Note } from '../../domain/types.ts'
import { useToast } from '../../components/Toast.tsx'
import { SectionHeader } from '../../components/ui.tsx'
import { ToolButton } from './icons.tsx'
import { NoteGrid } from './NoteGrid.tsx'
import { useNoteEditor } from './NoteEditorContext.tsx'
import { LabelPickerSheet } from './NotePickers.tsx'
import { NOTE_COLOR_HEX } from './noteStyle.ts'

/**
 * メモの一覧（v0.8〜。メモの画面と、アーカイブの画面のアーカイブ・ゴミ箱で共通）。
 * - タップで開く。長押し（PC はカードの左上の丸）で選び、まとめて固定・色・ラベル・アーカイブ・削除
 * - ふだんの場所では、ピン留めを「固定済み」として上にまとめる
 * - reorderable なら、カードをドラッグして並べ替える（検索中は並べ替えない）。指で横に払うとアーカイブ（v0.16〜）
 */
export function NoteBrowser({
  notes,
  view,
  display,
  columns,
  reorderable = false,
}: {
  notes: Note[]
  view: NoteView
  display: 'grid' | 'list'
  columns: number
  reorderable?: boolean
}) {
  const { uid } = useData()
  const editor = useNoteEditor()
  const toast = useToast()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [palette, setPalette] = useState(false)
  const [labeling, setLabeling] = useState(false)
  const chosen = notes.filter((n) => selected.has(n.id))
  const selection = {
    ids: selected,
    toggle: (id: string) =>
      setSelected((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      }),
  }
  const clear = () => {
    setSelected(new Set())
    setPalette(false)
  }

  /** いくつかのメモをまとめて変え、お知らせに「元に戻す」を出す */
  const patchList = (list: Note[], patch: Partial<Note>, message: string) => {
    const keys = Object.keys(patch) as (keyof Note)[]
    patchNotes(
      uid,
      list.map((n) => ({ id: n.id, patch })),
    )
    const before = list.map((n) => ({ id: n.id, patch: Object.fromEntries(keys.map((k) => [k, n[k]])) as Partial<Note> }))
    toast(message, 'info', { label: '元に戻す', onClick: () => patchNotes(uid, before) })
  }
  const patchAll = (patch: Partial<Note>, message: string) => {
    patchList(chosen, patch, message)
    clear()
  }

  function reorder(section: Note[], ids: string[]) {
    const updates = reorderNotes(section, ids)
    if (updates.length) patchNotes(uid, updates.map((u) => ({ id: u.id, patch: { order: u.order } })))
  }

  const allPinned = chosen.length > 0 && chosen.every((n) => n.pinned)
  const grid = (list: Note[]) => (
    <NoteGrid
      notes={list}
      view={display}
      columns={columns}
      onOpen={(n) => editor.open(n.id)}
      selection={selection}
      onTogglePin={view === 'trash' ? undefined : (n) => patchNotes(uid, [{ id: n.id, patch: { pinned: !n.pinned, ...(n.archived ? { archived: false } : {}) } }])}
      reorder={reorderable ? (ids) => reorder(list, ids) : undefined}
      onSwipe={view === 'active' ? (n) => patchList([n], { archived: true, pinned: false }, 'メモをアーカイブしました') : undefined}
    />
  )
  const { pinned, others } = view === 'active' ? splitPinned(notes) : { pinned: [], others: notes }

  return (
    <>
      {selected.size > 0 && (
        <div className="fixed inset-x-0 top-0 z-30 border-b border-stone-200 bg-raised/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl motion-safe:animate-fade-in pc:left-60">
          <div className="mx-auto flex max-w-6xl items-center gap-0.5 px-3 py-2">
            <ToolButton icon="close" label="選択をやめる" onClick={clear} />
            <span className="num mr-auto px-2 text-sm font-semibold">{selected.size}件を選択</span>
            {view === 'trash' ? (
              <>
                <ToolButton icon="restore" label="復元" onClick={() => patchAll({ trashedAt: null }, 'メモを復元しました')} />
                <ToolButton
                  icon="trash"
                  label="完全に削除"
                  onClick={() => {
                    if (!window.confirm(`${chosen.length}件のメモを完全に削除しますか？\n元に戻せません。`)) return
                    deleteNotesForever(uid, chosen)
                    toast('メモを完全に削除しました')
                    clear()
                  }}
                />
              </>
            ) : (
              <>
                <ToolButton
                  icon="pin"
                  label={allPinned ? '固定を解除' : '固定する'}
                  filled={allPinned}
                  onClick={() => patchAll(allPinned ? { pinned: false } : { pinned: true, archived: false }, allPinned ? '固定を解除しました' : '固定しました')}
                />
                <ToolButton icon="palette" label="色" active={palette} onClick={() => setPalette(!palette)} />
                <ToolButton icon="tag" label="ラベル" onClick={() => setLabeling(true)} />
                {view === 'active' ? (
                  <ToolButton icon="archive" label="アーカイブ" onClick={() => patchAll({ archived: true, pinned: false }, 'メモをアーカイブしました')} />
                ) : (
                  <ToolButton icon="unarchive" label="アーカイブから戻す" onClick={() => patchAll({ archived: false }, 'メモをアーカイブから戻しました')} />
                )}
                <ToolButton
                  icon="copy"
                  label="コピーを作成"
                  onClick={async () => {
                    const list = chosen
                    clear()
                    const now = Date.now()
                    await Promise.all(list.map((n, i) => copyNote(uid, n, now + i)))
                    toast(`${list.length}件のコピーを作成しました`)
                  }}
                />
                <ToolButton icon="trash" label="削除（ゴミ箱へ）" onClick={() => patchAll({ trashedAt: Date.now(), pinned: false }, 'メモをゴミ箱に移動しました')} />
              </>
            )}
          </div>
          {palette && (
            <div className="mx-auto flex max-w-6xl flex-wrap gap-2 px-4 pb-3" role="group" aria-label="メモの色">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  aria-label={c.label}
                  title={c.label}
                  onClick={() => patchAll({ color: c.value }, '色を変えました')}
                  className="flex h-8 w-8 items-center justify-center rounded-full is-circle ring-2 ring-stone-300/60 transition active:scale-90"
                  style={{ backgroundColor: NOTE_COLOR_HEX[c.value] ?? 'transparent' }}
                >
                  {c.value === 'default' && <span className="h-4 w-px rotate-45 bg-stone-500" aria-hidden />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {pinned.length > 0 ? (
        <div className="space-y-7">
          <section>
            <SectionHeader>固定済み</SectionHeader>
            {grid(pinned)}
          </section>
          {others.length > 0 && (
            <section>
              <SectionHeader>その他</SectionHeader>
              {grid(others)}
            </section>
          )}
        </div>
      ) : (
        grid(others)
      )}

      {labeling && (
        <LabelPickerSheet
          stateOf={(id) => {
            const count = chosen.filter((n) => n.labelIds.includes(id)).length
            return count === 0 ? 'off' : count === chosen.length ? 'on' : 'mixed'
          }}
          onToggle={(id, on) =>
            patchNotes(
              uid,
              chosen.map((n) => ({
                id: n.id,
                patch: { labelIds: on ? [...new Set([...n.labelIds, id])] : n.labelIds.filter((x) => x !== id) },
              })),
            )
          }
          onClose={() => {
            setLabeling(false)
            clear()
          }}
        />
      )}
    </>
  )
}
