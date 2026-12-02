import type { ReactNode } from 'react'
import { useData } from '../data/store.tsx'
import { openTasksForRange, rangeKey, unitKey } from '../domain/lookup.ts'
import { formatShortDate } from '../domain/date.ts'
import { MATERIAL_KIND_LABEL, hasUnits, type Material, type Range, type Task, type Unit } from '../domain/types.ts'
import { UnitStatus } from './UnitStatus.tsx'
import { Badge, EmptyState } from './ui.tsx'

interface PickerItem {
  key: string
  label: string
  status: ReactNode
}

/** 教材ごとにチェックボックスで選ぶ一覧（単元・範囲で共通） */
function GroupedPicker({
  groups,
  selected,
  onChange,
}: {
  groups: { material: Material; items: PickerItem[] }[]
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
}) {
  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(selected)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    onChange(next)
  }

  return (
    <div className="space-y-3">
      {groups.map(({ material, items }) => {
        const keys = items.map((i) => i.key)
        const count = keys.filter((k) => selected.has(k)).length
        const all = count === keys.length
        return (
          <details key={material.id} open className="overflow-hidden rounded-2xl bg-surface ring-1 ring-stone-200/80">
            <summary className="flex cursor-pointer items-center gap-2 bg-stone-50 px-3.5 py-2.5 text-sm font-semibold">
              <span className="min-w-0 flex-1 truncate">
                {material.name}
                <span className="ml-1.5 text-[11px] font-normal text-stone-500">{MATERIAL_KIND_LABEL[material.kind]}</span>
              </span>
              {count > 0 && <span className="text-xs font-medium text-ink">{count}件選択</span>}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  toggle(keys, !all)
                }}
                className="rounded-md px-2 py-0.5 text-xs font-medium text-stone-700 ring-1 ring-stone-300 active:bg-stone-100"
              >
                {all ? 'すべて外す' : 'すべて選ぶ'}
              </button>
            </summary>
            <ul className="divide-y divide-stone-200/60">
              {items.map((item) => (
                <li key={item.key}>
                  <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 active:bg-stone-50 pc:hover:bg-stone-50">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-ink"
                      checked={selected.has(item.key)}
                      onChange={(e) => toggle([item.key], e.target.checked)}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{item.label}</span>
                    {item.status}
                  </label>
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </div>
  )
}

/**
 * 教材ごとに単元をチェックボックスで選ぶ（一周目・解き直し・予定の範囲で共通）。周回系と復習系の教材が対象。
 * selected は unitKey（materialId/unitId）の集合。
 */
export function UnitPicker({
  selected,
  onChange,
  filter = () => true,
  emptyMessage = '選べる単元がありません。本棚で周回系・復習系の教材と単元を登録してください。',
  alwaysShowMaterialIds = [],
}: {
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  filter?: (unit: Unit) => boolean
  emptyMessage?: string
  /** アーカイブ済みでも表示する教材（編集中の予定の範囲に含まれているものなど） */
  alwaysShowMaterialIds?: string[]
}) {
  const { materials, units } = useData()
  const groups = materials
    .filter((m) => hasUnits(m.kind) && (!m.archived || alwaysShowMaterialIds.includes(m.id)))
    .map((material) => ({
      material,
      items: units
        .filter((u) => u.materialId === material.id && filter(u))
        .map((u) => ({ key: unitKey({ materialId: u.materialId, unitId: u.id }), label: u.name, status: <UnitStatus unit={u} /> })),
    }))
    .filter((g) => g.items.length > 0)

  if (groups.length === 0) return <EmptyState>{emptyMessage}</EmptyState>
  return <GroupedPicker groups={groups} selected={selected} onChange={onChange} />
}

/** 範囲の状態（v0.6〜）：何周したか／目標と、カレンダーに入れた予定の数 */
function rangeStatus(range: Range, material: Material, openTasks: Task[]): ReactNode {
  const planned = openTasksForRange(openTasks, { materialId: range.materialId, rangeId: range.id })
  const finished = range.lapCount >= material.targetLaps
  return (
    <span className="flex shrink-0 items-center gap-1">
      {planned.length > 0 && <Badge tone="outline">予定{planned.length}・次 {formatShortDate(planned[0].dueDate)}</Badge>}
      <Badge tone={finished ? 'ink' : 'plain'}>
        {range.lapCount}/{material.targetLaps}周
      </Badge>
    </span>
  )
}

/** 教材ごとに暗記の範囲をチェックボックスで選ぶ（予定の範囲・カレンダーの割り当て）。selected は rangeKey の集合 */
export function RangePicker({
  selected,
  onChange,
  filter = () => true,
  alwaysShowMaterialIds = [],
}: {
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  /** 出す範囲（カレンダーでは目標の周回数を終えた範囲を出さない） */
  filter?: (range: Range, material: Material) => boolean
  alwaysShowMaterialIds?: string[]
}) {
  const { materials, ranges, openTasks } = useData()
  const groups = materials
    .filter((m) => m.kind === 'memorize' && (!m.archived || alwaysShowMaterialIds.includes(m.id)))
    .map((material) => ({
      material,
      items: ranges
        .filter((r) => r.materialId === material.id && filter(r, material))
        .map((r) => ({
          key: rangeKey({ materialId: r.materialId, rangeId: r.id }),
          label: r.label,
          status: rangeStatus(r, material, openTasks),
        })),
    }))
    .filter((g) => g.items.length > 0)

  if (groups.length === 0) return <EmptyState>選べる暗記の範囲がありません。本棚で単語帳などを登録すると選べます。</EmptyState>
  return <GroupedPicker groups={groups} selected={selected} onChange={onChange} />
}
