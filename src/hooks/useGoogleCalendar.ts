import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { FirebaseError } from 'firebase/app'
import { USE_EMULATOR } from '../config.ts'
import { auth, requestCalendarAccess, takeCalendarRedirectToken } from '../firebase.ts'
import { addDays, todayJST } from '../domain/date.ts'
import { fitEvents, googleEventsByDate, mergeCalendars, syncRange, toGoogleEvent } from '../domain/googleCalendar.ts'
import type { GoogleCalendarCache, GoogleEvent, ISODate } from '../domain/types.ts'
import { useToday } from './useToday.ts'
import { useToast } from '../components/Toast.tsx'
import { clearGoogleCalendar, saveGoogleCalendar, saveGoogleCalendarsShown } from '../data/commands.ts'
import { GoogleCalendarError, fetchCalendarList, fetchEvents } from '../data/googleCalendarApi.ts'
import { useData } from '../data/store.tsx'

// Google カレンダーとの同期（v0.12〜）。読むだけ：予定を読み込んで users/{uid}/googleCalendar/main に写しを置き、カレンダーに表示する。
// 自動では同期しない（サーバーがないので、Google 側の変更を知ることも、裏で読むこともできない）。「同期」を押したときだけ読む。

// ---- アクセストークン（メモリにだけ置く。1時間ほどで切れるので、少し早めに捨てる） ----

const TOKEN_LIFETIME_MS = 50 * 60 * 1000
let accessToken: { value: string; expiresAt: number } | null = null

function rememberToken(value: string): string {
  accessToken = { value, expiresAt: Date.now() + TOKEN_LIFETIME_MS }
  return value
}

function validToken(): string | null {
  return accessToken && accessToken.expiresAt > Date.now() ? accessToken.value : null
}

// ---- 同期中かどうか（設定とカレンダーの画面など、どこから押しても同じ状態を見せる） ----

let syncing = false
const listeners = new Set<() => void>()

function setSyncing(value: boolean) {
  syncing = value
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// ---- 読み込み ----

/** Google から読み込んで保存する。保存した予定の数を返す */
async function runSync(uid: string, previous: GoogleCalendarCache | null, today: ISODate, token: string): Promise<number> {
  const range = syncRange(today)
  const calendars = mergeCalendars(previous?.calendars ?? [], await fetchCalendarList(token))
  const lists = await Promise.all(
    calendars
      .filter((c) => c.shown)
      .map(async (c) => (await fetchEvents(token, c.id, range.start, range.end)).map((e) => toGoogleEvent(c.id, e))),
  )
  // 招待された予定などは、同じ予定が2つのカレンダーに入っていることがある（メインのカレンダーのほうを残す）
  const seen = new Set<string>()
  const events = lists.flat().filter((e): e is GoogleEvent => {
    if (!e) return false
    const key = `${e.id}|${e.startDate}|${e.startTime}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const fitted = fitEvents(events)
  saveGoogleCalendar(uid, {
    syncedAt: Date.now(),
    rangeStart: range.start,
    rangeEnd: range.end,
    calendars,
    events: fitted.events,
    truncated: fitted.truncated,
  })
  return fitted.events.length
}

/** 同期できなかったときの文言。取りやめた（ポップアップを閉じた）ときは null */
function errorMessage(e: unknown): string | null {
  if (e instanceof GoogleCalendarError) {
    switch (e.reason) {
      case 'unauthorized':
        return '許可の期限が切れました。もう一度「同期」を押してください'
      case 'apiDisabled':
        return 'Google Calendar API が有効になっていません。Google Cloud のコンソールで有効にしてください（README を参照）'
      case 'scope':
        return 'カレンダーを読む許可がありません。もう一度同期して、許可の画面でカレンダーにチェックを入れてください'
      case 'network':
        return '通信に失敗しました。インターネットにつながっているか確かめてください'
      default:
        return 'Google カレンダーを読めませんでした'
    }
  }
  if (e instanceof FirebaseError) {
    switch (e.code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
      case 'auth/user-cancelled':
        return null
      case 'auth/user-mismatch':
        return 'ログイン中と同じ Google アカウントを選んでください'
      case 'auth/popup-blocked':
        return 'ポップアップが開けませんでした。ブラウザでポップアップを許可してください'
      case 'auth/network-request-failed':
        return '通信に失敗しました。インターネットにつながっているか確かめてください'
      default:
        return `Google カレンダーを読む許可をもらえませんでした（${e.code}）`
    }
  }
  return 'Google カレンダーと同期できませんでした'
}

function useReportError(): (e: unknown) => void {
  const toast = useToast()
  return (e: unknown) => {
    console.error(e)
    if (e instanceof GoogleCalendarError && (e.reason === 'unauthorized' || e.reason === 'scope')) accessToken = null
    const message = errorMessage(e)
    if (message) toast(message, 'error')
  }
}

export interface GoogleCalendarSync {
  /** 最後に同期した写し。つないでいなければ null */
  cache: GoogleCalendarCache | null
  syncing: boolean
  /**
   * 読み込む。許可（アクセストークン）がなければ、まず Google の許可の画面を出す。
   * ポップアップが止められないよう、ボタンを押したその場で呼ぶこと。
   */
  sync: () => Promise<void>
  /** カレンダーごとに、表示するかを変える */
  setShown: (calendarId: string, shown: boolean) => void
  /** 連携をやめる（読み込んだ予定の写しを消す） */
  disconnect: () => void
}

export function useGoogleCalendarSync(): GoogleCalendarSync {
  const { uid, googleCalendar } = useData()
  const today = useToday()
  const toast = useToast()
  const reportError = useReportError()
  const isSyncing = useSyncExternalStore(subscribe, () => syncing)

  async function sync() {
    if (syncing) return
    if (!navigator.onLine) {
      toast('インターネットにつながっているときだけ同期できます', 'error')
      return
    }
    setSyncing(true)
    try {
      const token = validToken() ?? rememberToken(await requestCalendarAccess())
      const count = await runSync(uid, googleCalendar, today, token)
      toast(`Google カレンダーを同期しました（${count}件）`)
    } catch (e) {
      reportError(e)
    } finally {
      setSyncing(false)
    }
  }

  function setShown(calendarId: string, shown: boolean) {
    if (!googleCalendar) return
    saveGoogleCalendarsShown(
      uid,
      googleCalendar.calendars.map((c) => (c.id === calendarId ? { ...c, shown } : c)),
    )
    // 表示を増やしたカレンダーの予定は、まだ読んでいないことがある
    if (shown && !googleCalendar.events.some((e) => e.calendarId === calendarId)) {
      toast('このカレンダーの予定は、次に同期したときに読み込みます')
    }
  }

  function disconnect() {
    clearGoogleCalendar(uid)
    accessToken = null
    toast('Google カレンダーとの連携をやめました')
  }

  return { cache: googleCalendar, syncing: isSyncing, sync, setShown, disconnect }
}

/** 日付ごとの Google の予定（表示するカレンダーだけ）。つないでいなければ空 */
export function useGoogleEventsByDate(): Map<ISODate, GoogleEvent[]> {
  const { googleCalendar } = useData()
  return useMemo(() => {
    if (!googleCalendar) return new Map()
    const shown = new Set(googleCalendar.calendars.filter((c) => c.shown).map((c) => c.id))
    return googleEventsByDate(googleCalendar.events, shown)
  }, [googleCalendar])
}

/**
 * iPhone のホーム画面アプリ（リダイレクト方式）で、許可をもらって戻ってきたら同期を続ける。Shell に1つだけ置く。
 * 前の写し（カレンダーごとの表示）を引き継ぐため、データを読み終えてから同期する。
 */
export function GoogleCalendarRedirect(): null {
  const { loading } = useData()
  const { sync } = useGoogleCalendarSync()
  const reportError = useReportError()
  const [returned, setReturned] = useState(false)

  useEffect(() => {
    takeCalendarRedirectToken()
      .then((token) => {
        if (!token) return
        rememberToken(token)
        setReturned(true)
      })
      .catch(reportError)
    // 開いたときに1回だけ
  }, [])

  useEffect(() => {
    if (!returned || loading) return
    setReturned(false)
    sync()
  }, [returned, loading])

  return null
}

// ---- 開発中の動作確認（エミュレータ接続時だけ）：本物の Google につながないので、見本の予定を入れる ----

if (USE_EMULATOR) {
  const debug = ((window as unknown as { __studyPlanDebug?: Record<string, unknown> }).__studyPlanDebug ??= {})
  debug.sampleGoogleCalendar = () => {
    const uid = auth.currentUser?.uid
    if (!uid) throw new Error('ログインしてから呼んでください')
    const override = sessionStorage.getItem('debugToday')
    const today = override ?? todayJST()
    const range = syncRange(today)
    const day = (n: number) => addDays(today, n)
    const event = (id: string, calendarId: string, title: string, startDate: ISODate, endDate: ISODate, startTime: string | null, endTime: string | null): GoogleEvent => ({
      id,
      calendarId,
      title,
      startDate,
      endDate,
      startTime,
      endTime,
    })
    saveGoogleCalendar(uid, {
      syncedAt: Date.now(),
      rangeStart: range.start,
      rangeEnd: range.end,
      calendars: [
        { id: 'me@example.com', name: 'me@example.com', primary: true, shown: true },
        { id: 'ja.japanese#holiday', name: '日本の祝日', primary: false, shown: true },
        { id: 'club', name: '部活', primary: false, shown: false },
      ],
      events: [
        event('s1', 'me@example.com', '塾', day(0), day(0), '19:00', '21:30'),
        event('s2', 'me@example.com', '歯医者', day(0), day(0), '16:00', '16:30'),
        event('s3', 'ja.japanese#holiday', '見本の祝日', day(1), day(1), null, null),
        event('s4', 'me@example.com', '合宿', day(3), day(5), '09:00', '17:00'),
        event('s5', 'me@example.com', '塾', day(7), day(7), '19:00', '21:30'),
        event('s6', 'club', '練習試合', day(2), day(2), '10:00', '15:00'),
      ],
      truncated: false,
    })
  }
}
