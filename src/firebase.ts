import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  disableNetwork,
  enableNetwork,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'
import { USE_EMULATOR, firebaseOptions } from './config.ts'

export const app = initializeApp(firebaseOptions)
export const auth = getAuth(app)

// オフラインでも読み書きできるよう、IndexedDB に永続キャッシュする（複数タブで共有）
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (USE_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  // 開発中の動作確認用（エミュレータ接続時だけ）：オフラインの切り替えと「今日」の差し替え
  Object.assign(window, {
    __studyPlanDebug: {
      goOffline: () => disableNetwork(db),
      goOnline: () => enableNetwork(db),
      setToday: (date?: string) => {
        if (date) sessionStorage.setItem('debugToday', date)
        else sessionStorage.removeItem('debugToday')
        window.dispatchEvent(new Event('studyplan:today-changed'))
      },
    },
  })
}

/**
 * アプリと認証ページが同じドメイン（Firebase Hosting で配信）ならリダイレクト方式にする。
 * iOS のホーム画面アプリではポップアップが戻ってこないため。開発中などはポップアップ方式。
 */
function prefersRedirect(): boolean {
  return !USE_EMULATOR && window.location.hostname === firebaseOptions.authDomain
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  if (prefersRedirect()) {
    await signInWithRedirect(auth, provider)
  } else {
    await signInWithPopup(auth, provider)
  }
}

// ---- Google カレンダーを読む許可（v0.12〜） ----

/** カレンダーの一覧と予定を読むだけの許可 */
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
/** リダイレクト方式で許可をもらいに行ったしるし（戻ってきたら getRedirectResult でアクセストークンを受け取る） */
const CALENDAR_REDIRECT_KEY = 'googleCalendarRedirect'

/**
 * ログイン中のアカウントで、Google カレンダーを読む許可をもらい、アクセストークン（1時間ほど使える）を返す。
 * サーバーがないので更新用のトークンは持たず、切れたらもう一度これを呼ぶ。
 * リダイレクト方式では画面が Google に移るので戻らない（戻ってきたら takeCalendarRedirectToken）。
 */
export async function requestCalendarAccess(): Promise<string> {
  const user = auth.currentUser
  if (!user) throw new Error('ログインしていません')
  const provider = new GoogleAuthProvider()
  provider.addScope(CALENDAR_SCOPE)
  if (user.email) provider.setCustomParameters({ login_hint: user.email })
  if (prefersRedirect()) {
    sessionStorage.setItem(CALENDAR_REDIRECT_KEY, '1')
    await reauthenticateWithRedirect(user, provider)
    return new Promise<string>(() => {})
  }
  const result = await reauthenticateWithPopup(user, provider)
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken
  if (!token) throw new Error('アクセストークンを受け取れませんでした')
  return token
}

/**
 * リダイレクト方式で許可をもらって戻ってきたときのアクセストークン（それ以外のときは null）。
 * 許可されなかった・別のアカウントを選んだときはエラーを投げる。
 */
export async function takeCalendarRedirectToken(): Promise<string | null> {
  if (!sessionStorage.getItem(CALENDAR_REDIRECT_KEY)) return null
  sessionStorage.removeItem(CALENDAR_REDIRECT_KEY)
  const result = await getRedirectResult(auth)
  return result ? (GoogleAuthProvider.credentialFromResult(result)?.accessToken ?? null) : null
}

/** エミュレータ接続時だけ使う、テスト用アカウントでのログイン（Auth エミュレータは署名なしのトークンを受け付ける） */
export async function signInAsTestUser(name: string): Promise<void> {
  if (!USE_EMULATOR) throw new Error('テスト用ログインはエミュレータ接続時だけ使えます')
  const token = JSON.stringify({ sub: `test-${name}`, email: `${name}@example.com`, email_verified: true })
  await signInWithCredential(auth, GoogleAuthProvider.credential(token))
}

/** リダイレクト方式でログインから戻ってきたときのエラーを拾う（成功時は onAuthStateChanged が知らせる） */
export async function takeRedirectError(): Promise<unknown> {
  try {
    await getRedirectResult(auth)
    return null
  } catch (error) {
    return error
  }
}

export function signOutUser(): Promise<void> {
  return signOut(auth)
}
