import { useEffect, useRef, useState } from 'react'
import { MAX_AUDIO_SEC, canRecordAudio, formatDuration, startRecording, type Recording } from '../../lib/media.ts'
import { Sheet } from '../../components/Sheet.tsx'
import { useToast } from '../../components/Toast.tsx'
import { Button } from '../../components/ui.tsx'
import { NoteIcon, ToolButton } from './icons.tsx'

/** 手書きの背景（カードの面と同じ暗い色） */
export const DRAWING_BACKGROUND = '#12151d'

const COLORS = [
  { color: '#e8ebf1', label: '白' },
  { color: '#a5a29b', label: '灰' },
  { color: '#f08b7e', label: '赤' },
  { color: '#e59a5c', label: '橙' },
  { color: '#ecc77a', label: '黄' },
  { color: '#86c9a4', label: '緑' },
  { color: '#6db2c1', label: '水色' },
  { color: '#7f97d6', label: '紺' },
  { color: '#b08ac9', label: '紫' },
  { color: '#d79a9c', label: '桃' },
]
const SIZES = [
  { width: 2, label: '細い' },
  { width: 5, label: 'ふつう' },
  { width: 12, label: '太い' },
]
/** 描く道具（v0.16〜、Keep と同じ ペン・マーカー・蛍光ペン・消しゴム） */
type Tool = 'pen' | 'marker' | 'highlighter' | 'eraser'
const TOOLS: { key: Tool; label: string; icon: Parameters<typeof ToolButton>[0]['icon']; scale: number; alpha: number }[] = [
  { key: 'pen', label: 'ペン', icon: 'edit', scale: 1, alpha: 1 },
  { key: 'marker', label: 'マーカー', icon: 'marker', scale: 2.2, alpha: 1 },
  { key: 'highlighter', label: '蛍光ペン', icon: 'highlighter', scale: 4, alpha: 0.35 },
  { key: 'eraser', label: '消しゴム', icon: 'eraser', scale: 4, alpha: 1 },
]
/** 紙の下じき */
type Paper = 'plain' | 'ruled' | 'grid' | 'dots'
const PAPERS: { key: Paper; label: string }[] = [
  { key: 'plain', label: '無地' },
  { key: 'ruled', label: '罫線' },
  { key: 'grid', label: '方眼' },
  { key: 'dots', label: '点' },
]
const PAPER_STEP = 26

/** 下じきを canvas に描く（画面で見せるときと、保存するときの両方で使う） */
function drawPaper(ctx: CanvasRenderingContext2D, w: number, h: number, paper: Paper, dpr: number) {
  ctx.fillStyle = DRAWING_BACKGROUND
  ctx.fillRect(0, 0, w, h)
  if (paper === 'plain') return
  const step = PAPER_STEP * dpr
  ctx.strokeStyle = 'rgba(232,235,241,0.16)'
  ctx.fillStyle = 'rgba(232,235,241,0.3)'
  ctx.lineWidth = dpr
  ctx.beginPath()
  for (let y = step; y < h; y += step) {
    if (paper === 'dots') for (let x = step; x < w; x += step) ctx.fillRect(x - dpr, y - dpr, dpr * 2, dpr * 2)
    else {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
  }
  if (paper === 'grid') {
    for (let x = step; x < w; x += step) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
  }
  ctx.stroke()
}

/**
 * 手書き（v0.8〜。v0.16 で道具・色・下じき・やり直しを足した）。指・マウス・ペンで描いて保存する。
 * base（前に描いたもの）を渡すと、その上に描き足せる。線は透明な紙に描き、下じきとは保存のときに重ねる（消しゴムで下じきは消えない）。
 * 保存すると画像（PNG の data URL）を onSave に渡す（保存前に JPEG へ縮める）。
 */
export function DrawingSheet({ base, onSave, onClose }: { base?: string; onSave: (dataUrl: string) => void; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const paperRef = useRef<HTMLCanvasElement>(null)
  const undoStack = useRef<ImageData[]>([])
  const redoStack = useRef<ImageData[]>([])
  const stroke = useRef<{ points: { x: number; y: number }[]; before: ImageData } | null>(null)
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState(COLORS[0].color)
  const [size, setSize] = useState(SIZES[1].width)
  const [paper, setPaper] = useState<Paper>('plain')
  const [, setVersion] = useState(0)
  const ctxOf = () => canvasRef.current!.getContext('2d', { willReadFrequently: true })!
  const snapshot = () => ctxOf().getImageData(0, 0, canvasRef.current!.width, canvasRef.current!.height)

  useEffect(() => {
    const canvas = canvasRef.current!
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    for (const c of [canvas, paperRef.current!]) {
      c.width = Math.round(rect.width * dpr)
      c.height = Math.round(rect.height * dpr)
    }
    if (!base) return
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
      const w = img.naturalWidth * scale
      const h = img.naturalHeight * scale
      ctxOf().drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    }
    img.src = base
  }, [base])

  useEffect(() => {
    const c = paperRef.current!
    drawPaper(c.getContext('2d')!, c.width, c.height, paper, window.devicePixelRatio || 1)
  }, [paper])

  const point = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height }
  }

  /** いまの1本を、描き始める前の状態から引き直す（重なっても蛍光ペンが濃くならないように） */
  function redraw() {
    const s = stroke.current
    if (!s) return
    const ctx = ctxOf()
    const t = TOOLS.find((x) => x.key === tool)!
    ctx.putImageData(s.before, 0, 0)
    ctx.save()
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
    ctx.globalAlpha = t.alpha
    ctx.strokeStyle = color
    ctx.lineWidth = size * t.scale * (window.devicePixelRatio || 1)
    ctx.lineCap = tool === 'highlighter' ? 'butt' : 'round'
    ctx.lineJoin = 'round'
    const [first, ...rest] = s.points
    ctx.beginPath()
    ctx.moveTo(first.x, first.y)
    if (rest.length === 0) ctx.lineTo(first.x + (tool === 'highlighter' ? ctx.lineWidth : 0.01), first.y)
    let prev = first
    for (const p of rest) {
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2)
      prev = p
    }
    if (rest.length) ctx.lineTo(prev.x, prev.y)
    ctx.stroke()
    ctx.restore()
  }

  function begin(e: React.PointerEvent<HTMLCanvasElement>) {
    canvasRef.current!.setPointerCapture(e.pointerId)
    const before = snapshot()
    undoStack.current = [...undoStack.current, before].slice(-30)
    redoStack.current = []
    stroke.current = { points: [point(e)], before }
    redraw()
    setVersion((v) => v + 1)
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!stroke.current) return
    // 速く動かしたときの、あいだの点も使う（なめらかに描く）
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    stroke.current.points.push(...(events.length ? events : [e]).map(point))
    redraw()
  }

  function swap(from: typeof undoStack, to: typeof undoStack) {
    const last = from.current.pop()
    if (!last) return
    to.current.push(snapshot())
    ctxOf().putImageData(last, 0, 0)
    setVersion((v) => v + 1)
  }

  function clear() {
    undoStack.current = [...undoStack.current, snapshot()].slice(-30)
    redoStack.current = []
    ctxOf().clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height)
    setVersion((v) => v + 1)
  }

  function save() {
    const canvas = canvasRef.current!
    const out = document.createElement('canvas')
    out.width = canvas.width
    out.height = canvas.height
    const ctx = out.getContext('2d')!
    drawPaper(ctx, out.width, out.height, paper, window.devicePixelRatio || 1)
    ctx.drawImage(canvas, 0, 0)
    onSave(out.toDataURL('image/png'))
  }

  const divider = <span className="mx-0.5 h-6 w-px shrink-0 bg-stone-300" aria-hidden />
  return (
    <Sheet
      title="手書き"
      wide
      onClose={onClose}
      footer={
        <Button className="w-full" onClick={save}>
          保存
        </Button>
      }
    >
      <div className="mb-2 flex flex-wrap items-center gap-1" role="group" aria-label="道具">
        {TOOLS.map((t) => (
          <ToolButton key={t.key} icon={t.icon} label={t.label} active={tool === t.key} onClick={() => setTool(t.key)} />
        ))}
        {divider}
        {SIZES.map((s) => (
          <button
            key={s.width}
            type="button"
            onClick={() => setSize(s.width)}
            aria-label={`${s.label}線`}
            aria-pressed={size === s.width}
            className={`flex h-9 w-8 items-center justify-center rounded-full is-circle transition ${size === s.width ? 'bg-navy-200' : 'pc:hover:bg-stone-200/60'}`}
          >
            <span className="rounded-full is-circle bg-stone-700" style={{ width: Math.max(3, s.width), height: Math.max(3, s.width) }} />
          </button>
        ))}
        {divider}
        <ToolButton icon="undo" label="元に戻す" onClick={() => swap(undoStack, redoStack)} disabled={undoStack.current.length === 0} />
        <ToolButton icon="redo" label="やり直す" onClick={() => swap(redoStack, undoStack)} disabled={redoStack.current.length === 0} />
        <ToolButton icon="trash" label="全部消す" onClick={clear} />
      </div>
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="線の色">
        {COLORS.map((c) => (
          <button
            key={c.color}
            type="button"
            role="radio"
            onClick={() => {
              setColor(c.color)
              if (tool === 'eraser') setTool('pen')
            }}
            aria-label={c.label}
            aria-checked={tool !== 'eraser' && color === c.color}
            className={`h-7 w-7 rounded-full is-circle ring-2 ring-offset-2 ring-offset-raised transition active:scale-90 ${tool !== 'eraser' && color === c.color ? 'ring-navy-600' : 'ring-transparent'}`}
            style={{ backgroundColor: c.color }}
          />
        ))}
        <select aria-label="下じき" value={paper} onChange={(e) => setPaper(e.target.value as Paper)} className="ml-auto bg-stone-100 px-2 py-1 text-stone-700 ring-1 ring-stone-300">
          {PAPERS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div className="relative h-[52dvh] ring-1 ring-stone-200" style={{ backgroundColor: DRAWING_BACKGROUND }}>
        <canvas ref={paperRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
        <canvas
          ref={canvasRef}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={() => (stroke.current = null)}
          onPointerCancel={() => (stroke.current = null)}
          aria-label="手書きの紙"
          className="absolute inset-0 h-full w-full cursor-crosshair"
          style={{ touchAction: 'none' }}
        />
      </div>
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
