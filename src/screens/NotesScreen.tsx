import { useMemo, useRef, useState } from 'react'
import { deleteNotesForever, newNoteDocId } from '../data/commands.ts'
import { useData } from '../data/store.tsx'
import { jstStartOfDayMs, weekDates } from '../domain/date.ts'
import { NOTE_TYPE_LABEL, TRASH_DAYS, filterNotes, notesIn, type NoteType } from '../domain/notes.ts'
import { reminderOfNote, todoReminderAt } from '../domain/todos.ts'
import { NOTE_COLORS, type Note, type NoteColor } from '../domain/types.ts'
import { useIsPc } from '../hooks/useLayout.ts'
import { useToday } from '../hooks/useToday.ts'
import { MenuSheet } from '../components/MenuSheet.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { useToast } from '../components/Toast.tsx'
import { Button, SectionHeader } from '../components/ui.tsx'
import { Fab, SideRow, usePersisted } from './lists/board.tsx'
import { NoteIcon, ToolButton, type NoteIconName } from './notes/icons.tsx'
import { NoteBrowser } from './notes/NoteBrowser.tsx'
import { useNoteEditor } from './notes/NoteEditorContext.tsx'
import { LabelManagerSheet } from './notes/NotePickers.tsx'
import { NOTE_COLOR_HEX } from './notes/noteStyle.ts'

// メモ（v0.8〜。v0.16 で Google Keep の配置にした）。
// スマホ版は上に検索の欄（左の ≡ でメニュー）、右下の「＋」。PC版は左にメニュー、上に検索と「メモを入力…」。
// アーカイブとゴミ箱もここにある（v0.15 まではアプリの「アーカイブ」の画面にあった）。

/** 左のメニューで選んだ場所。label: のあとはラベルのID */
type Place = 'notes' | 'reminders' | 'archive' | 'trash' | `label:${string}`

/** 上のチップ（検索していないとき） */
type Quick = 'all' | 'week' | 'checklist' | 'reminder'
const QUICK: { key: Quick; label: string }[] = [
  { key: 'all', label: 'すべて' },
  { key: 'week', label: '今週' },
  { key: 'checklist', label: 'リスト' },
  { key: 'reminder', label: 'リマインダー' },
]
const TYPES = Object.keys(NOTE_TYPE_LABEL) as NoteType[]
const TYPE_ICON: Record<NoteType, NoteIconName> = { checklist: 'checkbox', image: 'image', drawing: 'brush', audio: 'mic', url: 'link', reminder: 'bell' }

export function NotesScreen() {
  const { uid, notes, noteLabels, todos } = useData()
  const editor = useNoteEditor()
  const pc = useIsPc()
  const today = useToday()
  const toast = useToast()
  const [place, setPlace] = useState<Place>('notes')
  const [display, setDisplay] = usePersisted<'grid' | 'list'>('studyplan.notes.view', 'grid')
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [quick, setQuick] = useState<Quick>('all')
  const [type, setType] = useState<NoteType | null>(null)
  const [color, setColor] = useState<NoteColor | null>(null)
  const [searchLabel, setSearchLabel] = useState<string | null>(null)
  const [panel, setPanel] = useState<null | 'menu' | 'create' | 'labels' | 'empty'>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const labelId = place.startsWith('label:') ? place.slice(6) : null
  const activeLabel = noteLabels.find((l) => l.id === labelId)
  const reminderNoteIds = useMemo(() => new Set(todos.flatMap((t) => (t.noteId && t.date ? [t.noteId] : []))), [todos])
  const filtering = searching && (query.trim() !== '' || type !== null || color !== null || searchLabel !== null)

  // 検索するときは、アーカイブしたメモも探す（Keep と同じ。ゴミ箱は除く）
  const active = notesIn(notes, 'active')
  const shown = searching
    ? filterNotes([...active, ...notesIn(notes, 'archived')], { query, labels: noteLabels, type, color, labelId: searchLabel, reminderNoteIds })
    : place === 'archive'
      ? notesIn(notes, 'archived')
      : place === 'trash'
        ? notesIn(notes, 'trash')
        : filterNotes(active, {
            labelId,
            labels: noteLabels,
            type: place === 'reminders' ? 'reminder' : quick === 'checklist' ? 'checklist' : quick === 'reminder' ? 'reminder' : null,
            since: quick === 'week' && place !== 'reminders' ? jstStartOfDayMs(weekDates(today)[0]) : null,
            reminderNoteIds,
          })
  const writable = !searching && (place === 'notes' || labelId !== null)
  const init = (): Partial<Note> => ({ labelIds: labelId ? [labelId] : [] })

  const start = {
    text: () => editor.create(init()),
    checklist: () => editor.create({ ...init(), kind: 'checklist', items: [{ id: newNoteDocId(uid), text: '', checked: false, indent: false }] }),
    drawing: () => editor.create(init(), { startWith: 'drawing' }),
    image: () => fileRef.current?.click(),
    audio: () => editor.create(init(), { startWith: 'audio' }),
  }

  function go(next: Place) {
    setPlace(next)
    setQuick('all')
    closeSearch()
    setPanel(null)
    window.scrollTo(0, 0)
  }
  function closeSearch() {
    setSearching(false)
    setQuery('')
    setType(null)
    setColor(null)
    setSearchLabel(null)
  }

  const title = place === 'archive' ? 'アーカイブ' : place === 'trash' ? 'ゴミ箱' : place === 'reminders' ? 'リマインダー' : (activeLabel?.name ?? 'メモ')
  const trash = notesIn(notes, 'trash')

  // ---- 左のメニュー ----
  const menu = (
    <nav aria-label="メモのメニュー">
      <SideRow icon="bulb" label="メモ" active={!searching && place === 'notes'} onClick={() => go('notes')} />
      <SideRow icon="bell" label="リマインダー" active={!searching && place === 'reminders'} onClick={() => go('reminders')} />
      <p className="mt-4 mb-1 px-3 text-xs font-semibold tracking-wide text-stone-500">ラベル</p>
      {noteLabels.map((l) => (
        <SideRow key={l.id} icon="tag" label={l.name} active={!searching && place === `label:${l.id}`} count={active.filter((n) => n.labelIds.includes(l.id)).length} onClick={() => go(`label:${l.id}`)} />
      ))}
      <SideRow icon="edit" label={noteLabels.length ? 'ラベルを編集' : '新しいラベルを作成'} onClick={() => setPanel('labels')} />
      <div className="my-3 border-t border-stone-200" />
      <SideRow icon="archive" label="アーカイブ" active={!searching && place === 'archive'} onClick={() => go('archive')} />
      <SideRow icon="trash" label="ゴミ箱" active={!searching && place === 'trash'} count={trash.length} onClick={() => go('trash')} />
    </nav>
  )

  // ---- 検索の欄 ----
  const bar = (
    <div className="mb-3 flex items-center bg-stone-100 pr-1 ring-1 ring-stone-200 focus-within:ring-navy-600">
      {searching ? (
        <ToolButton icon="close" label="検索をやめる" onClick={closeSearch} />
      ) : pc ? (
        <span className="flex h-11 w-11 items-center justify-center text-stone-500">
          <NoteIcon name="search" />
        </span>
      ) : (
        <ToolButton icon="menu" label="メモのメニュー" onClick={() => setPanel('menu')} />
      )}
      <input
        type="search"
        value={query}
        onFocus={() => setSearching(true)}
        onChange={(e) => {
          setSearching(true)
          setQuery(e.target.value)
        }}
        placeholder="メモを検索"
        aria-label="メモを検索"
        className="min-w-0 flex-1 bg-transparent px-1.5 py-2.5 text-ink outline-none placeholder:text-stone-500"
      />
      <ToolButton icon={display === 'grid' ? 'list' : 'grid'} label={display === 'grid' ? 'リスト表示' : 'グリッド表示'} onClick={() => setDisplay(display === 'grid' ? 'list' : 'grid')} />
    </div>
  )

  const chip = (on: boolean) =>
    `flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[13px] whitespace-nowrap ring-1 ring-inset transition active:scale-95 ${on ? 'bg-navy-100 font-semibold text-ink ring-navy-600' : 'text-stone-600 ring-stone-300 pc:hover:bg-stone-100'}`
  const row = '-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] pc:mx-0 pc:flex-wrap pc:px-0'

  const chips = searching ? (
    <div className="mb-5 space-y-3">
      <div>
        <p className="mb-1.5 text-xs text-stone-500">種類</p>
        <div className={`${row} mb-0`}>
          {TYPES.map((t) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(type === t ? null : t)} className={chip(type === t)}>
              <NoteIcon name={TYPE_ICON[t]} className="h-4 w-4" />
              {NOTE_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      {noteLabels.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs text-stone-500">ラベル</p>
          <div className={`${row} mb-0`}>
            {noteLabels.map((l) => (
              <button key={l.id} type="button" aria-pressed={searchLabel === l.id} onClick={() => setSearchLabel(searchLabel === l.id ? null : l.id)} className={chip(searchLabel === l.id)}>
                <NoteIcon name="tag" className="h-4 w-4" />
                {l.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="mb-1.5 text-xs text-stone-500">色</p>
        <div className="flex flex-wrap gap-2">
          {NOTE_COLORS.filter((c) => c.value === 'default' || notes.some((n) => n.color === c.value)).map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={c.label}
              title={c.label}
              aria-pressed={color === c.value}
              onClick={() => setColor(color === c.value ? null : c.value)}
              className={`h-8 w-8 rounded-full is-circle ring-2 transition active:scale-90 ${color === c.value ? 'ring-navy-600' : 'ring-stone-300/60'}`}
              style={{ backgroundColor: NOTE_COLOR_HEX[c.value] ?? 'transparent' }}
            />
          ))}
        </div>
      </div>
    </div>
  ) : place === 'notes' ? (
    <div className={row} role="group" aria-label="絞り込み">
      {QUICK.map((q) => (
        <button key={q.key} type="button" aria-pressed={quick === q.key} onClick={() => setQuick(q.key)} className={chip(quick === q.key)}>
          {q.label}
        </button>
      ))}
    </div>
  ) : (
    <div className="mb-4 flex min-h-9 items-center justify-between gap-3 px-1">
      <h1 className="truncate text-lg font-semibold tracking-wide">{title}</h1>
      {place === 'trash' && trash.length > 0 && (
        <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => setPanel('empty')}>
          ゴミ箱を空にする
        </Button>
      )}
    </div>
  )

  // ---- 一覧 ----
  const emptyText = searching
    ? filtering
      ? '一致するメモはありません'
      : null
    : place === 'archive'
      ? 'アーカイブしたメモはここに表示されます'
      : place === 'trash'
        ? 'ゴミ箱は空です'
        : place === 'reminders' || quick === 'reminder'
          ? 'リマインダーを付けたメモはここに表示されます'
          : labelId
            ? 'このラベルのメモはまだありません'
            : quick === 'all'
              ? '追加したメモはここに表示されます'
              : '当てはまるメモはありません'
  const view = place === 'archive' && !searching ? 'archived' : place === 'trash' && !searching ? 'trash' : 'active'
  const browser = (list: Note[], reorderable = false) => <NoteBrowser key={`${place}-${searching}`} notes={list} view={view} display={display} columns={pc ? 3 : 2} reorderable={reorderable} />

  // リマインダーは、これからのものと、終わったものに分ける
  const groups =
    !searching && place === 'reminders'
      ? (() => {
          const at = (n: Note) => reminderOfNote(todos, n.id)
          const sorted = [...shown].sort((a, b) => (todoReminderAt(at(a)!) ?? 0) - (todoReminderAt(at(b)!) ?? 0))
          return [
            { label: 'これから', list: sorted.filter((n) => !at(n)?.done) },
            { label: '完了', list: shown.filter((n) => at(n)?.done) },
          ].filter((g) => g.list.length)
        })()
      : null

  const list = (
    <>
      {place === 'trash' && !searching && trash.length > 0 && <p className="mb-4 text-center text-xs text-stone-500">ゴミ箱のメモは{TRASH_DAYS}日たつと完全に削除されます</p>}
      {(searching && !filtering) || shown.length === 0 ? (
        emptyText && (
          <div className="flex flex-col items-center py-16 text-center text-stone-500">
            <NoteIcon name={searching ? 'search' : place === 'archive' ? 'archive' : place === 'trash' ? 'trash' : place === 'reminders' ? 'bell' : 'bulb'} className="mb-4 h-16 w-16 text-stone-300" />
            <p className="text-sm">{emptyText}</p>
          </div>
        )
      ) : groups ? (
        <div className="space-y-7">
          {groups.map((g) => (
            <section key={g.label}>
              <SectionHeader>{g.label}</SectionHeader>
              {browser(g.list)}
            </section>
          ))}
        </div>
      ) : (
        browser(shown, writable)
      )}
    </>
  )

  const sheets = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) editor.create(init(), { files })
        }}
      />
      {panel === 'menu' && (
        <Sheet title="メモ" onClose={() => setPanel(null)}>
          {menu}
        </Sheet>
      )}
      {panel === 'create' && (
        <MenuSheet
          title="メモを作成"
          onClose={() => setPanel(null)}
          options={[
            { label: 'テキスト', icon: 'text', onClick: start.text },
            { label: 'リスト', icon: 'checkbox', onClick: start.checklist },
            { label: '手書き', icon: 'brush', onClick: start.drawing },
            { label: '画像', icon: 'image', onClick: start.image },
            { label: '録音', icon: 'mic', onClick: start.audio },
          ]}
        />
      )}
      {panel === 'labels' && <LabelManagerSheet onClose={() => setPanel(null)} />}
      {panel === 'empty' && (
        <MenuSheet
          title="ゴミ箱を空にしますか？"
          onClose={() => setPanel(null)}
          options={[
            {
              label: `メモ${trash.length}件を完全に削除`,
              hint: '元に戻せません',
              icon: 'trash',
              danger: true,
              onClick: () => {
                deleteNotesForever(uid, trash)
                toast('ゴミ箱を空にしました')
              },
            },
          ]}
        />
      )}
    </>
  )

  if (pc) {
    return (
      <div className="grid grid-cols-[13.5rem_minmax(0,1fr)] items-start gap-6">
        <aside className="thin-scroll sticky top-8 max-h-[calc(100dvh-6rem)] overflow-y-auto">{menu}</aside>
        <div>
          {bar}
          {/* メモを書き始める（Keep の「メモを入力…」） */}
          {writable && (
            <div className="mx-auto my-6 flex max-w-xl items-center gap-0.5 bg-surface py-1.5 pr-1.5 pl-4 ring-1 ring-stone-200">
              <button type="button" onClick={start.text} className="min-w-0 flex-1 py-2 text-left text-[15px] text-stone-500">
                メモを入力…
              </button>
              <ToolButton icon="checkbox" label="新しいリスト" onClick={start.checklist} />
              <ToolButton icon="brush" label="手書きで新しいメモ" onClick={start.drawing} />
              <ToolButton icon="image" label="画像で新しいメモ" onClick={start.image} />
              <ToolButton icon="mic" label="録音で新しいメモ" onClick={start.audio} />
            </div>
          )}
          {chips}
          {list}
        </div>
        {sheets}
      </div>
    )
  }

  return (
    <>
      {bar}
      {chips}
      <div className="overflow-x-clip pb-16">{list}</div>
      {writable && <Fab label="メモを作成" onClick={() => setPanel('create')} />}
      {sheets}
    </>
  )
}
