import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { moveId } from '../../domain/notes.ts'

/**
 * つまみをドラッグして並べ替える（メモの一覧・チェックリストの項目。v0.8〜）。マウスでも指でも使える。
 * 並べる要素には attr（既定 data-sort-id）に ID を入れておく。指を離したときに onCommit(新しい並び) を呼ぶ。
 */
export function useDragSort(ids: string[], onCommit: (ids: string[]) => void, attr = 'data-sort-id') {
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null)
  const dragRef = useRef(drag)
  dragRef.current = drag
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit
  const draggingId = drag?.id ?? null

  useEffect(() => {
    if (!draggingId) return
    const move = (e: PointerEvent) => {
      const cur = dragRef.current
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest(`[${attr}]`)?.getAttribute(attr)
      if (!cur || !target || target === cur.id || !cur.order.includes(target)) return
      setDrag({ id: cur.id, order: moveId(cur.order, cur.id, target) })
    }
    const up = () => {
      const cur = dragRef.current
      setDrag(null)
      if (cur) commitRef.current(cur.order)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [draggingId, attr])

  /** つまみに付ける属性 */
  function handleProps(id: string, label: string) {
    return {
      'aria-label': label,
      title: label,
      style: { touchAction: 'none' as const, cursor: 'grab' },
      onPointerDown: (e: ReactPointerEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setDrag({ id, order: ids })
      },
    }
  }

  /** つまみを使わず、長押しやマウスの動きから始める（v0.16〜、メモのカード） */
  const begin = (id: string) => setDrag({ id, order: ids })

  return { order: drag?.order ?? ids, draggingId, handleProps, begin }
}
