// メモの添付（v0.8〜）：画像を小さくする・縮小版を作る・音声を録る。ブラウザの中だけで使う。
// 無料プラン（Spark）では画像用の保存場所（Cloud Storage）が使えないため、Firestore の文書（1件 1MB まで）に data URL で入れる。
// そのため画像は1枚あたり約 600KB 以下（data URL で約 800KB）に縮め、音声は2分までにする。

/** 本体の大きさの上限（data URL の文字数。Firestore の 1MB に収まるように） */
export const MAX_DATA_URL_LENGTH = 850_000
/** 1つのメモに付けられる添付の数 */
export const MAX_ATTACHMENTS = 10
/** 録音の長さの上限（秒） */
export const MAX_AUDIO_SEC = 120

/** 一覧に出す縮小版の長い辺（px） */
const THUMB_SIDE = 360

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  await img.decode()
  return img
}

function drawScaled(source: CanvasImageSource, width: number, height: number, maxSide: number, background?: string): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')!
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** 画像（または手書き）を JPEG にし、上限に収まるまで画質と大きさを下げる */
export async function compressImage(
  src: string,
  options: { maxSide?: number; background?: string } = {},
): Promise<{ data: string; thumb: string; width: number; height: number }> {
  const img = await loadImage(src)
  let maxSide = options.maxSide ?? 1600
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = drawScaled(img, img.naturalWidth, img.naturalHeight, maxSide, options.background)
    for (const quality of [0.85, 0.75, 0.65, 0.55]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= MAX_DATA_URL_LENGTH) {
        const thumb = drawScaled(img, img.naturalWidth, img.naturalHeight, THUMB_SIDE, options.background).toDataURL('image/jpeg', 0.7)
        return { data, thumb, width: canvas.width, height: canvas.height }
      }
    }
    maxSide = Math.round(maxSide * 0.75)
  }
  throw new Error('画像を小さくできませんでした')
}

/** ファイル（写真）を data URL として読む */
export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** 録音に使える形式（Chrome・Android は webm、iPhone の Safari は mp4） */
function audioMimeType(): string {
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

export function canRecordAudio(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export interface Recording {
  stop: () => Promise<{ data: string; mime: string; durationSec: number }>
  cancel: () => void
}

/** 録音を始める（マイクの許可が要る）。stop で data URL を返す。上限の長さで自動的に止まる */
export async function startRecording(onAutoStop: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mime = audioMimeType()
  const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const startedAt = Date.now()
  recorder.start()
  const timer = window.setTimeout(onAutoStop, MAX_AUDIO_SEC * 1000)
  const release = () => {
    window.clearTimeout(timer)
    stream.getTracks().forEach((t) => t.stop())
  }

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          release()
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' })
            const data = await readFileAsDataUrl(blob)
            if (data.length > MAX_DATA_URL_LENGTH) throw new Error('録音が長すぎます')
            resolve({ data, mime: blob.type, durationSec: Math.round((Date.now() - startedAt) / 1000) })
          } catch (e) {
            reject(e)
          }
        }
        recorder.stop()
      }),
    cancel: () => {
      recorder.onstop = null
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    },
  }
}

/** 秒を「1:05」に */
export function formatDuration(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}
