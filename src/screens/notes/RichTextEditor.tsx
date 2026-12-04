import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { htmlToText, sanitizeHtml } from '../../lib/richText.ts'

type Format = { label: string; title: string; run: () => void; className?: string }

/**
 * 書式つきの本文（v0.8〜、Keep と同じく 見出し1・見出し2・本文・太字・斜体・下線）。
 * 入力欄は contenteditable。中身は最初に入れたあとはブラウザに任せ、変わるたびに安全な HTML にして onChange で知らせる。
 * 中身を外から入れ替えたいとき（元に戻すなど）は、key を変えて作り直す。
 */
export function RichTextEditor({
  html,
  onChange,
  readOnly = false,
  showFormat = false,
  autoFocus = false,
}: {
  html: string
  onChange: (html: string, text: string) => void
  readOnly?: boolean
  showFormat?: boolean
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const savedRange = useRef<Range | null>(null)
  const [empty, setEmpty] = useState(!htmlToText(html))

  useLayoutEffect(() => {
    if (!ref.current) return
    ref.current.innerHTML = sanitizeHtml(html)
    if (autoFocus && !readOnly) {
      ref.current.focus()
      // カーソルを最後へ
      const range = document.createRange()
      range.selectNodeContents(ref.current)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    // 中身は作ったときだけ入れる（入力中に入れ直すとカーソルが飛ぶため）
  }, [])

  // 書式のボタンを押してもカーソルの位置を失わないよう、本文の中の選択範囲を覚えておく
  useEffect(() => {
    const onSelection = () => {
      const sel = window.getSelection()
      if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange()
    }
    document.addEventListener('selectionchange', onSelection)
    return () => document.removeEventListener('selectionchange', onSelection)
  }, [])

  function emit() {
    const el = ref.current
    if (!el) return
    const clean = sanitizeHtml(el.innerHTML)
    const text = htmlToText(clean)
    setEmpty(!text)
    onChange(clean, text)
  }

  function exec(command: string, value?: string) {
    const el = ref.current
    if (!el || readOnly) return
    el.focus()
    if (savedRange.current) {
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(savedRange.current)
    }
    document.execCommand(command, false, value)
    emit()
  }

  const formats: Format[] = [
    { label: '見出し1', title: '見出し1', run: () => exec('formatBlock', '<h1>'), className: 'font-semibold' },
    { label: '見出し2', title: '見出し2', run: () => exec('formatBlock', '<h2>'), className: 'font-semibold' },
    { label: '本文', title: '本文', run: () => exec('formatBlock', '<div>') },
    { label: 'B', title: '太字', run: () => exec('bold'), className: 'font-bold' },
    { label: 'I', title: '斜体', run: () => exec('italic'), className: 'italic font-serif' },
    { label: 'U', title: '下線', run: () => exec('underline'), className: 'underline underline-offset-2' },
  ]

  return (
    <div>
      {showFormat && !readOnly && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="toolbar" aria-label="文字の書式">
          {formats.map((f) => (
            <button
              key={f.title}
              type="button"
              title={f.title}
              aria-label={f.title}
              onPointerDown={(e) => e.preventDefault()}
              onClick={f.run}
              className={`min-w-9 rounded-lg bg-black/20 px-2.5 py-1.5 text-sm text-stone-700 ring-1 ring-stone-300/60 transition active:scale-95 pc:hover:bg-black/30 ${f.className ?? ''}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        {empty && (
          <p className="pointer-events-none absolute inset-x-0 top-0 text-[15px] text-stone-400" aria-hidden>
            メモを入力…
          </p>
        )}
        <div
          ref={ref}
          role="textbox"
          aria-multiline="true"
          aria-label="メモの本文"
          contentEditable={!readOnly}
          suppressContentEditableWarning
          onInput={emit}
          onPaste={(e) => {
            // ほかから貼り付けた書式は持ち込まない（文字だけにする）
            e.preventDefault()
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
          }}
          className="rich min-h-32 text-[15px] leading-relaxed break-words text-ink outline-none"
        />
      </div>
    </div>
  )
}
