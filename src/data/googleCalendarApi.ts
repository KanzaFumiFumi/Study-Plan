import { addDays } from '../domain/date.ts'
import type { ApiCalendar, ApiEvent } from '../domain/googleCalendar.ts'
import type { ISODate } from '../domain/types.ts'

// Google Calendar API（v3）をブラウザから直接呼ぶ（v0.12〜。読むだけ）。
// アクセストークンは firebase.ts の requestCalendarAccess でもらう。オンラインのときだけ使える。

const API = 'https://www.googleapis.com/calendar/v3'

/** 同期できなかった理由（画面の文言を分けるため） */
export type GoogleCalendarErrorReason =
  /** アクセストークンの期限が切れた・取り消された */
  | 'unauthorized'
  /** Google Cloud で Google Calendar API が有効になっていない */
  | 'apiDisabled'
  /** 許可の画面で、カレンダーを読むことを許可しなかった */
  | 'scope'
  | 'network'
  | 'other'

export class GoogleCalendarError extends Error {
  constructor(
    readonly reason: GoogleCalendarErrorReason,
    message: string,
  ) {
    super(message)
    this.name = 'GoogleCalendarError'
  }
}

interface ApiErrorBody {
  error?: {
    errors?: { reason?: string }[]
    details?: { reason?: string }[]
  }
}

/** 403 のときの中身から理由を見分ける */
function forbiddenReason(body: ApiErrorBody | null): GoogleCalendarErrorReason {
  const reasons = [...(body?.error?.errors ?? []), ...(body?.error?.details ?? [])].map((e) => e.reason)
  if (reasons.includes('accessNotConfigured') || reasons.includes('SERVICE_DISABLED')) return 'apiDisabled'
  if (reasons.includes('insufficientPermissions') || reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')) return 'scope'
  return 'other'
}

async function getJson<T>(path: string, params: Record<string, string>, token: string): Promise<T> {
  const url = `${API}${path}?${new URLSearchParams(params)}`
  let res: Response
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  } catch (e) {
    throw new GoogleCalendarError('network', e instanceof Error ? e.message : String(e))
  }
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null
  const reason = res.status === 401 ? 'unauthorized' : res.status === 403 ? forbiddenReason(body) : 'other'
  throw new GoogleCalendarError(reason, `Google Calendar API ${res.status}: ${JSON.stringify(body)}`)
}

/** 次のページがあるあいだ読み続ける */
async function getAllPages<T>(path: string, params: Record<string, string>, token: string): Promise<T[]> {
  const items: T[] = []
  let pageToken: string | undefined
  // 念のため、ページの数に上限を設ける（1ページ最大 2500 件）
  for (let page = 0; page < 20; page += 1) {
    const res = await getJson<{ items?: T[]; nextPageToken?: string }>(
      path,
      pageToken ? { ...params, pageToken } : params,
      token,
    )
    items.push(...(res.items ?? []))
    pageToken = res.nextPageToken
    if (!pageToken) break
  }
  return items
}

/** カレンダーの一覧（自分のカレンダーと、登録しているカレンダー） */
export function fetchCalendarList(token: string): Promise<ApiCalendar[]> {
  return getAllPages<ApiCalendar>(
    '/users/me/calendarList',
    { maxResults: '250', fields: 'items(id,summary,summaryOverride,primary,selected,hidden),nextPageToken' },
    token,
  )
}

/**
 * 1つのカレンダーの、start〜end（日本時間、両端の日を含む）にかかる予定。繰り返しの予定は1回ずつに分けて受け取る。
 * 読めないカレンダー（一覧にあるのに消された・権限がなくなった）は空にする。
 */
export async function fetchEvents(token: string, calendarId: string, start: ISODate, end: ISODate): Promise<ApiEvent[]> {
  const params = {
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '2500',
    // timeMin は予定の終わり、timeMax は予定の始まりと比べる（どちらも含まない）
    timeMin: `${start}T00:00:00+09:00`,
    timeMax: `${addDays(end, 1)}T00:00:00+09:00`,
    timeZone: 'Asia/Tokyo',
    fields: 'items(id,status,summary,eventType,start,end,attendees(self,responseStatus)),nextPageToken',
  }
  try {
    return await getAllPages<ApiEvent>(`/calendars/${encodeURIComponent(calendarId)}/events`, params, token)
  } catch (e) {
    if (e instanceof GoogleCalendarError && e.reason === 'other') {
      console.warn(`カレンダー ${calendarId} を読めませんでした`, e)
      return []
    }
    throw e
  }
}
