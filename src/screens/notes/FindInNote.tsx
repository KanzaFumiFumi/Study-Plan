import { useEffect, useRef, useState, type RefObject } from 'react'
import { normalizeForSearch } from '../../domain/notes.ts'
import { ToolButton } from './icons.tsx'

type Hit = { range: Range } | { field: HTMLInputElement | HTMLTextAreaElement }

/** 本文と、チェックリストの項目から、言葉のある場所を探す */
function findHits(root: HTMLElement, query: string): Hit[] {
  const q = normalizeForSearch(query.trim())
  if (!q) return []
  const hits: Hit[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (!node.parentElement?.closest('.rich')) continue
    // 全角・半角をならすと長さが変わることがあるので、1文字ずつならして元の位置を保つ
    const text = [...node.data].map((c) => normalizeForSearch(c).slice(0, c.length).padEnd(c.length)).join('')
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const range = document.createRange()
      range.setStart(node, i)
      range.setEnd(node, Math.min(node.length, i + q.length))
      hits.push({ range })
    }
  }
  for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input:not([type])')) {
    if (!field.closest('[data-find-bar]') && normalizeForSearch(field.value).includes(q)) hits.push({ field })
  }
  return hits
}

/** メモ内を検索（v0.16〜、Keep の「メモ内を検索」）。見つかった場所を順に送る。色はブラウザのハイライト機能でつけ、本文は変えない */
export function FindInNote({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [count, setCount] = useState(0)
  const marked = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const hits = root.current ? findHits(root.current, query) : []
    setCount(hits.length)
    const current = hits[Math.min(index, hits.length - 1)]
    const registry = 'highlights' in CSS ? CSS.highlights : null
    marked.current?.style.removeProperty('outline')
    marked.current = null
    if (registry) {
      registry.set('note-find', new Highlight(...hits.flatMap((h) => ('range' in h ? [h.range] : []))))
      registry.set('note-find-current', new Highlight(...(current && 'range' in current ? [current.range] : [])))
    }
    if (current && 'field' in current) {
      marked.current = current.field
      current.field.style.outline = '1px solid var(--color-navy-600)'
      current.field.scrollIntoView({ block: 'center' })
    } else if (current) current.range.startContainer.parentElement?.scrollIntoView({ block: 'center' })
  }, [query, index, root])

  useEffect(
    () => () => {
      marked.current?.style.removeProperty('outline')
      if ('highlights' in CSS) {
        CSS.highlights.delete('note-find')
        CSS.highlights.delete('note-find-current')
      }
    },
    [],
  )

  const step = (d: number) => count && setIndex((index + d + count) % count)
  return (
    <div data-find-bar className="sticky top-0 z-10 mb-3 flex items-center bg-stone-100 pl-3 ring-1 ring-stone-300">
      <input
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) step(e.shiftKey ? -1 : 1)
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        placeholder="メモ内を検索"
        aria-label="メモ内を検索"
        className="min-w-0 flex-1 bg-transparent py-2 text-ink outline-none placeholder:text-stone-500"
      />
      <span className="num shrink-0 px-2 text-xs text-stone-500" aria-live="polite">
        {query.trim() ? (count ? `${Math.min(index, count - 1) + 1} / ${count}` : '0件') : ''}
      </span>
      <ToolButton icon="up" label="前へ" disabled={!count} onClick={() => step(-1)} />
      <ToolButton icon="down" label="次へ" disabled={!count} onClick={() => step(1)} />
      <ToolButton icon="close" label="検索を閉じる" onClick={onClose} />
    </div>
  )
}
