/** 日本時間の日付。`YYYY-MM-DD` 形式の文字列（文字列の大小比較で日付の前後が判定できる） */
export type ISODate = string

/**
 * 教材の種類。周回系（問題集・教科書・ノートなど）・暗記系（単語帳など）。
 * v0.4〜v0.9 にあった「復習系」は v0.10 で周回系にまとめた（もともと同じ仕組み。保存された 'review' は周回系として読む）。
 */
export type MaterialKind = 'cycle' | 'memorize'

export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = {
  cycle: '周回系',
  memorize: '暗記系',
}

/** 単元（units）を持つ種類か。周回系は単元、暗記系は範囲（ranges） */
export function hasUnits(kind: MaterialKind): boolean {
  return kind !== 'memorize'
}

/** 教材（users/{uid}/materials/{id}） */
export interface Material {
  id: string
  name: string
  subject: string
  kind: MaterialKind
  archived: boolean
  /** 本棚での並び順（v0.4〜。小さいほど上）。v0.3 までの教材にはないので createdAt で補う */
  order: number
  /** 暗記系で、範囲ごとに何周するか（v0.6〜）。周回系では使わない。ないときは DEFAULT_TARGET_LAPS */
  targetLaps: number
  /** ミリ秒（Firestore では Timestamp） */
  createdAt: number
}

/** 暗記系の目標の周回数の初期値 */
export const DEFAULT_TARGET_LAPS = 3

/** 周回系の単元（materials/{materialId}/units/{id}）。materialId はパスから補う */
export interface Unit {
  id: string
  materialId: string
  name: string
  order: number
  /** 完了した周回数（未着手=0、1周目完了=1） */
  lapCount: number
  /** 残っている印の数（未着手なら null） */
  remainingMarks: number | null
  graduated: boolean
  lastDoneAt: ISODate | null
}

/** v0.5 までの暗記の完了で入力した 知・半知・未知 の数（アーカイブの記録として表示するだけ） */
export interface MemorizeResult {
  known: number
  half: number
  unknown: number
}

/**
 * 暗記系の範囲（materials/{materialId}/ranges/{id}）。materialId はパスから補う。
 * v0.6〜：間隔を広げる復習をやめ、範囲ごとに「何周したか」を数える。教材の目標の周回数に届いたら、その範囲は完了。
 * いつやるかは、カレンダーで日付に割り当てる（v0.5 までの started・step・nextReviewAt・lastResult は使わない）。
 */
export interface Range {
  id: string
  materialId: string
  label: string
  order: number
  /** 終えた周回数（v0.6〜。それより前の範囲は 0） */
  lapCount: number
  /** 最後に終えた日（v0.6〜） */
  lastDoneAt: ISODate | null
}

export interface UnitRef {
  materialId: string
  unitId: string
}

export interface RangeRef {
  materialId: string
  rangeId: string
}

/**
 * 予定（users/{uid}/exams/{id}）。試験だけでなく、大会・旅行・趣味など日付のある目標を登録する。
 * 保存先とフィールド名は v0.1 の「試験」のまま（既存のデータをそのまま使うため）。
 */
export interface Exam {
  id: string
  name: string
  /** 種類（定期考査・模試・資格・大会・旅行・趣味 など。自由入力） */
  category: string
  date: ISODate
  /** 範囲に入れた周回系の単元 */
  unitRefs: UnitRef[]
  /** 範囲に入れた暗記系の範囲（v0.2〜）。未開始なら開始する */
  rangeRefs: RangeRef[]
  /** 何日前までに仕上げるか（v0.2〜）。null なら設定の examLeadDays を使う */
  leadDays: number | null
}

export type TaskType = 'first' | 'cycle' | 'exam' | 'redo' | 'memorize' | 'assignment'

export type TaskStatus = 'open' | 'done'

/** 完了時に入力した値（仕様への追加：周回ごとの記録を残すため） */
export type TaskResult = { remainingMarks: number } | MemorizeResult

/** 完了する前の単元・範囲の記録（v0.5〜。範囲は v0.6〜）。チェックを外したときに、これに戻す */
export interface CompletionBefore {
  unit?: Pick<Unit, 'lapCount' | 'remainingMarks' | 'graduated' | 'lastDoneAt'>
  range?: Pick<Range, 'lapCount' | 'lastDoneAt'>
}

/** タスク（users/{uid}/tasks/{id}） */
export interface Task {
  id: string
  type: TaskType
  title: string
  materialId: string | null
  unitId: string | null
  rangeId: string | null
  /** このタスクに紐づく試験（重複をまとめた結果、複数になりうる） */
  examIds: string[]
  dueDate: ISODate
  status: TaskStatus
  /** ミリ秒（Firestore では Timestamp） */
  completedAt: number | null
  /** ミリ秒（Firestore では Timestamp）。仕様への追加：同順位の並びを安定させるため */
  createdAt: number
  result: TaskResult | null
  /** 「今日やる」と選んだ日（v0.4〜）。この日が今日なら、期限が先でも今日のチェックリストに出す。期限は変えない */
  plannedFor: ISODate | null
  /** 完了したのが何周目か（v0.5〜。周回系の単元のタスクだけ。それ以外と未完了は null） */
  lap: number | null
  /** 完了する前の単元・範囲の記録（v0.5〜。チェックを外すときに使う。単元も範囲もないタスクと未完了は null） */
  before: CompletionBefore | null
  /** このタスクを自動で作った完了のタスクID（v0.5〜。完了で次の周回・復習を作ったとき。チェックを外したら消す） */
  createdBy: string | null
  /** アーカイブへ送った（v0.5〜）。完了済みは、完了した日が終わるか、これが true になるとリストから消えてアーカイブに入る */
  archived: boolean
}

/** 新しく作るタスク。id・createdAt・status などは保存時に data 層が補う */
export type NewTask = Pick<Task, 'type' | 'title' | 'materialId' | 'unitId' | 'rangeId' | 'examIds' | 'dueDate'> & {
  /** 完了で自動に作るとき、その完了したタスクのID */
  createdBy?: string
}

/** 設定（users/{uid}/settings/main）。v0.6 で暗記の復習間隔（memorizeIntervals）はなくした（暗記は目標の周回数とカレンダーで決める） */
export interface Settings {
  cycleIntervalDays: number
  examLeadDays: number
}

export const DEFAULT_SETTINGS: Settings = {
  cycleIntervalDays: 7,
  examLeadDays: 3,
}

/**
 * タスクの種類の名前。周回系の単元のタスク（first / cycle / exam）は、
 * 画面では「何周目か」で表示する（labels.ts の taskLabel）。ここの名前は単元が見つからないときの予備。
 */
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  assignment: '課題',
  first: '一周目',
  // 予定（試験・大会など）に向けて、周回中の単元を仕上げるタスク
  exam: '仕上げ',
  memorize: '暗記',
  cycle: '周回',
  redo: '解き直し',
}

// ===== メモ（v0.8〜、Google Keep のようなメモ） =====

/** メモの色（Keep の暗いテーマの色に、紺を足したもの）。'default' は色なし */
export type NoteColor =
  | 'default'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'teal'
  | 'blue'
  | 'navy'
  | 'purple'
  | 'pink'
  | 'brown'
  | 'gray'

export const NOTE_COLORS: { value: NoteColor; label: string }[] = [
  { value: 'default', label: '色なし' },
  { value: 'red', label: '赤' },
  { value: 'orange', label: 'オレンジ' },
  { value: 'yellow', label: '黄' },
  { value: 'green', label: '緑' },
  { value: 'teal', label: '青緑' },
  { value: 'blue', label: '水色' },
  { value: 'navy', label: '紺' },
  { value: 'purple', label: '紫' },
  { value: 'pink', label: 'ピンク' },
  { value: 'brown', label: '茶' },
  { value: 'gray', label: '灰' },
]

/** チェックリストのメモの1項目。indent は1段下げ（Keep の子項目） */
/** メモの背景の模様（v0.16〜）。色とは別に選べる */
export type NoteBackground = 'none' | 'ruled' | 'grid' | 'dots' | 'genko' | 'waves' | 'mountains' | 'plum' | 'stars'

export const NOTE_BACKGROUNDS: { value: NoteBackground; label: string }[] = [
  { value: 'none', label: '背景なし' },
  { value: 'ruled', label: '罫線' },
  { value: 'grid', label: '方眼' },
  { value: 'dots', label: '点' },
  { value: 'genko', label: '原稿用紙' },
  { value: 'waves', label: '波' },
  { value: 'mountains', label: '山' },
  { value: 'plum', label: '梅' },
  { value: 'stars', label: '星' },
]

export interface ChecklistItem {
  id: string
  text: string
  checked: boolean
  indent: boolean
}

/** 添付の種類：画像・手書き（どちらも JPEG）・音声 */
export type AttachmentKind = 'image' | 'drawing' | 'audio'

/**
 * メモに載せる添付の要約。本体（大きなデータ）は notes/{id}/attachments/{attId} に別に置き、メモを開いたときだけ読む。
 * 一覧に出すため、画像と手書きは小さな縮小版（thumb、JPEG の data URL）をここに持つ。
 */
export interface AttachmentSummary {
  id: string
  kind: AttachmentKind
  thumb: string | null
  width: number | null
  height: number | null
  durationSec: number | null
}

/** メモ（users/{uid}/notes/{id}） */
export interface Note {
  id: string
  /** テキストのメモか、チェックリストのメモか */
  kind: 'text' | 'checklist'
  title: string
  /** テキストのメモの本文（書式つき。見出し・太字・斜体・下線だけを許した HTML） */
  html: string
  /** 本文の書式なしの文字（検索と、チェックリストへの切り替えに使う） */
  text: string
  items: ChecklistItem[]
  color: NoteColor
  /** 背景の模様（v0.16〜） */
  background: NoteBackground
  pinned: boolean
  archived: boolean
  /** ゴミ箱に入れた時刻（ミリ秒）。7日たつと完全に削除する。ゴミ箱でなければ null */
  trashedAt: number | null
  labelIds: string[]
  /** ひも付けた教材・予定 */
  materialIds: string[]
  examIds: string[]
  attachments: AttachmentSummary[]
  /** 並び順（小さいほど上）。新しいメモは −作った時刻 なので上に来る */
  order: number
  createdAt: number
  updatedAt: number
}

/** メモのラベル（users/{uid}/noteLabels/{id}） */
export interface NoteLabel {
  id: string
  name: string
  createdAt: number
}

// ---- Google カレンダー（v0.12〜、読み込んで表示するだけ） ----

/** Google カレンダーから読み込んだ予定（表示するための写し）。日付・時刻は日本時間 */
export interface GoogleEvent {
  /** Google の予定のID（繰り返しの予定は1回ずつ別のID） */
  id: string
  calendarId: string
  title: string
  startDate: ISODate
  /** 最後の日（その日を含む） */
  endDate: ISODate
  /** 始まる時刻 `HH:mm`。終日の予定は null */
  startTime: string | null
  /** 終わる時刻 `HH:mm`（終日の予定と、終わりのない予定は null。`00:00` は前の日の 24:00） */
  endTime: string | null
}

/** 読み込むカレンダー（Google のカレンダーの一覧のうち、Google で非表示にしていないもの） */
export interface GoogleCalendarInfo {
  id: string
  name: string
  primary: boolean
  /** アプリで表示するか（初めは、Google カレンダーで表示しているもの） */
  shown: boolean
}

/** users/{uid}/googleCalendar/main：最後に同期したときの写し（v0.12〜） */
export interface GoogleCalendarCache {
  /** ミリ秒（Firestore では Timestamp） */
  syncedAt: number
  /** 読み込んだ期間（両端を含む） */
  rangeStart: ISODate
  rangeEnd: ISODate
  calendars: GoogleCalendarInfo[]
  events: GoogleEvent[]
  /** 保存の上限に収まらず、遠い先の予定を省いた */
  truncated: boolean
}

// ---- 繰り返し（v0.14〜、ToDo と予定で共通。Google カレンダーの「カスタムの繰り返し」と同じ項目） ----

export type RepeatFreq = 'day' | 'week' | 'month' | 'year'

export type RepeatEnd = { type: 'never' } | { type: 'until'; date: ISODate } | { type: 'count'; count: number }

export interface RepeatRule {
  freq: RepeatFreq
  /** 何日・週・か月・年ごとか（1以上） */
  interval: number
  /** 週ごとのときの曜日（0=日 〜 6=土）。それ以外では空 */
  weekdays: number[]
  /** 月ごとのとき：day は同じ日にち、nth は第N曜日、last は最後の曜日（始まりの日から決める） */
  monthly: 'day' | 'nth' | 'last'
  end: RepeatEnd
}

// ---- ToDo（v0.14〜、Google ToDo リストと同じ使い方。学習のタスク Task とは別） ----

/** リストの中の並べ方 */
export type TodoSort = 'manual' | 'date' | 'deadline' | 'starred' | 'title'

/** ToDo のリスト（users/{uid}/todoLists/{id}）。「マイタスク」（id は default）は、なくてもあるものとして扱う */
export interface TodoList {
  id: string
  name: string
  order: number
  sort: TodoSort
  createdAt: number
}

/** ToDo（users/{uid}/todos/{id}） */
export interface Todo {
  id: string
  listId: string
  /** サブタスクなら親の ToDo（入れ子は1段だけ） */
  parentId: string | null
  title: string
  details: string
  /** やる日。時刻は date があるときだけ */
  date: ISODate | null
  /** `HH:mm`。終日なら null */
  time: string | null
  /** 期限（締切）。やる日とは別に決められる */
  deadline: ISODate | null
  repeat: RepeatRule | null
  /** 繰り返しの始まりの日（間隔や「第N曜日」を数える元） */
  repeatStart: ISODate | null
  starred: boolean
  starredAt: number | null
  done: boolean
  completedAt: number | null
  /** 繰り返しで自動に作ったとき、その前の回の ToDo */
  createdFrom: string | null
  /** メモのリマインダーとして作ったとき、そのメモ（v0.16〜） */
  noteId: string | null
  /** 小さいほど上 */
  order: number
  createdAt: number
  updatedAt: number
}

// ---- カレンダーの予定（v0.15〜、Google カレンダーと同じ使い方。範囲つきの「試験・目標」は Exam のまま） ----

/** 予定の色（Google カレンダーと同じ11色＋アプリの金茶） */
export type EventColor =
  | 'gold'
  | 'tomato'
  | 'flamingo'
  | 'tangerine'
  | 'banana'
  | 'sage'
  | 'basil'
  | 'peacock'
  | 'blueberry'
  | 'lavender'
  | 'grape'
  | 'graphite'

export const EVENT_COLORS: { value: EventColor; label: string }[] = [
  { value: 'gold', label: '金茶' },
  { value: 'tomato', label: 'トマト' },
  { value: 'flamingo', label: 'フラミンゴ' },
  { value: 'tangerine', label: 'ミカン' },
  { value: 'banana', label: 'バナナ' },
  { value: 'sage', label: 'セージ' },
  { value: 'basil', label: 'バジル' },
  { value: 'peacock', label: 'ピーコック' },
  { value: 'blueberry', label: 'ブルーベリー' },
  { value: 'lavender', label: 'ラベンダー' },
  { value: 'grape', label: 'ブドウ' },
  { value: 'graphite', label: 'グラファイト' },
]

/** 自分のカレンダーのほかに、カレンダーで色を付けられる種類（v0.17〜） */
export type CalendarLayerKey = 'exam' | 'todo' | 'assignment' | 'cycle' | 'memorize'

/**
 * カレンダーでの色（users/{uid}/settings/calendar、v0.17〜）。選んでいないものは入れない（元の見た目のまま）。
 * google は Google のカレンダーID、lists は ToDo のリストID ごと（リストの色がなければ layers.todo）。
 */
export interface CalendarColors {
  layers: Partial<Record<CalendarLayerKey, EventColor>>
  google: Record<string, EventColor>
  lists: Record<string, EventColor>
}

export const NO_CALENDAR_COLORS: CalendarColors = { layers: {}, google: {}, lists: {} }

/** 自分のカレンダー（users/{uid}/calendars/{id}）。「マイカレンダー」（default）と「誕生日」（birthday）は、なくてもあるものとして扱う */
export interface CalendarInfo {
  id: string
  name: string
  color: EventColor
  order: number
  createdAt: number
}

/** 予定（users/{uid}/events/{id}） */
export interface CalendarEvent {
  id: string
  calendarId: string
  title: string
  startDate: ISODate
  /** 最後の日（その日を含む） */
  endDate: ISODate
  /** `HH:mm`。終日なら null */
  startTime: string | null
  endTime: string | null
  location: string
  description: string
  /** null ならカレンダーの色 */
  color: EventColor | null
  /** 何分前に知らせるか。終日は、始まりの日の 0:00 から数える（当日の朝9時は −540） */
  reminders: number[]
  /** 予定ありか（予定なし＝空き時間として扱う） */
  busy: boolean
  repeat: RepeatRule | null
  /** 繰り返しから外した回の日付 */
  exdates: ISODate[]
  /** 繰り返しの1回だけを直した予定なら、元の予定と、元の回の日付 */
  seriesId: string | null
  originalDate: ISODate | null
  createdAt: number
  updatedAt: number
}
