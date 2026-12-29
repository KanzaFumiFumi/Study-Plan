import { describe, expect, test } from 'vitest'
import {
  daysUntilPurge,
  expiredTrash,
  filterNotes,
  isNoteEmpty,
  itemsToText,
  matchesQuery,
  moveId,
  notesIn,
  notesLinkedTo,
  pinnedForHome,
  removeLabelFromNotes,
  reorderNotes,
  sortChecklist,
  splitPinned,
  textToItems,
} from './notes.ts'
import type { Note, NoteLabel } from './types.ts'

const DAY = 24 * 60 * 60 * 1000

function note(id: string, extra: Partial<Note> = {}): Note {
  return {
    id,
    kind: 'text',
    title: '',
    html: '',
    text: '',
    items: [],
    color: 'default',
    background: 'none',
    pinned: false,
    archived: false,
    trashedAt: null,
    labelIds: [],
    materialIds: [],
    examIds: [],
    attachments: [],
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

const labels: NoteLabel[] = [
  { id: 'l1', name: '数学', createdAt: 0 },
  { id: 'l2', name: 'アイデア', createdAt: 0 },
]

describe('メモの場所と並び', () => {
  const notes = [
    note('a', { order: 2 }),
    note('b', { order: 1 }),
    note('arc', { archived: true }),
    note('t1', { trashedAt: 10 }),
    note('t2', { trashedAt: 20, archived: true }),
  ]
  test('ふだん・アーカイブ・ゴミ箱に分ける（ゴミ箱が優先）', () => {
    expect(notesIn(notes, 'active').map((n) => n.id)).toEqual(['b', 'a'])
    expect(notesIn(notes, 'archived').map((n) => n.id)).toEqual(['arc'])
    expect(notesIn(notes, 'trash').map((n) => n.id)).toEqual(['t2', 't1'])
  })
  test('同じ order なら新しい順', () => {
    expect(notesIn([note('old', { createdAt: 1 }), note('new', { createdAt: 2 })], 'active').map((n) => n.id)).toEqual(['new', 'old'])
  })
  test('ピン留めを上に分ける', () => {
    const { pinned, others } = splitPinned([note('a', { pinned: true }), note('b')])
    expect([pinned.map((n) => n.id), others.map((n) => n.id)]).toEqual([['a'], ['b']])
  })
})

describe('検索とラベル', () => {
  const n = note('a', {
    title: '二次関数のまとめ',
    text: '頂点の求め方',
    items: [{ id: 'i', text: 'ヘイホウカンセイ', checked: false, indent: false }],
    labelIds: ['l1'],
  })
  test('タイトル・本文・項目・ラベル名から探す（ひらがなとカタカナ、全角と半角の違いは無視）', () => {
    expect(matchesQuery(n, '二次', labels)).toBe(true)
    expect(matchesQuery(n, '頂点', labels)).toBe(true)
    expect(matchesQuery(n, 'へいほう', labels)).toBe(true)
    expect(matchesQuery(n, '数学', labels)).toBe(true)
    expect(matchesQuery(n, '二次　頂点', labels)).toBe(true)
    expect(matchesQuery(n, '二次 英語', labels)).toBe(false)
    expect(matchesQuery(note('x', { title: 'ABC' }), 'ａｂｃ', labels)).toBe(true)
  })
  test('ラベルで絞り込む', () => {
    expect(filterNotes([n, note('b')], { labelId: 'l1', labels }).map((x) => x.id)).toEqual(['a'])
    expect(filterNotes([n, note('b')], { labelId: null, query: '', labels })).toHaveLength(2)
  })
  test('ラベルを消すと、そのラベルを外す', () => {
    expect(removeLabelFromNotes([n, note('b')], 'l1')).toEqual([{ id: 'a', labelIds: [] }])
  })
})

describe('並べ替え', () => {
  test('見えているメモの order の値どうしを入れ替える', () => {
    const visible = [note('a', { order: 10 }), note('b', { order: 20 }), note('c', { order: 30 })]
    expect(reorderNotes(visible, ['c', 'a', 'b'])).toEqual([
      { id: 'c', order: 10 },
      { id: 'a', order: 20 },
      { id: 'b', order: 30 },
    ])
  })
  test('order が重なっていても順が決まる', () => {
    const visible = [note('a', { order: 5 }), note('b', { order: 5 })]
    expect(reorderNotes(visible, ['b', 'a'])).toEqual([{ id: 'a', order: 6 }])
  })
  test('ドラッグ中に位置を動かす', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
    expect(moveId(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c'])
    expect(moveId(['a', 'b'], 'a', 'x')).toEqual(['a', 'b'])
  })
})

describe('チェックリスト', () => {
  test('チェック済みは下に分ける', () => {
    const items = [
      { id: '1', text: 'a', checked: true, indent: false },
      { id: '2', text: 'b', checked: false, indent: false },
    ]
    const { unchecked, checked } = sortChecklist(items)
    expect([unchecked.map((i) => i.id), checked.map((i) => i.id)]).toEqual([['2'], ['1']])
  })
  test('テキストとチェックリストを行き来する', () => {
    let n = 0
    const items = textToItems('牛乳\n\n  卵 \nパン', () => `i${++n}`)
    expect(items.map((i) => i.text)).toEqual(['牛乳', '卵', 'パン'])
    expect(itemsToText(items)).toBe('牛乳\n卵\nパン')
  })
  test('空のメモ', () => {
    expect(isNoteEmpty(note('a'))).toBe(true)
    expect(isNoteEmpty(note('a', { items: [{ id: '1', text: ' ', checked: false, indent: false }] }))).toBe(true)
    expect(isNoteEmpty(note('a', { title: 'x' }))).toBe(false)
    expect(isNoteEmpty(note('a', { attachments: [{ id: 'p', kind: 'image', thumb: null, width: 1, height: 1, durationSec: null }] }))).toBe(false)
  })
})

describe('ゴミ箱', () => {
  test('入れてから7日たったものを完全に削除する', () => {
    const now = 100 * DAY
    const notes = [note('old', { trashedAt: now - 7 * DAY }), note('new', { trashedAt: now - 6 * DAY }), note('alive')]
    expect(expiredTrash(notes, now).map((n) => n.id)).toEqual(['old'])
    expect(daysUntilPurge(notes[1], now)).toBe(1)
  })
})

describe('ひも付けとホーム', () => {
  test('教材・予定にひも付いたメモ（ゴミ箱は除く）', () => {
    const notes = [note('a', { materialIds: ['m1'] }), note('b', { examIds: ['e1'] }), note('c', { materialIds: ['m1'], trashedAt: 1 })]
    expect(notesLinkedTo(notes, { materialId: 'm1' }).map((n) => n.id)).toEqual(['a'])
    expect(notesLinkedTo(notes, { examId: 'e1' }).map((n) => n.id)).toEqual(['b'])
  })
  test('ホームに出すピン留め（アーカイブ・ゴミ箱は除く）', () => {
    const notes = [note('a', { pinned: true, order: 2 }), note('b', { pinned: true, order: 1 }), note('c', { pinned: true, archived: true }), note('d')]
    expect(pinnedForHome(notes, 1).map((n) => n.id)).toEqual(['b'])
  })
})
