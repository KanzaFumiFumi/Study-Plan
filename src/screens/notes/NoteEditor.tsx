import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  addAttachment,
  copyNote,
  deleteNotesForever,
  newNoteDocId,
  newTodoId,
  patchNotes,
  removeAttachment,
  saveNote,
  saveTodo,
  saveTodoChanges,
} from '../../data/commands.ts'
import { useAttachmentBodies } from '../../data/queries.ts'
import { useData } from '../../data/store.tsx'
import { daysUntilPurge, isNoteEmpty, itemsToText, textToItems, urlsOf } from '../../domain/notes.ts'
import { describeRepeat } from '../../domain/repeat.ts'
import { makeTodo, relativeDay, reminderOfNote, topOrder } from '../../domain/todos.ts'
import { NOTE_BACKGROUNDS, NOTE_COLORS, type AttachmentKind, type AttachmentSummary, type Note } from '../../domain/types.ts'
import { MAX_ATTACHMENTS, compressImage, formatDuration, readFileAsDataUrl } from '../../lib/media.ts'
import { textToHtml } from '../../lib/richText.ts'
import { useToday } from '../../hooks/useToday.ts'
import { DateTimeSheet, type DateTimeValue } from '../../components/DateTimeSheet.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { Button } from '../../components/ui.tsx'
import { ChecklistEditor } from './ChecklistEditor.tsx'
import { FindInNote } from './FindInNote.tsx'
import { NoteIcon, ToolButton, type NoteIconName } from './icons.tsx'
import { AttachmentViewer, AudioRecorderSheet, DRAWING_BACKGROUND, DrawingSheet } from './NoteMediaSheets.tsx'
import { LabelPickerSheet, LinkPickerSheet } from './NotePickers.tsx'
import { NOTE_COLOR_HEX, formatEditedAt, noteBackgroundStyle, noteSurfaceStyle } from './noteStyle.ts'
import { RichTextEditor } from './RichTextEditor.tsx'

type Snapshot = Pick<Note, 'kind' | 'title' | 'html' | 'text' | 'items'>
type Popup = null | 'color' | 'add' | 'more'
type SubSheet = null | 'labels' | 'links' | 'audio' | 'reminder' | { drawing: string | null } | { view: string }

const snapshotOf = (n: Note): Snapshot => ({ kind: n.kind, title: n.title, html: n.html, text: n.text, items: n.items })
const sameSnapshot = (a: Snapshot, b: Snapshot) => JSON.stringify(a) === JSON.stringify(b)

/** 道具の列から開く小さな選択肢の1行 */
function MenuItem({ icon, label, onClick, danger = false }: { icon: NoteIconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition active:bg-black/20 pc:hover:bg-black/20 ${
        danger ? 'text-red-700' : 'text-stone-800'
      }`}
    >
      <NoteIcon name={icon} className="h-[18px] w-[18px] shrink-0" />
      {label}
    </button>
  )
}

/**
 * メモを書く・直す（v0.8〜、Google Keep と同じく保存ボタンはなく、書いたそばから自動で保存する）。
 * - 何も書かずに閉じた新しいメモは保存しない。書いたあとで空にして閉じたメモは削除する（Keep と同じ）
 * - ゴミ箱のメモは見るだけ（復元・完全に削除）
 * startWith で、開いてすぐ手書き・録音を始めたり、選んだ写真を付けたりできる。
 */
export function NoteEditor({
  initial,
  isNew,
  startWith,
  startFiles,
  onClose,
}: {
  initial: Note
  isNew: boolean
  startWith?: 'drawing' | 'audio'
  startFiles?: File[]
  onClose: () => void
}) {
  const { uid, noteLabels, materials, exams, todos, todoLists } = useData()
  const today = useToday()
  const toast = useToast()
  const [finding, setFinding] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [note, setNote] = useState(initial)
  const latest = useRef(note)
  latest.current = note
  const persisted = useRef(!isNew)
  const dirty = useRef(false)
  const [editorKey, setEditorKey] = useState(0)
  const [popup, setPopup] = useState<Popup>(null)
  const [sub, setSub] = useState<SubSheet>(startWith === 'drawing' ? { drawing: null } : startWith === 'audio' ? 'audio' : null)
  const [showFormat, setShowFormat] = useState(false)
  const [busy, setBusy] = useState(false)
  const bodies = useAttachmentBodies(uid, note.id)
  const fileRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const readOnly = note.trashedAt !== null
  const makeId = () => newNoteDocId(uid)

  // タイトルは長ければ折り返すので、高さを中身に合わせる（開いたとき・元に戻したとき）
  useLayoutEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [editorKey])

  // ---- 元に戻す・やり直す（書いた内容の履歴。0.6秒止まったら1つ積む） ----
  const history = useRef({ stack: [snapshotOf(initial)], index: 0 })
  const historyTimer = useRef<number | undefined>(undefined)
  const [, setHistoryVersion] = useState(0)
  function pushHistory() {
    window.clearTimeout(historyTimer.current)
    historyTimer.current = undefined
    const h = history.current
    const s = snapshotOf(latest.current)
    if (sameSnapshot(s, h.stack[h.index])) return
    h.stack = [...h.stack.slice(0, h.index + 1), s].slice(-60)
    h.index = h.stack.length - 1
    setHistoryVersion((v) => v + 1)
  }
  function scheduleHistory() {
    window.clearTimeout(historyTimer.current)
    historyTimer.current = window.setTimeout(pushHistory, 600)
  }
  function applySnapshot(s: Snapshot) {
    change({ ...s }, false)
    setEditorKey((k) => k + 1)
    setHistoryVersion((v) => v + 1)
  }
  function undo() {
    pushHistory()
    const h = history.current
    if (h.index === 0) return
    h.index -= 1
    applySnapshot(h.stack[h.index])
  }
  function redo() {
    const h = history.current
    if (h.index >= h.stack.length - 1) return
    h.index += 1
    applySnapshot(h.stack[h.index])
  }

  // ---- 変える・自動で保存する ----
  function change(patch: Partial<Note>, recordHistory = true) {
    const next = { ...latest.current, ...patch, updatedAt: Date.now() }
    latest.current = next
    setNote(next)
    dirty.current = true
    if (recordHistory && ('title' in patch || 'html' in patch || 'items' in patch || 'kind' in patch)) scheduleHistory()
  }

  function persist() {
    const n = latest.current
    if (!dirty.current) return
    if (!persisted.current && isNoteEmpty(n)) return
    saveNote(uid, n)
    persisted.current = true
    dirty.current = false
  }

  useEffect(() => {
    if (!dirty.current) return
    const timer = window.setTimeout(persist, 500)
    return () => window.clearTimeout(timer)
    // persist は最新のメモを latest から読む
  }, [note])

  function close() {
    const n = latest.current
    if (persisted.current && isNoteEmpty(n) && n.trashedAt === null) {
      deleteNotesForever(uid, [n])
      toast('空のメモを削除しました')
    } else {
      persist()
    }
    onClose()
  }

  // ---- 添付（画像・手書き・録音） ----
  function attach(kind: AttachmentKind, data: string, mime: string, meta: Omit<AttachmentSummary, 'id' | 'kind'>, replaceId?: string) {
    const id = replaceId ?? newNoteDocId(uid)
    const summary: AttachmentSummary = { id, kind, ...meta }
    const cur = latest.current
    const attachments = replaceId ? cur.attachments.map((a) => (a.id === id ? summary : a)) : [...cur.attachments, summary]
    const next = { ...cur, attachments, updatedAt: Date.now() }
    latest.current = next
    setNote(next)
    addAttachment(uid, next, { id, kind, data, mime })
    persisted.current = true
    dirty.current = false
  }

  function detach(id: string) {
    if (!window.confirm('この添付を削除しますか？')) return
    const cur = latest.current
    const next = { ...cur, attachments: cur.attachments.filter((a) => a.id !== id), updatedAt: Date.now() }
    latest.current = next
    setNote(next)
    removeAttachment(uid, next, id)
    setSub(null)
  }

  async function addPictures(files: File[]) {
    const room = MAX_ATTACHMENTS - latest.current.attachments.length
    if (room <= 0) {
      toast(`添付は1つのメモに${MAX_ATTACHMENTS}個までです`, 'error')
      return
    }
    setBusy(true)
    try {
      for (const file of files.slice(0, room)) {
        const img = await compressImage(await readFileAsDataUrl(file))
        attach('image', img.data, 'image/jpeg', { thumb: img.thumb, width: img.width, height: img.height, durationSec: null })
      }
      if (files.length > room) toast(`添付は${MAX_ATTACHMENTS}個までなので、${room}枚だけ付けました`)
    } catch (e) {
      console.error(e)
      toast('画像を付けられませんでした', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 写真を選んでから新しいメモを開いたとき（開いたときに1回だけ）
  const startedFiles = useRef(false)
  useEffect(() => {
    if (startedFiles.current || !startFiles?.length) return
    startedFiles.current = true
    void addPictures(startFiles)
  }, [])

  async function saveDrawing(png: string, replaceId: string | null) {
    setSub(null)
    setBusy(true)
    try {
      const img = await compressImage(png, { background: DRAWING_BACKGROUND })
      attach('drawing', img.data, 'image/jpeg', { thumb: img.thumb, width: img.width, height: img.height, durationSec: null }, replaceId ?? undefined)
    } catch (e) {
      console.error(e)
      toast('手書きを保存できませんでした', 'error')
    } finally {
      setBusy(false)
    }
  }

  function canAttach(): boolean {
    if (latest.current.attachments.length < MAX_ATTACHMENTS) return true
    toast(`添付は1つのメモに${MAX_ATTACHMENTS}個までです`, 'error')
    return false
  }

  // ---- テキストとチェックリストの切り替え ----
  function toChecklist() {
    const items = textToItems(latest.current.text, makeId)
    change({ kind: 'checklist', items, html: '', text: '' })
    setEditorKey((k) => k + 1)
    setPopup(null)
  }
  function toText() {
    const text = itemsToText(latest.current.items)
    change({ kind: 'text', html: textToHtml(text), text, items: [] })
    setEditorKey((k) => k + 1)
    setPopup(null)
  }

  // ---- リマインダー（v0.16〜、今の Keep と同じく ToDo として入れる） ----
  const reminder = reminderOfNote(todos, note.id)
  const openReminder = reminder && !reminder.done ? reminder : null
  function saveReminder(value: DateTimeValue) {
    const now = Date.now()
    const patch = { date: value.date, time: value.time, repeat: value.repeat, repeatStart: value.repeat ? value.date : null, updatedAt: now }
    if (!value.date) {
      if (openReminder) saveTodoChanges(uid, { create: [], update: [], remove: [openReminder.id] })
      toast('リマインダーを消しました')
      return
    }
    // まだ書いていないメモでも、リマインダーを付けたら保存する
    if (!persisted.current) {
      saveNote(uid, latest.current)
      persisted.current = true
    }
    if (openReminder) saveTodo(uid, { ...openReminder, ...patch })
    else {
      const n = latest.current
      const title = n.title.trim() || (n.text || n.items.map((i) => i.text).join('\n')).trim().split('\n')[0].slice(0, 60) || 'メモのリマインダー'
      const listId = todoLists[0].id
      saveTodo(uid, { ...makeTodo({ id: newTodoId(uid), listId, order: topOrder(todos, listId), title, noteId: n.id }, now), ...patch })
    }
    toast('リマインダーを付けました（ToDo にも入ります）')
  }

  // ---- 送信（ほかのアプリへ渡す。使えないブラウザではコピー） ----
  async function share() {
    setPopup(null)
    const n = latest.current
    const text = n.kind === 'checklist' ? n.items.map((i) => `${i.indent ? '　' : ''}${i.checked ? '☑' : '☐'} ${i.text}`).join('\n') : n.text
    try {
      if (navigator.share) await navigator.share({ title: n.title || undefined, text: text || n.title })
      else {
        await navigator.clipboard.writeText([n.title, text].filter(Boolean).join('\n'))
        toast('メモの内容をコピーしました')
      }
    } catch (e) {
      // 送るのをやめたときは何も出さない
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast('送れませんでした', 'error')
    }
  }

  // ---- ピン留め・アーカイブ・ゴミ箱・コピー ----
  function togglePin() {
    // Keep と同じく、アーカイブ中のメモを固定するとアーカイブから戻す
    change({ pinned: !latest.current.pinned, ...(latest.current.archived && !latest.current.pinned ? { archived: false } : {}) })
  }
  function toggleArchive() {
    const { id, pinned, archived: was } = latest.current
    const archived = !was
    change({ archived, ...(archived ? { pinned: false } : {}) })
    const saved = persisted.current || !isNoteEmpty(latest.current)
    persist()
    if (saved) toast(archived ? 'メモをアーカイブしました' : 'メモをアーカイブから戻しました', 'info', { label: '元に戻す', onClick: () => patchNotes(uid, [{ id, patch: { archived: was, pinned } }]) })
    onClose()
  }
  function moveToTrash() {
    if (!persisted.current && isNoteEmpty(latest.current)) {
      onClose()
      return
    }
    const { id, pinned } = latest.current
    change({ trashedAt: Date.now(), pinned: false })
    persist()
    toast('メモをゴミ箱に移動しました', 'info', { label: '元に戻す', onClick: () => patchNotes(uid, [{ id, patch: { trashedAt: null, pinned } }]) })
    onClose()
  }
  async function makeCopy() {
    setPopup(null)
    persist()
    try {
      await copyNote(uid, latest.current, Date.now())
      toast('コピーを作成しました')
    } catch (e) {
      console.error(e)
      toast('コピーを作成できませんでした', 'error')
    }
  }
  function restore() {
    change({ trashedAt: null })
    persist()
    toast('メモを復元しました')
  }
  function deleteForever() {
    if (!window.confirm('このメモを完全に削除しますか？\n元に戻せません。')) return
    deleteNotesForever(uid, [latest.current])
    toast('メモを完全に削除しました')
    onClose()
  }

  const pictures = note.attachments.filter((a) => a.kind !== 'audio')
  const audios = note.attachments.filter((a) => a.kind === 'audio')
  const labels = noteLabels.filter((l) => note.labelIds.includes(l.id))
  const linkedMaterials = materials.filter((m) => note.materialIds.includes(m.id))
  const linkedExams = exams.filter((e) => note.examIds.includes(e.id))
  const viewing = sub && typeof sub === 'object' && 'view' in sub ? note.attachments.find((a) => a.id === sub.view) : undefined
  const urls = urlsOf(note)
  const surface = noteSurfaceStyle(note.color, note.background)
  const h = history.current

  const header = readOnly ? undefined : (
    <>
      <ToolButton icon="pin" label={note.pinned ? '固定を解除' : '固定する'} active={note.pinned} filled={note.pinned} onClick={togglePin} />
      <ToolButton icon="bell" label={openReminder ? 'リマインダーを変える' : 'リマインダーを付ける'} active={!!openReminder} onClick={() => setSub('reminder')} />
      <ToolButton icon={note.archived ? 'unarchive' : 'archive'} label={note.archived ? 'アーカイブから戻す' : 'アーカイブ'} onClick={toggleArchive} />
    </>
  )

  const footer = readOnly ? (
    <div>
      <p className="mb-2.5 text-center text-xs text-stone-500">
        ゴミ箱のメモは編集できません。あと{daysUntilPurge(note, Date.now())}日で完全に削除されます。
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex flex-1 items-center justify-center gap-1.5" onClick={restore}>
          <NoteIcon name="restore" className="h-4 w-4" />
          復元
        </Button>
        <Button variant="danger" className="flex flex-1 items-center justify-center gap-1.5" onClick={deleteForever}>
          <NoteIcon name="trash" className="h-4 w-4" />
          完全に削除
        </Button>
      </div>
    </div>
  ) : (
    <div>
      {popup === 'color' && (
        <div className="mb-3">
        <p className="mb-1.5 text-xs text-stone-600">色</p>
        <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="メモの色">
          {NOTE_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={note.color === c.value}
              aria-label={c.label}
              title={c.label}
              onClick={() => change({ color: c.value })}
              className={`flex h-8 w-8 items-center justify-center rounded-full is-circle ring-2 transition active:scale-90 ${
                note.color === c.value ? 'ring-navy-600' : 'ring-stone-300/60'
              }`}
              style={{ backgroundColor: NOTE_COLOR_HEX[c.value] ?? 'transparent' }}
            >
              {c.value === 'default' && <span className="h-4 w-px rotate-45 bg-stone-500" aria-hidden />}
            </button>
          ))}
        </div>
        <p className="mb-1.5 text-xs text-stone-600">背景</p>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]" role="radiogroup" aria-label="メモの背景">
          {NOTE_BACKGROUNDS.map((b) => (
            <button
              key={b.value}
              type="button"
              role="radio"
              aria-checked={note.background === b.value}
              aria-label={b.label}
              title={b.label}
              onClick={() => change({ background: b.value })}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full is-circle bg-stone-100 ring-2 transition active:scale-90 ${note.background === b.value ? 'ring-navy-600' : 'ring-stone-300/60'}`}
              style={noteBackgroundStyle(b.value)}
            >
              {b.value === 'none' && <span className="h-6 w-px rotate-45 bg-stone-500" aria-hidden />}
            </button>
          ))}
        </div>
        </div>
      )}
      {popup === 'add' && (
        <div className="mb-2 grid grid-cols-2 gap-1">
          <MenuItem
            icon="image"
            label="画像を追加"
            onClick={() => {
              setPopup(null)
              if (canAttach()) fileRef.current?.click()
            }}
          />
          <MenuItem
            icon="brush"
            label="手書き"
            onClick={() => {
              setPopup(null)
              if (canAttach()) setSub({ drawing: null })
            }}
          />
          <MenuItem
            icon="mic"
            label="録音"
            onClick={() => {
              setPopup(null)
              if (canAttach()) setSub('audio')
            }}
          />
          {note.kind === 'text' ? (
            <MenuItem icon="checkbox" label="チェックボックス" onClick={toChecklist} />
          ) : (
            <MenuItem icon="checkbox" label="チェックボックスを非表示" onClick={toText} />
          )}
        </div>
      )}
      {popup === 'more' && (
        <div className="mb-2 grid grid-cols-1 gap-0.5 pc:grid-cols-2">
          <MenuItem icon="tag" label="ラベルを付ける" onClick={() => (setPopup(null), setSub('labels'))} />
          <MenuItem icon="link" label="教材・試験とひも付け" onClick={() => (setPopup(null), setSub('links'))} />
          <MenuItem icon="copy" label="コピーを作成" onClick={() => void makeCopy()} />
          <MenuItem icon="send" label="送信" onClick={() => void share()} />
          <MenuItem icon="search" label="メモ内を検索" onClick={() => (setPopup(null), setFinding(true))} />
          {note.kind === 'checklist' && (
            <>
              <MenuItem icon="checkbox" label="すべてのチェックを外す" onClick={() => (setPopup(null), change({ items: note.items.map((i) => ({ ...i, checked: false })) }))} />
              <MenuItem icon="close" label="チェック済みの項目を削除" onClick={() => (setPopup(null), change({ items: note.items.filter((i) => !i.checked) }))} />
            </>
          )}
          <MenuItem icon="trash" label="削除（ゴミ箱へ）" danger onClick={moveToTrash} />
        </div>
      )}
      <div className="flex items-center gap-0.5">
        <ToolButton icon="plus" label="追加" active={popup === 'add'} onClick={() => setPopup(popup === 'add' ? null : 'add')} />
        <ToolButton icon="palette" label="色" active={popup === 'color'} onClick={() => setPopup(popup === 'color' ? null : 'color')} />
        {note.kind === 'text' && (
          <button
            type="button"
            aria-label="文字の書式"
            title="文字の書式"
            aria-pressed={showFormat}
            onClick={() => setShowFormat(!showFormat)}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full is-circle text-[15px] font-semibold transition active:scale-90 ${
              showFormat ? 'bg-navy-200 text-navy-800' : 'text-stone-600 pc:hover:bg-stone-200/60'
            }`}
          >
            A
          </button>
        )}
        <span className="num min-w-0 flex-1 truncate px-1 text-center text-[11px] text-stone-500">
          {busy ? '処理しています…' : `編集 ${formatEditedAt(note.updatedAt)}`}
        </span>
        <ToolButton icon="undo" label="元に戻す" onClick={undo} disabled={h.index === 0 && !historyTimer.current} />
        <ToolButton icon="redo" label="やり直す" onClick={redo} disabled={h.index >= h.stack.length - 1} />
        <ToolButton icon="more" label="その他" active={popup === 'more'} onClick={() => setPopup(popup === 'more' ? null : 'more')} />
      </div>
    </div>
  )

  return (
    <>
      <Sheet
        title={isNew ? '新しいメモ' : note.title || 'メモ'}
        hideTitle
        wide
        panelStyle={surface}
        headerExtra={header}
        onClose={close}
        footer={footer}
      >
        <div ref={bodyRef}>
        {finding && <FindInNote root={bodyRef} onClose={() => setFinding(false)} />}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (files.length) void addPictures(files)
          }}
        />

        {pictures.length > 0 && (
          <div className={`-mx-5 mb-4 grid gap-0.5 ${pictures.length > 1 ? 'grid-cols-2' : ''}`}>
            {pictures.map((a) => (
              <button key={a.id} type="button" onClick={() => setSub({ view: a.id })} aria-label={a.kind === 'drawing' ? '手書きを開く' : '画像を開く'}>
                <img src={bodies[a.id]?.data || a.thumb || ''} alt="" className="max-h-80 w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <textarea
          ref={titleRef}
          value={note.title}
          readOnly={readOnly}
          rows={1}
          onChange={(e) => {
            change({ title: e.target.value })
            e.target.style.height = 'auto'
            e.target.style.height = `${e.target.scrollHeight}px`
          }}
          placeholder="タイトル"
          aria-label="タイトル"
          className="mb-2 w-full resize-none bg-transparent text-xl leading-snug font-semibold text-ink outline-none placeholder:text-stone-400"
        />

        {note.kind === 'text' ? (
          <RichTextEditor
            key={editorKey}
            html={note.html}
            readOnly={readOnly}
            showFormat={showFormat}
            autoFocus={isNew && !startWith && !startFiles?.length && editorKey === 0}
            onChange={(html, text) => change({ html, text })}
          />
        ) : (
          <ChecklistEditor key={editorKey} items={note.items} readOnly={readOnly} makeId={makeId} onChange={(items) => change({ items })} />
        )}

        {audios.length > 0 && (
          <ul className="mt-4 space-y-2">
            {audios.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-2xl bg-black/20 py-2 pr-2 pl-3 ring-1 ring-stone-300/40">
                <NoteIcon name="mic" className="h-4 w-4 shrink-0 text-stone-500" />
                {bodies[a.id]?.data ? (
                  <audio controls src={bodies[a.id].data} className="h-9 min-w-0 flex-1" />
                ) : (
                  <span className="flex-1 text-sm text-stone-500">読み込み中…</span>
                )}
                {a.durationSec !== null && <span className="num shrink-0 text-xs text-stone-500">{formatDuration(a.durationSec)}</span>}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => detach(a.id)}
                    aria-label="録音を削除"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full is-circle text-stone-500 pc:hover:bg-black/20"
                  >
                    <NoteIcon name="close" className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {urls.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {urls.map((u) => (
              <li key={u}>
                <a href={u} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 bg-black/20 px-3 py-2 text-sm text-stone-800 ring-1 ring-stone-300/40 pc:hover:bg-black/30">
                  <NoteIcon name="link" className="h-4 w-4 shrink-0 text-stone-500" />
                  <span className="min-w-0 truncate">{u.replace(/^https?:\/\//, '')}</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        {(reminder !== null || labels.length + linkedMaterials.length + linkedExams.length > 0) && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {reminder && (
              <button
                type="button"
                disabled={readOnly}
                onClick={() => setSub('reminder')}
                title={reminder.repeat ? describeRepeat(reminder.repeat, reminder.repeatStart ?? reminder.date!) : undefined}
                className={`num inline-flex items-center gap-1 bg-black/20 px-2.5 py-1 text-xs text-stone-700 ${reminder.done ? 'line-through opacity-60' : ''}`}
              >
                <NoteIcon name="clock" className="h-3.5 w-3.5" />
                {relativeDay(reminder.date!, today)}
                {reminder.time && ` ${reminder.time}`}
                {reminder.repeat && <NoteIcon name="repeat" className="h-3 w-3" />}
              </button>
            )}
            {linkedMaterials.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={readOnly}
                onClick={() => setSub('links')}
                className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-1 text-xs text-stone-700"
              >
                <NoteIcon name="book" className="h-3.5 w-3.5" />
                {m.name}
              </button>
            ))}
            {linkedExams.map((e) => (
              <button
                key={e.id}
                type="button"
                disabled={readOnly}
                onClick={() => setSub('links')}
                className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-1 text-xs text-stone-700"
              >
                <NoteIcon name="flag" className="h-3.5 w-3.5" />
                {e.name}
              </button>
            ))}
            {labels.map((l) => (
              <button
                key={l.id}
                type="button"
                disabled={readOnly}
                onClick={() => setSub('labels')}
                className="rounded-full px-2.5 py-1 text-xs text-stone-600 ring-1 ring-stone-300/70"
              >
                {l.name}
              </button>
            ))}
          </div>
        )}
        </div>
      </Sheet>

      {sub === 'reminder' && (
        <DateTimeSheet
          title="リマインダー"
          value={openReminder ?? { date: null, time: null, repeat: null }}
          onSave={saveReminder}
          onClose={() => setSub(null)}
        />
      )}

      {sub === 'labels' && (
        <LabelPickerSheet
          stateOf={(id) => (latest.current.labelIds.includes(id) ? 'on' : 'off')}
          onToggle={(id, on) =>
            change({ labelIds: on ? [...new Set([...latest.current.labelIds, id])] : latest.current.labelIds.filter((x) => x !== id) })
          }
          onClose={() => setSub(null)}
        />
      )}
      {sub === 'links' && (
        <LinkPickerSheet
          materialIds={note.materialIds}
          examIds={note.examIds}
          onChange={(materialIds, examIds) => change({ materialIds, examIds })}
          onClose={() => setSub(null)}
        />
      )}
      {sub === 'audio' && (
        <AudioRecorderSheet
          onClose={() => setSub(null)}
          onSave={(audio) => {
            setSub(null)
            attach('audio', audio.data, audio.mime, { thumb: null, width: null, height: null, durationSec: audio.durationSec })
          }}
        />
      )}
      {sub && typeof sub === 'object' && 'drawing' in sub && (
        <DrawingSheet
          base={sub.drawing ? bodies[sub.drawing]?.data : undefined}
          onClose={() => setSub(null)}
          onSave={(png) => void saveDrawing(png, sub.drawing)}
        />
      )}
      {viewing && viewing.kind !== 'audio' && (
        <AttachmentViewer
          src={bodies[viewing.id]?.data || viewing.thumb || ''}
          kind={viewing.kind}
          readOnly={readOnly}
          onDelete={() => detach(viewing.id)}
          onEdit={() => setSub({ drawing: viewing.id })}
          onClose={() => setSub(null)}
        />
      )}
    </>
  )
}
