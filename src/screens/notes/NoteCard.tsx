import { useRef } from 'react'
import { useData } from '../../data/store.tsx'
import { sortChecklist } from '../../domain/notes.ts'
import { relativeDay, reminderOfNote } from '../../domain/todos.ts'
import type { Note } from '../../domain/types.ts'
import { sanitizeHtml } from '../../lib/richText.ts'
import { formatDuration } from '../../lib/media.ts'
import { useToday } from '../../hooks/useToday.ts'
import { NoteIcon } from './icons.tsx'
import { noteSurfaceStyle } from './noteStyle.ts'

const LONG_PRESS_MS = 420
const SWIPE_PX = 90

/**
 * カードの操作（v0.16〜、Keep と同じ）：長押しで選び、そのまま動かすと並べ替え、横に払うとアーカイブ。マウスはそのままドラッグで並べ替え。
 * 指のドラッグ中に画面が流れないよう、armed を NoteGrid が見てスクロールを止める。
 */
function useCardGesture(card: React.RefObject<HTMLDivElement | null>, armed: React.RefObject<boolean> | undefined, on: { select?: () => void; drag?: () => void; swipe?: () => void }) {
  const state = useRef<{ x: number; y: number; mouse: boolean; mode: 'wait' | 'held' | 'swipe' | 'done'; timer?: number } | null>(null)
  const suppress = useRef(false)

  function end(e: React.PointerEvent) {
    const s = state.current
    state.current = null
    if (!s) return
    window.clearTimeout(s.timer)
    if (armed) armed.current = false
    const el = card.current
    if (s.mode === 'swipe' && el) {
      const dx = e.clientX - s.x
      el.style.transform = ''
      el.style.opacity = ''
      if (Math.abs(dx) >= SWIPE_PX && e.type === 'pointerup') on.swipe?.()
    }
  }

  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      suppress.current = false
      const s: NonNullable<typeof state.current> = { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', mode: 'wait' }
      state.current = s
      if (s.mouse || !on.select) return
      s.timer = window.setTimeout(() => {
        if (state.current !== s || s.mode !== 'wait') return
        s.mode = 'held'
        suppress.current = true
        if (armed) armed.current = true
        navigator.vibrate?.(10)
        on.select?.()
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = state.current
      if (!s) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      if (s.mode === 'swipe') {
        suppress.current = true
        if (card.current) {
          card.current.style.transform = `translateX(${dx}px)`
          card.current.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 260))
        }
        return
      }
      if (Math.hypot(dx, dy) < 8) return
      if (s.mode === 'held' || (s.mode === 'wait' && s.mouse)) {
        if (!on.drag) return
        // 長押しで選んだ印を外して、並べ替えに切り替える
        if (s.mode === 'held') on.select?.()
        s.mode = 'done'
        suppress.current = true
        on.drag()
      } else if (s.mode === 'wait') {
        window.clearTimeout(s.timer)
        s.mode = on.swipe && Math.abs(dx) > Math.abs(dy) * 1.5 ? 'swipe' : 'done'
      }
    },
    onPointerUp: end,
    onPointerCancel: end,
    /** 長押し・ドラッグ・払ったあとに続くタップを止めたら true */
    consumeClick: () => {
      const was = suppress.current
      suppress.current = false
      return was
    },
  }
}

/**
 * メモのカード（v0.8〜）。上に画像・手書き、続けてタイトル・本文（またはチェックリスト）・録音・ラベル・ひも付け。
 * selection があるときは、選ぶ丸（PC はマウスを乗せると出る）と長押しで選ぶ。onDragStart で並べ替え、onSwipe で払ってアーカイブ（v0.16〜）。
 */
export function NoteCard({
  note,
  onOpen,
  selected = false,
  selecting = false,
  onSelect,
  onTogglePin,
  onDragStart,
  onSwipe,
  armed,
  dragging = false,
}: {
  note: Note
  onOpen: () => void
  selected?: boolean
  selecting?: boolean
  onSelect?: () => void
  onTogglePin?: () => void
  onDragStart?: () => void
  onSwipe?: () => void
  armed?: React.RefObject<boolean>
  dragging?: boolean
}) {
  const { noteLabels, materials, exams, todos } = useData()
  const today = useToday()
  const cardRef = useRef<HTMLDivElement>(null)
  const longPress = useCardGesture(cardRef, armed, { select: onSelect, drag: selecting && !selected ? undefined : onDragStart, swipe: selecting ? undefined : onSwipe })
  const reminder = reminderOfNote(todos, note.id)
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
      ref={cardRef}
      data-note-id={note.id}
      style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none', ...noteSurfaceStyle(note.color, note.background) }}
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
              className={`rich max-h-64 overflow-hidden text-sm [overflow-wrap:anywhere] leading-relaxed text-stone-700 ${note.title ? 'mt-1.5' : 'pr-6'}`}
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
          {(reminder !== null || labels.length + linkedMaterials.length + linkedExams.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {reminder && (
                <span className={`num inline-flex max-w-full items-center gap-1 bg-black/20 px-2 py-0.5 text-[11px] text-stone-700 ${reminder.done ? 'line-through opacity-60' : ''}`}>
                  <NoteIcon name="clock" className="h-3 w-3 shrink-0" />
                  {relativeDay(reminder.date!, today)}
                  {reminder.time && ` ${reminder.time}`}
                  {reminder.repeat && <NoteIcon name="repeat" className="h-3 w-3" />}
                </span>
              )}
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
    </div>
  )
}
