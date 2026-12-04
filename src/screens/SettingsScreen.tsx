import { useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { signOutUser } from '../firebase.ts'
import { resetAllData, saveSettings } from '../data/commands.ts'
import { collectAllData, downloadJson } from '../data/exportData.ts'
import { useData } from '../data/store.tsx'
import { validateSettings } from '../domain/settings.ts'
import type { Settings } from '../domain/types.ts'
import { useNav } from '../hooks/useNav.ts'
import { useToday } from '../hooks/useToday.ts'
import { Sheet } from '../components/Sheet.tsx'
import { useToast } from '../components/Toast.tsx'
import { Button, Chevron, Field, ScreenTitle, SectionHeader, inputBaseClass, inputClass } from '../components/ui.tsx'

// 設定（v0.6 で見た目を整理。暗記の復習間隔はなくした：暗記は教材ごとの目標の周回数とカレンダーで決める）
// v0.7：いちばん下に「リセット」（全データを消す。シートを開き、「リセット」と入力してから実行する）

/** 設定の1つのまとまり（カードに行を並べる） */
function Group({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section>
      <SectionHeader>{title}</SectionHeader>
      <div className="divide-y divide-stone-200/60 overflow-hidden rounded-3xl bg-surface ring-1 ring-stone-200/80">{children}</div>
      {note && <p className="mt-2 px-2 text-xs leading-relaxed text-stone-500">{note}</p>}
    </section>
  )
}

/** 日数を入れる行 */
function DaysRow({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-4 px-5 py-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">{hint}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <input
          className={`${inputBaseClass} num w-20 text-right`}
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
        />
        <span className="text-sm text-stone-600">日</span>
      </span>
    </label>
  )
}

function TaskSettings() {
  const { uid, settings } = useData()
  const toast = useToast()
  const [cycle, setCycle] = useState(String(settings.cycleIntervalDays))
  const [lead, setLead] = useState(String(settings.examLeadDays))

  const draft: Settings = {
    cycleIntervalDays: /^\d+$/.test(cycle) ? Number(cycle) : NaN,
    examLeadDays: /^\d+$/.test(lead) ? Number(lead) : NaN,
  }
  const error = validateSettings(draft)
  const changed = draft.cycleIntervalDays !== settings.cycleIntervalDays || draft.examLeadDays !== settings.examLeadDays

  function handleSave() {
    saveSettings(uid, draft)
    toast('設定を保存しました')
  }

  return (
    <Group
      title="タスクの作り方"
      note="変更は、これから作るタスクに使われます（作成済みのタスクの期限は変わりません）。暗記の周回数は、本棚の教材ごとに決めます。"
    >
      <DaysRow label="定例周回の間隔" hint="周回系・復習系の単元を完了してから、次の周までの日数（初期値 7）" value={cycle} onChange={setCycle} />
      <DaysRow
        label="予定の何日前までに仕上げるか"
        hint="新しい予定の最初の値（初期値 3）。予定ごとに変えられます"
        value={lead}
        onChange={setLead}
      />
      {(changed || error) && (
        <div className="flex items-center gap-3 bg-stone-50 px-5 py-3">
          <p className={`min-w-0 flex-1 text-xs ${error ? 'text-red-700' : 'text-stone-500'}`}>{error ?? '変更があります'}</p>
          <Button className="px-5" disabled={!changed || !!error} onClick={handleSave}>
            保存
          </Button>
        </div>
      )}
    </Group>
  )
}

/** 全データを JSON に書き出す（バックアップの行と、リセットの前に使う） */
function useExportJson(): { busy: boolean; run: () => Promise<void> } {
  const { uid } = useData()
  const today = useToday()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    try {
      const data = await collectAllData(uid)
      downloadJson(data, `study-plan-${today}.json`)
      toast('書き出しました')
    } catch (e) {
      console.error(e)
      toast('書き出しに失敗しました', 'error')
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

function ExportRow() {
  const { busy, run: handleExport } = useExportJson()

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={busy}
      className="flex w-full items-center gap-4 px-5 py-4 text-left transition active:bg-stone-50 disabled:opacity-50 pc:hover:bg-stone-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{busy ? '書き出し中…' : '全データを JSON で書き出す'}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">
          教材・単元・範囲・予定・タスク（完了済みを含む）・設定をすべて1つのファイルに
        </span>
      </span>
      <Chevron direction="right" className="h-4 w-4 text-stone-400" />
    </button>
  )
}

export function SettingsScreen({ user }: { user: User }) {
  const nav = useNav()
  return (
    <div className="pc:max-w-2xl">
      <ScreenTitle>設定</ScreenTitle>
      <div className="space-y-8">
        <button
          type="button"
          onClick={() => nav('guide')}
          className="flex w-full items-center gap-4 rounded-3xl bg-surface px-5 py-4 text-left ring-1 ring-stone-200/70 transition active:scale-[0.99] pc:hover:bg-stone-100"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-semibold tracking-wide">使い方</span>
            <span className="block text-xs text-stone-500">勉強の流れを図で見る</span>
          </span>
          <Chevron direction="right" className="h-5 w-5 text-stone-400" />
        </button>

        <TaskSettings />

        <Group title="バックアップ">
          <ExportRow />
        </Group>

        <Group title="アカウント">
          <div className="px-5 py-4">
            <p className="text-xs text-stone-500">ログイン中</p>
            <p className="mt-0.5 truncate text-sm font-semibold">{user.email ?? user.displayName ?? '（不明）'}</p>
          </div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full px-5 py-4 text-left text-sm font-semibold text-red-700 transition active:bg-red-50 pc:hover:bg-red-50/60"
          >
            ログアウト
          </button>
        </Group>

        <ResetGroup />

        <p className="num text-center text-xs tracking-wider text-stone-400">学習ワークフロー v{__APP_VERSION__}</p>
      </div>
    </div>
  )
}

/** 確認のために入力してもらう言葉 */
const RESET_WORD = 'リセット'

/** 設定のいちばん下：全データのリセット（v0.7〜） */
function ResetGroup() {
  const [open, setOpen] = useState(false)
  return (
    <Group title="リセット" note="教材・予定・タスク・メモ・設定をすべて消して、使い始めの状態に戻します。元に戻せません。">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition active:bg-red-50 pc:hover:bg-red-50/60"
      >
        <span className="min-w-0 flex-1 text-sm font-semibold text-red-700">全データを消してリセット</span>
        <Chevron direction="right" className="h-4 w-4 text-stone-400" />
      </button>
      {open && <ResetSheet onClose={() => setOpen(false)} />}
    </Group>
  )
}

/**
 * リセットの確認（押し間違えを防ぐため2段階）：シートで消えるものを確かめ、「リセット」と入力して初めて実行できる。
 * 消し残しがないようサーバーの一覧を読んで消すので、インターネットにつながっているときだけ実行できる。
 */
function ResetSheet({ onClose }: { onClose: () => void }) {
  const { uid, materials, exams, openTasks, notes } = useData()
  const toast = useToast()
  const exporter = useExportJson()
  const [word, setWord] = useState('')
  const [running, setRunning] = useState(false)
  const ready = word.trim() === RESET_WORD && !running

  async function handleReset() {
    if (!navigator.onLine) {
      toast('インターネットにつながっているときだけリセットできます', 'error')
      return
    }
    setRunning(true)
    try {
      await resetAllData(uid)
      toast('全データを消しました')
      onClose()
    } catch (e) {
      console.error(e)
      toast('リセットできませんでした。インターネットにつながっているか確かめてください', 'error')
      setRunning(false)
    }
  }

  return (
    <Sheet
      title="全データを消す"
      subtitle="リセット"
      onClose={running ? () => {} : onClose}
      footer={
        <Button variant="danger" className="w-full py-3" disabled={!ready} onClick={handleReset}>
          {running ? '消しています…' : 'すべて消してリセットする'}
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="rounded-2xl bg-red-50 px-4 py-3.5 ring-1 ring-red-200">
          <p className="text-sm font-semibold text-red-700">この操作は元に戻せません</p>
          <ul className="mt-2 space-y-1 text-sm text-stone-600">
            <li>教材 {materials.length}冊（単元・範囲・周回の記録を含む）</li>
            <li>予定 {exams.length}件</li>
            <li>タスク すべて（未完了 {openTasks.length}件と、完了済み・アーカイブ）</li>
            <li>メモ {notes.length}件（ラベル・画像・手書き・録音を含む）</li>
            <li>設定（初期値に戻ります）</li>
          </ul>
          <p className="mt-2 text-xs text-stone-500">スマホ版・PC版などの表示の好みは、この端末に残ります。</p>
        </div>

        <div>
          <p className="mb-2 text-sm text-stone-600">念のため、先にバックアップを取っておくと安心です。</p>
          <Button variant="secondary" className="w-full" disabled={exporter.busy || running} onClick={exporter.run}>
            {exporter.busy ? '書き出し中…' : '全データを JSON で書き出す'}
          </Button>
        </div>

        <Field label={`確認のため「${RESET_WORD}」と入力してください`}>
          <input
            className={inputClass}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder={RESET_WORD}
            autoComplete="off"
            aria-label="確認の言葉"
            disabled={running}
          />
        </Field>
      </div>
    </Sheet>
  )
}
