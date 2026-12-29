import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { TodoPlace } from '../../domain/todos.ts'

// ToDo の行のドラッグ（v0.14〜、Google ToDo リストと同じ操作）。
// - マウスはそのまま、指は長押ししてから動かす。上下で並べ替え、PC版ではほかのリストへも移せる
// - 右へずらして離すと、上の ToDo のサブタスクになる。左へずらすとサブタスクをやめる
// - 指で右へ払うと完了
// 行には data-todo-row・data-parent・data-depth・data-done、リストには data-todo-list・data-sortable をつけておく。

const LONG_PRESS_MS = 350
const INDENT_PX = 28
const SWIPE_PX = 96

export interface DragView {
  id: string
  title: string
  x: number
  y: number
  /** 入る場所の線（画面の座標） */
  line: { left: number; top: number; width: number } | null
}

interface Session {
  id: string
  row: HTMLElement
  startX: number
  startY: number
  mode: 'wait' | 'drag' | 'swipe'
  timer?: number
  place: TodoPlace | null
}

const rowId = (el: HTMLElement | undefined) => el?.dataset.todoRow ?? null

/** 指・マウスの位置から、入る場所を決める */
function findPlace(root: HTMLElement, session: Session, x: number, y: number): { place: TodoPlace; line: DragView['line'] } | null {
  const panels = [...root.querySelectorAll<HTMLElement>('[data-todo-list]')]
  const panel = panels.find((p) => {
    const r = p.getBoundingClientRect()
    return x >= r.left && x <= r.right
  })
  if (!panel) return null
  const listId = panel.dataset.todoList!
  const rect = panel.getBoundingClientRect()
  if (panel.dataset.sortable !== 'true') {
    // 日付順などのリストには並べ替えできない。別のリストからなら入れるだけ
    return session.row.closest('[data-todo-list]') === panel ? null : { place: { listId, parentId: null, beforeId: null }, line: { left: rect.left, top: rect.top, width: rect.width } }
  }
  const all = [...panel.querySelectorAll<HTMLElement>('[data-todo-row]:not([data-done])')]
  const hasChildren = root.querySelector(`[data-todo-row][data-parent="${session.id}"]:not([data-done])`) !== null
  const rows = all.filter((r) => r.dataset.todoRow !== session.id && r.dataset.parent !== session.id)
  let i = rows.findIndex((r) => {
    const b = r.getBoundingClientRect()
    return y < b.top + b.height / 2
  })
  if (i < 0) i = rows.length
  const depthOf = (r: HTMLElement | undefined) => (r?.dataset.depth === '1' ? 1 : 0)
  const dx = x - session.startX
  const sameList = session.row.closest('[data-todo-list]') === panel
  const wanted = (sameList ? depthOf(session.row) : 0) + (dx >= INDENT_PX ? 1 : dx <= -INDENT_PX ? -1 : 0)
  // 親とサブタスクのあいだに入るときは、左へずらしていなければサブタスクにする
  const inside = depthOf(rows[i]) === 1 && dx > -INDENT_PX
  const child = !hasChildren && i > 0 && (wanted >= 1 || inside)
  if (!child) while (depthOf(rows[i]) === 1) i += 1

  const prev = rows[i - 1]
  const next = rows[i]
  const parentId = child ? (depthOf(prev) === 1 ? prev.dataset.parent! : rowId(prev)) : null
  const beforeId = child ? (depthOf(next) === 1 && next.dataset.parent === parentId ? rowId(next) : null) : rowId(next)
  const top = next ? next.getBoundingClientRect().top : prev ? prev.getBoundingClientRect().bottom : rect.top
  const left = rect.left + (child ? 44 : 12)
  return { place: { listId, parentId, beforeId }, line: { left, top, width: rect.right - left - 12 } }
}

export function useTodoDrag({ onDrop, onSwipe }: { onDrop: (id: string, place: TodoPlace) => void; onSwipe: (id: string) => void }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const session = useRef<Session | null>(null)
  const callbacks = useRef({ onDrop, onSwipe })
  callbacks.current = { onDrop, onSwipe }
  const [view, setView] = useState<DragView | null>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const finish = () => {
      const s = session.current
      if (!s) return
      window.clearTimeout(s.timer)
      s.row.style.transform = ''
      s.row.style.transition = ''
      session.current = null
      setView(null)
    }
    const move = (e: PointerEvent) => {
      const s = session.current
      if (!s) return
      const dx = e.clientX - s.startX
      const dy = e.clientY - s.startY
      if (s.mode === 'wait') {
        if (e.pointerType === 'mouse') {
          if (Math.hypot(dx, dy) < 6) return
          s.mode = 'drag'
        } else if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5 && dx > 0) {
          window.clearTimeout(s.timer)
          s.mode = 'swipe'
        } else {
          // 長押しの前に動いたら、ふつうのスクロール
          if (Math.hypot(dx, dy) > 10) finish()
          return
        }
      }
      if (s.mode === 'swipe') {
        s.row.style.transform = `translateX(${Math.max(0, dx)}px)`
        return
      }
      if (e.clientY < 80) window.scrollBy(0, -10)
      else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 10)
      const found = findPlace(root, s, e.clientX, e.clientY)
      s.place = found?.place ?? null
      setView({ id: s.id, title: s.row.querySelector('[data-title]')?.textContent ?? '', x: e.clientX, y: e.clientY, line: found?.line ?? null })
    }
    const up = (e: PointerEvent) => {
      const s = session.current
      if (!s) return
      const swiped = s.mode === 'swipe' && e.clientX - s.startX >= SWIPE_PX && e.type === 'pointerup'
      const place = s.mode === 'drag' && e.type === 'pointerup' ? s.place : null
      if (s.mode !== 'wait') {
        // 動かしたあとの「押した」扱いを止める
        const stop = (c: MouseEvent) => {
          c.stopPropagation()
          c.preventDefault()
        }
        window.addEventListener('click', stop, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50)
      }
      finish()
      if (swiped) callbacks.current.onSwipe(s.id)
      else if (place) callbacks.current.onDrop(s.id, place)
    }
    // ドラッグ中だけ、指で画面が流れないようにする
    const touchMove = (e: TouchEvent) => {
      if (session.current && session.current.mode !== 'wait') e.preventDefault()
    }
    root.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      finish()
      root.removeEventListener('touchmove', touchMove)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  function onPointerDown(e: ReactPointerEvent) {
    const target = e.target as HTMLElement
    const row = target.closest<HTMLElement>('[data-todo-row]:not([data-done])')
    if (e.button !== 0 || !row || target.closest('[data-no-drag]')) return
    const s: Session = { id: row.dataset.todoRow!, row, startX: e.clientX, startY: e.clientY, mode: 'wait', place: null }
    if (e.pointerType !== 'mouse') {
      s.timer = window.setTimeout(() => {
        if (session.current !== s || s.mode !== 'wait') return
        s.mode = 'drag'
        navigator.vibrate?.(10)
        setView({ id: s.id, title: row.querySelector('[data-title]')?.textContent ?? '', x: s.startX, y: s.startY, line: null })
      }, LONG_PRESS_MS)
    }
    session.current = s
  }

  return { rootRef, onPointerDown, view }
}
