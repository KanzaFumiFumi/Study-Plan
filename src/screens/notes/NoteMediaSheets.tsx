import { useEffect, useRef, useState } from 'react'
import { MAX_AUDIO_SEC, canRecordAudio, formatDuration, startRecording, type Recording } from '../../lib/media.ts'
import { Sheet } from '../../components/Sheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { Button } from '../../components/ui.tsx'
import { NoteIcon, ToolButton } from './icons.tsx'

/** 手書きの背景（カードの面と同じ暗い色） */
export const DRAWING_BACKGROUND = '#12151d'

const PENS = [
  { color: '#e8ebf1', label: '白' },
  { color: '#7f97d6', label: '紺' },
  { color: '#f08b7e', label: '赤' },
  { color: '#ecc77a', label: '黄' },
  { color: '#86c9a4', label: '緑' },
]
const SIZES = [
  { width: 2, label: '細い' },
  { width: 5, label: 'ふつう' },
  { width: 12, label: '太い' },
]

/**
 * 手書き（v0.8〜）。指・マウス・ペンで描いて保存する。base（前に描いたもの）を渡すと、その上に描き足せる。
 * 保存すると画像（PNG の data URL）を onSave に渡す（保存前に JPEG へ縮める）。
 */
export function DrawingSheet({ base, onSave, onClose }: { base?: string; onSave: (dataUrl: string) => void; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const history = useRef<ImageData[]>([])
  const drawing = useRef<{ x: number; y: number } | null>(null)
  const [pen, setPen] = useState(PENS[0].color)
  const [size, setSize] = useState(SIZES[1].width)
  const [eraser, setEraser] = useState(false)
  const [, setVersion] = useState(0)

  useEffect(() => {
    const canvas = canvasRef.current!
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = Math.round(rect.width * dpr)
    canvas.height = Math.round(rect.height * dpr)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = DRAWING_BACKGROUND
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    if (!base) return
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
      const w = img.naturalWidth * scale
      const h = img.naturalHeight * scale
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    }
    img.src = base
  }, [base])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height }
  }

  function begin(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    canvas.setPointerCapture(e.pointerId)
    history.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height))
    if (history.current.length > 30) history.current.shift()
    setVersion((v) => v + 1)
    const p = point(e)
    drawing.current = p
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = eraser ? DRAWING_BACKGROUND : pen
    ctx.lineWidth = (eraser ? size * 3 : size) * (window.devicePixelRatio || 1)
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(p.x + 0.01, p.y + 0.01)
    ctx.stroke()
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    const ctx = canvasRef.current!.getContext('2d')!
    const p = point(e)
    const prev = drawing.current
    const mid = { x: (prev.x + p.x) / 2, y: (prev.y + p.y) / 2 }
    ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y)
    ctx.stroke()
    drawing.current = p
  }

  function end() {
    drawing.current = null
  }

  function undo() {
    const last = history.current.pop()
    if (last) canvasRef.current!.getContext('2d')!.putImageData(last, 0, 0)
    setVersion((v) => v + 1)
  }

  function clear() {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    history.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height))
    ctx.fillStyle = DRAWING_BACKGROUND
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    setVersion((v) => v + 1)
  }

  return (
    <Sheet
      title="手書き"
      wide
      onClose={onClose}
      footer={
        <Button className="w-full" onClick={() => onSave(canvasRef.current!.toDataURL('image/png'))}>
          保存
        </Button>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {PENS.map((p) => (
          <button
            key={p.color}
            type="button"
            onClick={() => {
              setPen(p.color)
              setEraser(false)
            }}
            aria-label={`${p.label}のペン`}
            aria-pressed={!eraser && pen === p.color}
            className={`h-8 w-8 rounded-full ring-2 transition active:scale-90 ${!eraser && pen === p.color ? 'ring-navy-600' : 'ring-transparent'}`}
          >
            <span className="mx-auto block h-5 w-5 rounded-full" style={{ backgroundColor: p.color }} />
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-stone-300" aria-hidden />
        {SIZES.map((s) => (
          <button
            key={s.width}
            type="button"
            onClick={() => setSize(s.width)}
            aria-label={`${s.label}線`}
            aria-pressed={size === s.width}
            className={`flex h-8 w-8 items-center justify-center rounded-full is-circle transition ${size === s.width ? 'bg-navy-200' : 'pc:hover:bg-stone-200/60'}`}
          >
            <span className="rounded-full bg-stone-700" style={{ width: Math.max(3, s.width), height: Math.max(3, s.width) }} />
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-stone-300" aria-hidden />
        <ToolButton icon="eraser" label="消しゴム" active={eraser} onClick={() => setEraser(!eraser)} />
        <ToolButton icon="undo" label="元に戻す" onClick={undo} disabled={history.current.length === 0} />
        <ToolButton icon="trash" label="全部消す" onClick={clear} />
      </div>
      <canvas
        ref={canvasRef}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label="手書きの紙"
        className="h-[55dvh] w-full cursor-crosshair rounded-2xl ring-1 ring-stone-200"
        style={{ touchAction: 'none', backgroundColor: DRAWING_BACKGROUND }}
      />
    </Sheet>
  )
}

/** 録音（v0.8〜、2分まで）。止めると録音を onSave に渡す */
export function AudioRecorderSheet({
  onSave,
  onClose,
}: {
  onSave: (audio: { data: string; mime: string; durationSec: number }) => void
  onClose: () => void
}) {
  const toast = useToast()
  const recording = useRef<Recording | null>(null)
  const [state, setState] = useState<'idle' | 'recording' | 'saving'>('idle')
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (state !== 'recording') return
    const started = Date.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250)
    return () => window.clearInterval(timer)
  }, [state])

  // 閉じたら録音を捨てる
  useEffect(() => () => recording.current?.cancel(), [])

  async function start() {
    try {
      setElapsed(0)
      recording.current = await startRecording(() => void stop())
      setState('recording')
    } catch (e) {
      console.error(e)
      toast('マイクを使えませんでした。ブラウザでマイクを許可してください', 'error')
    }
  }

  async function stop() {
    const rec = recording.current
    if (!rec) return
    recording.current = null
    setState('saving')
    try {
      onSave(await rec.stop())
    } catch (e) {
      toast(e instanceof Error ? e.message : '録音を保存できませんでした', 'error')
      setState('idle')
    }
  }

  if (!canRecordAudio()) {
    return (
      <Sheet title="録音" onClose={onClose}>
        <p className="text-sm text-stone-600">この端末のブラウザでは録音できません。</p>
      </Sheet>
    )
  }

  return (
    <Sheet title="録音" subtitle={`${MAX_AUDIO_SEC / 60}分まで`} onClose={onClose}>
      <div className="flex flex-col items-center gap-5 py-6">
        <p className="num text-5xl font-light tracking-wide">{formatDuration(elapsed)}</p>
        {state === 'recording' ? (
          <button
            type="button"
            onClick={() => void stop()}
            aria-label="止めて保存"
            className="flex h-20 w-20 items-center justify-center rounded-full is-circle bg-red-50 text-red-700 ring-2 ring-red-200 transition active:scale-95 motion-safe:animate-pulse"
          >
            <NoteIcon name="stop" className="h-8 w-8" filled />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={state === 'saving'}
            aria-label="録音を始める"
            className="flex h-20 w-20 items-center justify-center rounded-full is-circle bg-navy-400 text-paper transition active:scale-95 disabled:opacity-50"
          >
            <NoteIcon name="mic" className="h-8 w-8" />
          </button>
        )}
        <p className="text-sm text-stone-500">
          {state === 'recording' ? '押すと止めて、メモに保存します' : state === 'saving' ? '保存しています…' : '押すと録音を始めます'}
        </p>
      </div>
    </Sheet>
  )
}

/** 添付の画像・手書きを大きく見る（消す・手書きは描き足す） */
export function AttachmentViewer({
  src,
  kind,
  readOnly,
  onDelete,
  onEdit,
  onClose,
}: {
  src: string
  kind: 'image' | 'drawing'
  readOnly: boolean
  onDelete: () => void
  onEdit: () => void
  onClose: () => void
}) {
  return (
    <Sheet
      title={kind === 'drawing' ? '手書き' : '画像'}
      wide
      onClose={onClose}
      footer={
        readOnly ? undefined : (
          <div className="flex gap-2">
            {kind === 'drawing' && (
              <Button variant="secondary" className="flex flex-1 items-center justify-center gap-1.5" onClick={onEdit}>
                <NoteIcon name="brush" className="h-4 w-4" />
                描き足す
              </Button>
            )}
            <Button variant="danger" className="flex flex-1 items-center justify-center gap-1.5" onClick={onDelete}>
              <NoteIcon name="trash" className="h-4 w-4" />
              削除
            </Button>
          </div>
        )
      }
    >
      <img src={src} alt="" className="mx-auto max-h-[65dvh] w-auto rounded-xl" />
    </Sheet>
  )
}
