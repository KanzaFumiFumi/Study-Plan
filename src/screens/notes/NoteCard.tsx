import { useRef, type ReactNode } from 'react'
import { useData } from '../../data/store.tsx'
import { sortChecklist } from '../../domain/notes.ts'
import type { Note } from '../../domain/types.ts'
import { sanitizeHtml } from '../../lib/richText.ts'
import { formatDuration } from '../../lib/media.ts'
import { NoteIcon } from './icons.tsx'
import { noteSurfaceStyle } from './noteStyle.ts'

/** 長押し（指）で選ぶ。長押しのあとのタップは開かない */
function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const clear = () => {
    window.clearTimeout(timer.current)
    start.current = null
  }
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (!onLongPress || e.pointerType === 'mouse') return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        fired.current = true
        onLongPress()
      }, 480)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear()
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    /** 長押しのあとに続くタップを止めたら true */
    consumeClick: () => {
      const was = fired.current
      fired.current = false
      return was
    },
  }
}

/**
 * メモのカード（v0.8〜）。上に画像・手書き、続けてタイトル・本文（またはチェックリスト）・録音・ラベル・ひも付け。
 * selection があるときは、選ぶ丸（PC はマウスを乗せると出る）と長押しで選ぶ。handle は並べ替えのつまみ。
 */
export function NoteCard({
  note,
  onOpen,
  selected = false,
  selecting = false,
  onSelect,
  onTogglePin,
  handle,
  dragging = false,
}: {
  note: Note
  onOpen: () => void
  selected?: boolean
  selecting?: boolean
  onSelect?: () => void
  onTogglePin?: () => void
  handle?: ReactNode
  dragging?: boolean
}) {
  const { noteLabels, materials, exams } = useData()
  const longPress = useLongPress(onSelect)
  const pictures = note.attachments.filter((a) => a.kind !== 'audio' && a.thumb)
  const audios = note.attachments.filter((a) => a.kind === 'audio')
  const labels = noteLabels.filter((l) => note.labelIds.includes(l.id))
  const linkedMaterials = materials.filter((m) => note.materialIds.includes(m.id))
  const linkedExams = exams.filter((e) => note.examIds.includes(e.id))
  const { unchecked, checked } = sortChecklist(note.items.filter((i) => i.text.trim()))
  const html = note.kind === 'text' ? sanitizeHtml(note.html) : ''
  const empty = !note.title.trim() && !note.text.trim() && unchecked.length + checked.length === 0 && note.attachments.length === 0
  const colored = note.color !== 'default'

  function handleClick() {
    if (longPress.consumeClick()) return
    if (selecting && onSelect) onSelect()
    else onOpen()
  }

  return (
    <div
      data-note-id={note.id}
      style={noteSurfaceStyle(note.color)}
      className={`group relative overflow-hidden rounded-2xl ring-1 transition ${colored ? 'ring-white/[0.06]' : 'bg-surface ring-stone-200'} ${
        selected ? 'ring-2 ring-navy-600' : 'pc:hover:ring-stone-300'
      } ${dragging ? 'opacity-60 ring-2 ring-navy-500' : ''}`}
    >
      <button
        type="button"
        onClick={handleClick}
        onPointerDown={longPress.onPointerDown}
        onPointerMove={longPress.onPointerMove}
        onPointerUp={longPress.onPointerUp}
        onPointerCancel={longPress.onPointerCancel}
        onContextMenu={(e) => {
          // 指の長押しで出るメニューを止める（マウスの右クリックはそのまま）
          const type = (e.nativeEvent as PointerEvent).pointerType
          if (onSelect && type && type !== 'mouse') e.preventDefault()
        }}
        aria-label={note.title || note.text.slice(0, 30) || 'メモ'}
        className="block w-full text-left select-none"
      >
        {pictures.length > 0 && (
          <div className={`grid gap-0.5 ${pictures.length > 1 ? 'grid-cols-2' : ''}`}>
            {pictures.slice(0, 4).map((a) => (
              <img
                key={a.id}
                src={a.thumb!}
                alt=""
                draggable={false}
                className="w-full object-cover"
                style={{
                  aspectRatio:
                    pictures.length === 1 && a.width && a.height ? String(Math.min(2, Math.max(0.8, a.width / a.height))) : '4 / 3',
                }}
              />
            ))}
          </div>
        )}
        <div className="px-4 pt-3 pb-3.5">
          {note.title && <p className="pr-6 leading-snug font-semibold break-words">{note.title}</p>}
          {html && (
            <div
              className={`rich max-h-64 overflow-hidden text-sm leading-relaxed text-stone-700 ${note.title ? 'mt-1.5' : 'pr-6'}`}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
          {note.kind === 'checklist' && unchecked.length + checked.length > 0 && (
            <ul className={`space-y-1 text-sm text-stone-700 ${note.title ? 'mt-2' : ''}`}>
              {unchecked.slice(0, 8).map((item) => (
                <li key={item.id} className={`flex items-start gap-2 ${item.indent ? 'pl-5' : ''}`}>
                  <span className="mt-1 h-3 w-3 shrink-0 rounded-[3px] ring-[1.5px] ring-stone-400" aria-hidden />
                  <span className="min-w-0 break-words">{item.text}</span>
                </li>
              ))}
              {unchecked.length > 8 && <li className="text-xs text-stone-500">…ほか {unchecked.length - 8}件</li>}
              {checked.length > 0 && <li className="pt-0.5 text-xs text-stone-500">＋ 完了済みの項目 {checked.length}件</li>}
            </ul>
          )}
          {audios.length > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-500">
              <NoteIcon name="mic" className="h-4 w-4" />
              録音 {audios.length === 1 && audios[0].durationSec !== null ? formatDuration(audios[0].durationSec) : `${audios.length}件`}
            </p>
          )}
          {empty && <p className="text-sm text-stone-400">空のメモ</p>}
          {labels.length + linkedMaterials.length + linkedExams.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {linkedMaterials.map((m) => (
                <span key={m.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/20 px-2 py-0.5 text-[11px] text-stone-700">
                  <NoteIcon name="book" className="h-3 w-3 shrink-0" />
                  <span className="truncate">{m.name}</span>
                </span>
              ))}
              {linkedExams.map((e) => (
                <span key={e.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/20 px-2 py-0.5 text-[11px] text-stone-700">
                  <NoteIcon name="flag" className="h-3 w-3 shrink-0" />
                  <span className="truncate">{e.name}</span>
                </span>
              ))}
              {labels.map((l) => (
                <span key={l.id} className="max-w-full truncate rounded-full px-2 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-300/70">
                  {l.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </button>

      {onTogglePin && (
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={note.pinned ? '固定を解除' : '固定する'}
          title={note.pinned ? '固定を解除' : '固定する'}
          className={`absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full is-circle transition pc:hover:bg-black/20 ${
            note.pinned ? 'text-navy-700' : 'text-stone-500 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          }`}
        >
          <NoteIcon name="pin" className="h-[18px] w-[18px]" filled={note.pinned} />
        </button>
      )}
      {onSelect && (
        <button
          type="button"
          onClick={onSelect}
          aria-label={selected ? '選択を外す' : '選択する'}
          aria-pressed={selected}
          className={`absolute top-1.5 left-1.5 flex h-7 w-7 items-center justify-center rounded-full is-circle transition ${
            selected
              ? 'bg-navy-600 text-paper opacity-100'
              : selecting
                ? 'bg-black/40 text-stone-500 ring-1 ring-stone-400 opacity-100'
                : 'bg-black/40 text-stone-500 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
            <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {handle}
    </div>
  )
}
