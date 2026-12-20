/**
 * 画面。guide（使い方）はタブバーには出さず、ホーム・設定の画面から開く。
 * v0.6 で「今日」と「予定」をまとめて「ホーム」にした（古い #today・#exams は Shell でホームに読み替える）。
 * v0.11 で「カレンダー」をホームの次に足した（ホームのカレンダーはそのまま）。
 */
export type TabKey = 'home' | 'calendar' | 'lists' | 'shelf' | 'notes' | 'archive' | 'settings' | 'guide'

export const TAB_KEYS: TabKey[] = ['home', 'calendar', 'lists', 'shelf', 'notes', 'archive', 'settings', 'guide']

const TABS: { key: Exclude<TabKey, 'guide'>; label: string; icon: string }[] = [
  // 家
  { key: 'home', label: 'ホーム', icon: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z' },
  // 暦（v0.11〜：月のカレンダー）
  { key: 'calendar', label: 'カレンダー', icon: 'M5 5.5h14a.5.5 0 0 1 .5.5v13.5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V6a.5.5 0 0 1 .5-.5ZM4.5 10h15M8.5 3.5v4M15.5 3.5v4M8 13.5h1.5M11.25 13.5h1.5M14.5 13.5H16M8 16.5h1.5M11.25 16.5h1.5' },
  // 並んだリスト（ボード）
  { key: 'lists', label: 'リスト', icon: 'M4.5 4h4a.5.5 0 0 1 .5.5v15a.5.5 0 0 1-.5.5h-4a.5.5 0 0 1-.5-.5v-15a.5.5 0 0 1 .5-.5Zm5.5 0h4a.5.5 0 0 1 .5.5v9a.5.5 0 0 1-.5.5h-4a.5.5 0 0 1-.5-.5v-9A.5.5 0 0 1 10 4Zm5.5 0h4a.5.5 0 0 1 .5.5v12a.5.5 0 0 1-.5.5h-4a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5Z' },
  // 本
  { key: 'shelf', label: '本棚', icon: 'M5 4h4v16H5zM10 4h4v16h-4zM15.5 4.8l3.8-1 3.1 15.4-3.8 1z' },
  // 電球（v0.8〜：メモ。Keep と同じ形）
  { key: 'notes', label: 'メモ', icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z' },
  // 箱（完了済みのタスクと、解き終えた教材）
  { key: 'archive', label: 'アーカイブ', icon: 'M3.5 4.5h17v4h-17zM5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4' },
  // 歯車
  {
    key: 'settings',
    label: '設定',
    icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7.5 7.5 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z',
  },
]

function TabIcon({ path, active, className }: { path: string; active: boolean; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  )
}

/** スマホ版：画面の下のタブ。今いる画面には下に小さな点 */
export function TabBar({ current, onChange }: { current: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-paper/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <ul className="mx-auto grid max-w-lg grid-cols-7">
        {TABS.map((tab) => {
          const active = tab.key === current
          return (
            <li key={tab.key}>
              <button
                type="button"
                onClick={() => onChange(tab.key)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full flex-col items-center gap-0.5 pt-2 pb-2.5 text-[10px] tracking-tighter whitespace-nowrap transition active:scale-95 ${
                  active ? 'font-semibold text-navy-700' : 'text-stone-400'
                }`}
              >
                <TabIcon path={tab.icon} active={active} className="h-[22px] w-[22px]" />
                {tab.label}
                <span
                  className={`absolute bottom-1 h-1 w-1 rounded-full bg-navy-600 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`}
                  aria-hidden
                />
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** PC版：画面の左のメニュー。中身はタブと同じ */
export function SideNav({ current, onChange }: { current: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <nav className="fixed inset-y-0 left-0 z-20 flex w-60 flex-col border-r border-stone-200 bg-stone-50 px-4 py-7">
      <div className="flex items-center gap-3 px-2 pb-8">
        <img src="/icon.svg" alt="" className="h-9 w-9 rounded-xl" />
        <div>
          <p className="text-sm leading-tight font-semibold tracking-wide">学習ワークフロー</p>
          <p className="text-[11px] text-stone-400">周回と暗記のToDo</p>
        </div>
      </div>
      <ul className="space-y-1">
        {TABS.map((tab) => {
          const active = tab.key === current
          return (
            <li key={tab.key}>
              <button
                type="button"
                onClick={() => onChange(tab.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                  active ? 'bg-navy-100 font-semibold text-ink' : 'text-stone-500 hover:bg-stone-100 hover:text-stone-800'
                }`}
              >
                <TabIcon path={tab.icon} active={active} className="h-[18px] w-[18px]" />
                {tab.label}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="num mt-auto px-3 text-xs text-stone-400">v{__APP_VERSION__}</p>
    </nav>
  )
}
