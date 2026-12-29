import { useState } from 'react'
import { saveChangeSet } from '../../data/commands.ts'
import { useData } from '../../data/store.tsx'
import { viewTask, type TaskView } from '../../data/taskView.ts'
import { daysBetween, formatShortDate } from '../../domain/date.ts'
import { LIST_DEFS, LIST_GROUPS, LIST_GROUP_LABEL, doneTasksByList, tasksByList, type ListKey } from '../../domain/lists.ts'
import { setPlannedForToday } from '../../domain/manual.ts'
import type { Task } from '../../domain/types.ts'
import { useIsPc } from '../../hooks/useLayout.ts'
import { useNav } from '../../hooks/useNav.ts'
import { useToday } from '../../hooks/useToday.ts'
import { MenuSheet, type MenuOption } from '../../components/MenuSheet.tsx'
import { ArchiveButton, CheckBox, useTaskActions } from '../../components/TaskCheck.tsx'
import { useToast } from '../../components/Toast.tsx'
import { Badge, Button, PlusIcon } from '../../components/ui.tsx'
import { AddAssignmentSheet, AddFirstLapSheet, AddRedoSheet } from '../today/AddTaskSheets.tsx'
import { CompleteSheet } from '../today/CompleteSheet.tsx'
import { DoneSection, EmptyList, Fab, ListPanel, SideRow, TabStrip, usePersisted } from './board.tsx'

// 「学習」の側（v0.3 からのリスト。v0.14 で ToDo と同じ並べ方にした）。中身と完了の動きは変わらない：
// 四角で完了すると次の周が自動ででき、完了したものは今日のうちはチェックを外せる。

type AddSheet = 'first' | 'assignment' | 'redo'

const DESCRIPTION: Record<ListKey, string> = {
  assignment: '締切のある提出物',
  'cycle-lap1': '授業・課題で解く最初の1回',
  'cycle-lap2': '印の問題だけ解く。前の周を完了すると自動でできる',
  'cycle-lap3': '印の問題だけ解く。前の周を完了すると自動でできる',
  'cycle-lap4plus': '印がなくなるまでくり返す。完了すると次が自動でできる',
  'cycle-redo': '自分で決めた解き直し',
  memorize: 'カレンダーで日付を決めた暗記。四角を押すだけで完了',
}
/** そのリストで「＋」を押したときに開くもの（ないリストは選ぶ） */
const ADD: Partial<Record<ListKey, AddSheet>> = { assignment: 'assignment', 'cycle-lap1': 'first', 'cycle-redo': 'redo' }

/** 1行目に大きく出す文字と、下に小さく出す文字 */
function rowText(task: Task, view: TaskView): { title: string; sub: string } {
  if (task.type === 'assignment') return { title: task.title, sub: view.sub }
  return { title: view.unit?.name ?? view.range?.label ?? task.title, sub: view.material?.name ?? '' }
}

function StudyRow({ task, onOpen, onCheck }: { task: Task; onOpen: () => void; onCheck: () => void }) {
  const data = useData()
  const today = useToday()
  const toast = useToast()
  const view = viewTask(task, data)
  const { title, sub } = rowText(task, view)
  const planned = task.plannedFor === today
  const late = daysBetween(task.dueDate, today)

  return (
    <li className="flex items-start pr-3 pl-1">
      <button type="button" onClick={onCheck} aria-label={`「${view.heading}」を完了する`} className="flex h-11 w-11 shrink-0 items-center justify-center active:opacity-60">
        <CheckBox checked={false} />
      </button>
      <div className="min-w-0 flex-1 py-2.5">
        <button type="button" onClick={onOpen} className="block w-full text-left">
          <span className="block text-[15px] leading-snug text-ink">{title}</span>
          {sub && <span className="mt-0.5 block truncate text-[13px] text-stone-500">{sub}</span>}
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {late > 0 ? <Badge tone="danger">{late}日遅れ</Badge> : late === 0 ? <Badge tone="ink">今日</Badge> : <Badge tone="outline">{formatShortDate(task.dueDate)}</Badge>}
          {view.exams.map((e) => (
            <Badge key={e.id} tone="outline">
              {e.name}
            </Badge>
          ))}
          {task.dueDate > today && (
            <button
              type="button"
              aria-pressed={planned}
              onClick={() => {
                saveChangeSet(data.uid, setPlannedForToday(task, today, !planned))
                toast(planned ? '今日やるを外しました' : '今日のチェックリストに入れました')
              }}
              className={`ml-auto px-2.5 py-1 text-xs font-semibold ring-1 ${planned ? 'bg-navy-100 text-ink ring-navy-500' : 'text-stone-600 ring-stone-300 active:bg-stone-100'}`}
            >
              {planned ? '✓ 今日やる' : '今日やる'}
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

function StudyDoneRow({ task, onUncheck, onArchive }: { task: Task; onUncheck: () => void; onArchive: () => void }) {
  const data = useData()
  const view = viewTask(task, data)
  const { title, sub } = rowText(task, view)
  return (
    <li className="flex items-center gap-1 pr-3 pl-1">
      <button type="button" onClick={onUncheck} aria-label={`「${view.heading}」のチェックを外す`} className="flex h-11 w-11 shrink-0 items-center justify-center active:opacity-60">
        <CheckBox checked />
      </button>
      <div className="min-w-0 flex-1 py-2">
        <span className="block text-[15px] leading-snug text-stone-500 line-through">{title}</span>
        {sub && <span className="block truncate text-xs text-stone-500">{sub}</span>}
      </div>
      <ArchiveButton onClick={onArchive} />
    </li>
  )
}

export function StudyBoard() {
  const { openTasks, doneToday, units, materials } = useData()
  const today = useToday()
  const nav = useNav()
  const pc = useIsPc()
  const [tab, setTab] = usePersisted<ListKey>('studyplan.study.tab', 'assignment')
  const [hiddenLists, setHiddenLists] = usePersisted<ListKey[]>('studyplan.study.hidden', [])
  const [completing, setCompleting] = useState<Task | null>(null)
  const [adding, setAdding] = useState<AddSheet | 'choose' | null>(null)
  const actions = useTaskActions(setCompleting)

  const archived = new Set(materials.filter((m) => m.archived).map((m) => m.id))
  const open = tasksByList(openTasks, units, materials, archived)
  const done = doneTasksByList(doneToday, units, materials, today, archived)
  const current = LIST_DEFS.some((d) => d.key === tab) ? tab : 'assignment'

  function panel(key: ListKey) {
    const def = LIST_DEFS.find((d) => d.key === key)!
    return (
      <ListPanel key={key} title={def.label} count={open[key].length} actions={<span className="pr-2.5 text-xs text-stone-500">{LIST_GROUP_LABEL[def.group]}</span>}>
        <p className="-mt-1.5 px-4 pb-2 text-xs leading-relaxed text-stone-500">{DESCRIPTION[key]}</p>
        {open[key].length === 0 ? (
          <EmptyList title={done[key].length ? 'すべて完了しました' : '未完了はありません'}>
            {key === 'memorize' && (
              <button type="button" onClick={() => nav('home')} className="font-semibold text-navy-700 underline underline-offset-4">
                カレンダーで日付を割り当てる
              </button>
            )}
          </EmptyList>
        ) : (
          <ul className="pb-2">
            {open[key].map((t) => (
              <StudyRow key={t.id} task={t} onOpen={() => setCompleting(t)} onCheck={() => actions.check(t)} />
            ))}
          </ul>
        )}
        <DoneSection count={done[key].length}>
          {done[key].map((t) => (
            <StudyDoneRow key={t.id} task={t} onUncheck={() => actions.uncheck(t)} onArchive={() => actions.archive(t)} />
          ))}
          <li className="px-4 pt-1 text-xs leading-relaxed text-stone-500">今日のうちはチェックを外せます。明日になるとアーカイブに移ります</li>
        </DoneSection>
      </ListPanel>
    )
  }

  const choices: MenuOption[] = [
    { label: '授業の一周目', hint: '今日解いた範囲', icon: 'book', onClick: () => setAdding('first') },
    { label: '学校課題', hint: '締切のある提出物', icon: 'text', onClick: () => setAdding('assignment') },
    { label: '解き直し', hint: 'もう一度解く単元', icon: 'repeat', onClick: () => setAdding('redo') },
    { label: '暗記の割り当て', hint: 'ホームのカレンダーで日付を選ぶ', icon: 'calendar', onClick: () => nav('home') },
  ]
  const sheets = (
    <>
      {completing && <CompleteSheet task={completing} onClose={() => setCompleting(null)} />}
      {adding === 'choose' && <MenuSheet title="学習を追加" options={choices} onClose={() => setAdding(null)} />}
      {adding === 'first' && <AddFirstLapSheet onClose={() => setAdding(null)} />}
      {adding === 'assignment' && <AddAssignmentSheet onClose={() => setAdding(null)} />}
      {adding === 'redo' && <AddRedoSheet onClose={() => setAdding(null)} />}
    </>
  )

  if (pc) {
    const shown = LIST_DEFS.filter((d) => !hiddenLists.includes(d.key))
    return (
      <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-6">
        <nav aria-label="リスト" className="sticky top-8">
          <Button className="mb-4 flex w-full items-center justify-center gap-2" onClick={() => setAdding('choose')}>
            <PlusIcon />
            追加
          </Button>
          {LIST_GROUPS.map((group) => (
            <div key={group} className="mb-3">
              <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-stone-500">{LIST_GROUP_LABEL[group]}</p>
              {LIST_DEFS.filter((d) => d.group === group).map((d) => (
                <SideRow
                  key={d.key}
                  label={d.label}
                  checked={!hiddenLists.includes(d.key)}
                  count={open[d.key].length}
                  onClick={() => setHiddenLists(hiddenLists.includes(d.key) ? hiddenLists.filter((x) => x !== d.key) : [...hiddenLists, d.key])}
                />
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-wrap items-start gap-4 pb-4 pl-px pt-px">
          {shown.length ? shown.map((d) => panel(d.key)) : <EmptyList title="表示するリストがありません">左の一覧で、表示するリストにチェックを入れてください</EmptyList>}
        </div>
        {sheets}
      </div>
    )
  }

  return (
    <>
      <TabStrip
        current={current}
        onSelect={(key) => setTab(key as ListKey)}
        tabs={LIST_DEFS.map((d) => ({
          key: d.key,
          name: `${d.label} ${open[d.key].length}件`,
          label: (
            <>
              {d.label}
              {open[d.key].length > 0 && <span className="num ml-1.5 text-xs font-normal text-stone-500">{open[d.key].length}</span>}
            </>
          ),
        }))}
      />
      <div className="pb-16">{panel(current)}</div>
      <Fab label="学習を追加" onClick={() => setAdding(ADD[current] ?? 'choose')} />
      {sheets}
    </>
  )
}
