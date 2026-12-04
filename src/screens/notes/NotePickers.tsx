import { useState } from 'react'
import { deleteNoteLabel, newNoteLabelId, saveNoteLabel } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { normalizeForSearch, removeLabelFromNotes } from '../../domain/notes.ts'
import { MATERIAL_KIND_LABEL } from '../../domain/types.ts'
import { formatShortDate } from '../../domain/date.ts'
import { useToday } from '../../hooks/useToday.ts'
import { Sheet } from '../../components/Sheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { EmptyState, inputClass } from '../../components/ui.tsx'
import { NoteIcon } from './icons.tsx'

function CheckRow({
  label,
  sub,
  state,
  onToggle,
}: {
  label: string
  sub?: string
  state: 'on' | 'off' | 'mixed'
  onToggle: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        role="checkbox"
        aria-checked={state === 'mixed' ? 'mixed' : state === 'on'}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition active:bg-stone-100 pc:hover:bg-stone-100"
      >
        <span
          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] ${
            state === 'off' ? 'ring-[1.5px] ring-stone-400' : 'bg-navy-500 text-white'
          }`}
          aria-hidden
        >
          {state === 'on' && (
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3}>
              <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          {state === 'mixed' && <span className="h-0.5 w-2.5 rounded bg-white" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{label}</span>
          {sub && <span className="block truncate text-xs text-stone-500">{sub}</span>}
        </span>
      </button>
    </li>
  )
}

/**
 * ラベルを付ける・外す（Keep と同じく、入力した名前のラベルがなければその場で作れる）。
 * stateOf はラベルごとの状態（いくつか選んだメモに一部だけ付いていれば mixed）。
 */
export function LabelPickerSheet({
  stateOf,
  onToggle,
  onClose,
}: {
  stateOf: (labelId: string) => 'on' | 'off' | 'mixed'
  onToggle: (labelId: string, on: boolean) => void
  onClose: () => void
}) {
  const { uid, noteLabels } = useData()
  const [query, setQuery] = useState('')
  const q = normalizeForSearch(query.trim())
  const shown = noteLabels.filter((l) => !q || normalizeForSearch(l.name).includes(q))
  const exact = noteLabels.some((l) => normalizeForSearch(l.name) === q)

  function create() {
    const name = query.trim()
    if (!name) return
    const id = newNoteLabelId(uid)
    saveNoteLabel(uid, { id, name, createdAt: Date.now() })
    onToggle(id, true)
    setQuery('')
  }

  return (
    <Sheet title="ラベル" subtitle="メモに付ける" onClose={onClose}>
      <input
        className={`${inputClass} mb-3`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && !exact && create()}
        placeholder="ラベル名を入力"
        aria-label="ラベル名を入力"
      />
      {query.trim() && !exact && (
        <button
          type="button"
          onClick={create}
          className="mb-3 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-navy-700 ring-1 ring-navy-300 transition active:bg-navy-50 pc:hover:bg-navy-50"
        >
          <NoteIcon name="plus" className="h-4 w-4" />「{query.trim()}」を作成
        </button>
      )}
      {shown.length === 0 ? (
        !query.trim() && <EmptyState>ラベルはまだありません。名前を入力して作れます。</EmptyState>
      ) : (
        <ul className="divide-y divide-stone-200/60 overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200/70">
          {shown.map((l) => {
            const state = stateOf(l.id)
            return <CheckRow key={l.id} label={l.name} state={state} onToggle={() => onToggle(l.id, state !== 'on')} />
          })}
        </ul>
      )}
    </Sheet>
  )
}

/** ラベルの編集（名前を変える・消す・作る）。メモの画面の「ラベルを編集」から */
export function LabelManagerSheet({ onClose }: { onClose: () => void }) {
  const { uid, noteLabels, notes } = useData()
  const toast = useToast()
  const [newName, setNewName] = useState('')
  const [names, setNames] = useState<Record<string, string>>({})

  function create() {
    const name = newName.trim()
    if (!name) return
    if (noteLabels.some((l) => l.name === name)) {
      toast('同じ名前のラベルがあります', 'error')
      return
    }
    saveNoteLabel(uid, { id: newNoteLabelId(uid), name, createdAt: Date.now() })
    setNewName('')
  }

  function rename(id: string, createdAt: number) {
    const name = (names[id] ?? '').trim()
    if (!name) return
    saveNoteLabel(uid, { id, name, createdAt })
    toast('ラベルの名前を変えました')
  }

  function remove(id: string, name: string) {
    if (!window.confirm(`ラベル「${name}」を削除しますか？\n（メモは消えず、このラベルが外れるだけです）`)) return
    deleteNoteLabel(uid, id, removeLabelFromNotes(notes, id))
    toast('ラベルを削除しました')
  }

  return (
    <Sheet title="ラベルを編集" onClose={onClose}>
      <div className="mb-4 flex gap-2">
        <input
          className={inputClass}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && create()}
          placeholder="新しいラベルを作成"
          aria-label="新しいラベルの名前"
        />
        <button
          type="button"
          onClick={create}
          disabled={!newName.trim()}
          className="shrink-0 rounded-xl bg-navy-400 px-4 text-sm font-semibold text-white transition active:scale-95 disabled:bg-stone-200 disabled:text-stone-400"
        >
          作成
        </button>
      </div>
      {noteLabels.length === 0 ? (
        <EmptyState>ラベルはまだありません。</EmptyState>
      ) : (
        <ul className="space-y-2">
          {noteLabels.map((l) => {
            const value = names[l.id] ?? l.name
            return (
              <li key={l.id} className="flex items-center gap-2">
                <NoteIcon name="tag" className="h-5 w-5 shrink-0 text-stone-500" />
                <input
                  className={inputClass}
                  value={value}
                  onChange={(e) => setNames({ ...names, [l.id]: e.target.value })}
                  onBlur={() => value.trim() && value.trim() !== l.name && rename(l.id, l.createdAt)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()}
                  aria-label={`ラベル「${l.name}」の名前`}
                />
                <button
                  type="button"
                  onClick={() => remove(l.id, l.name)}
                  aria-label={`ラベル「${l.name}」を削除`}
                  title="削除"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:bg-stone-100 pc:hover:bg-stone-100 pc:hover:text-red-700"
                >
                  <NoteIcon name="trash" className="h-[18px] w-[18px]" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}

/** 教材・予定とのひも付け（v0.8〜） */
export function LinkPickerSheet({
  materialIds,
  examIds,
  onChange,
  onClose,
}: {
  materialIds: string[]
  examIds: string[]
  onChange: (materialIds: string[], examIds: string[]) => void
  onClose: () => void
}) {
  const { materials, exams } = useData()
  const today = useToday()
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const shownMaterials = materials.filter((m) => !m.archived || materialIds.includes(m.id))
  const shownExams = [...exams.filter((e) => e.date >= today), ...exams.filter((e) => e.date < today && examIds.includes(e.id))]

  return (
    <Sheet title="教材・予定とひも付け" subtitle="メモを開く場所を増やす" onClose={onClose}>
      <p className="mb-4 text-xs leading-relaxed text-stone-500">
        ひも付けたメモは、本棚の教材の画面や、予定の編集の画面からも開けます。
      </p>
      <h3 className="mb-2 px-1 text-[13px] font-bold tracking-[0.12em] text-stone-500">教材</h3>
      {shownMaterials.length === 0 ? (
        <p className="mb-5 px-1 text-sm text-stone-400">本棚に教材がありません</p>
      ) : (
        <ul className="mb-5 divide-y divide-stone-200/60 overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200/70">
          {shownMaterials.map((m) => (
            <CheckRow
              key={m.id}
              label={m.name}
              sub={[m.subject, MATERIAL_KIND_LABEL[m.kind]].filter(Boolean).join('・')}
              state={materialIds.includes(m.id) ? 'on' : 'off'}
              onToggle={() => onChange(toggle(materialIds, m.id), examIds)}
            />
          ))}
        </ul>
      )}
      <h3 className="mb-2 px-1 text-[13px] font-bold tracking-[0.12em] text-stone-500">予定</h3>
      {shownExams.length === 0 ? (
        <p className="px-1 text-sm text-stone-400">これからの予定がありません</p>
      ) : (
        <ul className="divide-y divide-stone-200/60 overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200/70">
          {shownExams.map((e) => (
            <CheckRow
              key={e.id}
              label={e.name}
              sub={`${e.category ? `${e.category}・` : ''}${formatShortDate(e.date)}`}
              state={examIds.includes(e.id) ? 'on' : 'off'}
              onToggle={() => onChange(materialIds, toggle(examIds, e.id))}
            />
          ))}
        </ul>
      )}
    </Sheet>
  )
}
