import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { FirebaseError } from 'firebase/app'
import { onDataError } from '../data/errors.ts'

type Tone = 'info' | 'error'
/** お知らせの右に出すボタン（v0.14〜。「元に戻す」など） */
type ToastAction = { label: string; onClick: () => void }
type ShowToast = (message: string, tone?: Tone, action?: ToastAction) => void

const ToastContext = createContext<ShowToast>(() => {})

export function useToast(): ShowToast {
  return useContext(ToastContext)
}

/** 画面下（タブバーの上）に短いお知らせを出す。保存の失敗もここに表示する */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: Tone; id: number; action?: ToastAction } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback<ShowToast>((message, tone = 'info', action) => {
    window.clearTimeout(timer.current)
    setToast({ message, tone, id: Date.now(), action })
    timer.current = window.setTimeout(() => setToast(null), tone === 'error' || action ? 6000 : 3000)
  }, [])

  useEffect(
    () =>
      onDataError((error) => {
        const code = error instanceof FirebaseError ? `（${error.code}）` : ''
        show(`保存または読み込みに失敗しました${code}`, 'error')
      }),
    [show],
  )

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          // 「元に戻す」があるときは、右下の「＋」と重ならないよう上に出す
          className={`pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4 pc:bottom-8 pc:left-60 ${
            toast.action ? 'bottom-[calc(env(safe-area-inset-bottom)+9.5rem)]' : 'bottom-[calc(env(safe-area-inset-bottom)+4.75rem)]'
          }`}
        >
          <p
            className={`flex max-w-md items-center gap-4 rounded-full px-5 py-2.5 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.5)] ring-1 motion-safe:animate-rise ${
              toast.tone === 'error' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-stone-200 text-ink ring-stone-300'
            }`}
          >
            {toast.message}
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick()
                  setToast(null)
                }}
                className="pointer-events-auto -my-1 shrink-0 py-1 font-semibold text-navy-800 underline-offset-4 active:underline pc:hover:underline"
              >
                {toast.action.label}
              </button>
            )}
          </p>
        </div>
      )}
    </ToastContext.Provider>
  )
}
