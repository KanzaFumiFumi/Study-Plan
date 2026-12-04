import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// 開いているシートの重なり（Esc でいちばん手前のシートだけを閉じるため）
const openSheets: number[] = []
let nextSheetId = 1

/**
 * 画面の下から出てくる入力シート（PC版では画面の中央に出す）。表示するときだけ描画する（{open && <Sheet …/>}）。
 * subtitle はタイトルの上に小さく出す補足。
 * v0.8〜：wide（PC版で広く）、panelStyle（メモの色など面の色）、headerExtra（閉じるボタンの左に置くボタン）、
 * hideTitle（タイトルを読み上げ用だけにする）。シートの上にシートを重ねられる（Esc は手前から閉じる）。
 */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  panelStyle,
  headerExtra,
  hideTitle = false,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  panelStyle?: CSSProperties
  headerExtra?: ReactNode
  hideTitle?: boolean
}) {
  const idRef = useRef(0)
  if (idRef.current === 0) idRef.current = nextSheetId++
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const id = idRef.current
    openSheets.push(id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openSheets[openSheets.length - 1] === id) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      openSheets.splice(openSheets.indexOf(id), 1)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center pc:items-center pc:p-6">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px] motion-safe:animate-fade-in" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={panelStyle}
        className={`relative flex max-h-[90dvh] w-full flex-col rounded-t-3xl bg-raised ring-1 ring-stone-200 motion-safe:animate-sheet-up pc:max-h-[85dvh] pc:rounded-3xl ${
          wide ? 'max-w-lg pc:max-w-2xl' : 'max-w-lg'
        }`}
      >
        {/* 下から出るシートのつまみ（見た目だけ） */}
        <div className="flex justify-center pt-2.5 pc:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-stone-300" />
        </div>
        <header className={`flex items-start justify-between gap-2 px-5 pt-3 pc:pt-5 ${hideTitle ? 'pb-1' : 'pb-3'}`}>
          <div className={`min-w-0 ${hideTitle ? 'sr-only' : ''}`}>
            {subtitle && <p className="mb-0.5 text-xs font-medium tracking-[0.14em] text-stone-500">{subtitle}</p>}
            <h2 className="truncate text-lg font-semibold tracking-wide">{title}</h2>
          </div>
          <div className="-mr-1 ml-auto flex shrink-0 items-center gap-1">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full is-circle bg-stone-200/70 text-stone-600 transition active:scale-95 pc:hover:bg-stone-300/70"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </header>
        <div className="thin-scroll flex-1 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        {footer && (
          <div
            style={panelStyle}
            className="border-t border-stone-200 bg-raised px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pc:rounded-b-3xl pc:pb-4"
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
