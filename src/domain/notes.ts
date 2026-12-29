import type { ChecklistItem, Note, NoteColor, NoteLabel } from './types.ts'

// メモ（v0.8〜、Google Keep のようなメモ）の並べ方・絞り込み・変換。画面と保存処理は入れない。

/** どこに入っているメモを見るか：ふだん／アーカイブ／ゴミ箱 */
export type NoteView = 'active' | 'archived' | 'trash'

/** ゴミ箱のメモを完全に削除するまでの日数（Keep と同じ7日） */
export const TRASH_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

export function noteViewOf(note: Note): NoteView {
  if (note.trashedAt !== null) return 'trash'
  return note.archived ? 'archived' : 'active'
}

/** 並び順：order の小さい順（同じなら新しい順）。ゴミ箱は入れた新しい順 */
function compareNotes(a: Note, b: Note): number {
  return a.order - b.order || b.createdAt - a.createdAt || a.id.localeCompare(b.id)
}

/** その場所のメモを並び順に */
export function notesIn(notes: Note[], view: NoteView): Note[] {
  const list = notes.filter((n) => noteViewOf(n) === view)
  if (view === 'trash') return list.sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0) || a.id.localeCompare(b.id))
  return list.sort(compareNotes)
}

/** 検索のために、ひらがな・カタカナ・全角半角・大文字小文字の違いをならす */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/** メモが検索の言葉にあてはまるか（タイトル・本文・チェックリストの項目・ラベル名。空白で区切った言葉をすべて含むもの） */
export function matchesQuery(note: Note, query: string, labels: NoteLabel[]): boolean {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const labelNames = labels.filter((l) => note.labelIds.includes(l.id)).map((l) => l.name)
  const haystack = normalizeForSearch([note.title, note.text, ...note.items.map((i) => i.text), ...labelNames].join('\n'))
  return words.every((w) => haystack.includes(w))
}

/** 絞り込める種類（v0.16〜、Keep の検索の「種類」と、上のチップ） */
export type NoteType = 'checklist' | 'image' | 'drawing' | 'audio' | 'url' | 'reminder'

export const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  checklist: 'リスト',
  image: '画像',
  drawing: '手書き',
  audio: '録音',
  url: 'URL',
  reminder: 'リマインダー',
}

/** 本文・項目に書かれた URL（重なりは除く） */
export function urlsOf(note: Pick<Note, 'title' | 'text' | 'items'>): string[] {
  const text = [note.title, note.text, ...note.items.map((i) => i.text)].join('\n')
  const found = text.match(/https?:\/\/[^\s<>"'「」（）、。]+/g) ?? []
  return [...new Set(found.map((u) => u.replace(/[).,;:!?]+$/, '')))]
}

export function isNoteOfType(note: Note, type: NoteType, reminderNoteIds: ReadonlySet<string>): boolean {
  if (type === 'checklist') return note.kind === 'checklist'
  if (type === 'url') return urlsOf(note).length > 0
  if (type === 'reminder') return reminderNoteIds.has(note.id)
  return note.attachments.some((a) => a.kind === type)
}

/** ラベル・検索の言葉・種類・色・直した時期で絞り込む */
export function filterNotes(
  notes: Note[],
  options: { labelId?: string | null; query?: string; labels: NoteLabel[]; type?: NoteType | null; color?: NoteColor | null; since?: number | null; reminderNoteIds?: ReadonlySet<string> },
): Note[] {
  const { labelId, query = '', labels, type, color, since, reminderNoteIds = new Set<string>() } = options
  return notes.filter(
    (n) =>
      (!labelId || n.labelIds.includes(labelId)) &&
      (!type || isNoteOfType(n, type, reminderNoteIds)) &&
      (!color || n.color === color) &&
      (!since || n.updatedAt >= since) &&
      matchesQuery(n, query, labels),
  )
}

/** ピン留めとそれ以外に分ける（Keep と同じく、ピン留めを上にまとめる） */
export function splitPinned(notes: Note[]): { pinned: Note[]; others: Note[] } {
  return { pinned: notes.filter((n) => n.pinned), others: notes.filter((n) => !n.pinned) }
}

/**
 * 並べ替え：sequence（いま見えている順のメモID）の通りになるよう、order を付け直す。
 * 絞り込みで見えていないメモとの前後が崩れないよう、見えているメモの order の値どうしを入れ替えるだけにする。
 * 変わるものだけを返す。
 */
export function reorderNotes(visible: Note[], sequence: string[]): { id: string; order: number }[] {
  const byId = new Map(visible.map((n) => [n.id, n]))
  const values = visible.map((n) => n.order).sort((a, b) => a - b)
  // order が重なっていると入れ替えても順が決まらないので、そのときは少しずつずらす
  for (let i = 1; i < values.length; i += 1) if (values[i] <= values[i - 1]) values[i] = values[i - 1] + 1
  const updates: { id: string; order: number }[] = []
  sequence.forEach((id, i) => {
    const note = byId.get(id)
    if (note && note.order !== values[i]) updates.push({ id, order: values[i] })
  })
  return updates
}

/** 並びの中で、ある要素を別の要素の位置へ動かす（ドラッグ中の並べ替え） */
export function moveId(ids: string[], fromId: string, toId: string): string[] {
  const from = ids.indexOf(fromId)
  const to = ids.indexOf(toId)
  if (from < 0 || to < 0 || from === to) return ids
  const next = [...ids]
  next.splice(from, 1)
  next.splice(to, 0, fromId)
  return next
}

/** チェックリストの項目を、チェックしていないもの → チェック済みの順に（Keep と同じく、済んだものは下へ） */
export function sortChecklist(items: ChecklistItem[]): { unchecked: ChecklistItem[]; checked: ChecklistItem[] } {
  return { unchecked: items.filter((i) => !i.checked), checked: items.filter((i) => i.checked) }
}

/** テキスト → チェックリスト（1行を1項目に。空の行は捨てる） */
export function textToItems(text: string, makeId: () => string): ChecklistItem[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ id: makeId(), text: line, checked: false, indent: false }))
}

/** チェックリスト → テキスト（項目を1行ずつ） */
export function itemsToText(items: ChecklistItem[]): string {
  return items.map((i) => i.text).filter((t) => t.trim()).join('\n')
}

/** 中身が何もないメモか（閉じたときに保存しない） */
export function isNoteEmpty(note: Pick<Note, 'title' | 'text' | 'items' | 'attachments'>): boolean {
  return !note.title.trim() && !note.text.trim() && note.items.every((i) => !i.text.trim()) && note.attachments.length === 0
}

/** ゴミ箱に入れてから7日たったメモ */
export function expiredTrash(notes: Note[], now: number, days = TRASH_DAYS): Note[] {
  return notes.filter((n) => n.trashedAt !== null && now - n.trashedAt >= days * DAY_MS)
}

/** ゴミ箱のメモが完全に削除されるまでの日数（表示用。0 なら今日中） */
export function daysUntilPurge(note: Note, now: number, days = TRASH_DAYS): number {
  if (note.trashedAt === null) return days
  return Math.max(0, Math.ceil((note.trashedAt + days * DAY_MS - now) / DAY_MS))
}

/** ラベルを消したとき、そのラベルを外すメモと新しい labelIds */
export function removeLabelFromNotes(notes: Note[], labelId: string): { id: string; labelIds: string[] }[] {
  return notes.filter((n) => n.labelIds.includes(labelId)).map((n) => ({ id: n.id, labelIds: n.labelIds.filter((id) => id !== labelId) }))
}

/** 教材・予定にひも付いたメモ（ゴミ箱は除く。並び順） */
export function notesLinkedTo(notes: Note[], link: { materialId?: string; examId?: string }): Note[] {
  return notes
    .filter(
      (n) =>
        n.trashedAt === null &&
        ((link.materialId && n.materialIds.includes(link.materialId)) || (link.examId && n.examIds.includes(link.examId))),
    )
    .sort(compareNotes)
}

/** ホームに出すピン留めのメモ（ふだんの場所にあるもの、並び順に limit 件） */
export function pinnedForHome(notes: Note[], limit: number): Note[] {
  return notesIn(notes, 'active')
    .filter((n) => n.pinned)
    .slice(0, limit)
}

/** ラベルを名前の順に */
export function sortLabels(labels: NoteLabel[]): NoteLabel[] {
  return [...labels].sort((a, b) => a.name.localeCompare(b.name, 'ja') || a.createdAt - b.createdAt)
}
