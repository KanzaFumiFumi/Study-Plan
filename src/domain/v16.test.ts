import { describe, expect, test } from 'vitest'
import { filterNotes, urlsOf } from './notes.ts'
import { completeTodo, makeTodo, reminderOfNote } from './todos.ts'
import { simpleRepeat } from './repeat.ts'
import type { Note } from './types.ts'

const note = (id: string, o: Partial<Note> = {}): Note => ({
  id,
  kind: 'text',
  title: id,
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
  createdAt: 1,
  updatedAt: 1,
  ...o,
})

describe('メモの絞り込みとリマインダー（v0.16）', () => {
  const list = [
    note('リスト', { kind: 'checklist', items: [{ id: 'i', text: 'https://example.com/a を見る', checked: false, indent: false }] }),
    note('写真', { color: 'blue', attachments: [{ id: 'a', kind: 'image', thumb: null, width: 1, height: 1, durationSec: null }] }),
    note('新しい', { updatedAt: 900 }),
  ]
  const names = (o: Omit<Parameters<typeof filterNotes>[1], 'labels'>) => filterNotes(list, { labels: [], ...o }).map((n) => n.title)

  test('種類・色・時期で絞り込む', () => {
    expect(names({ type: 'checklist' })).toEqual(['リスト'])
    expect(names({ type: 'image' })).toEqual(['写真'])
    expect(names({ type: 'url' })).toEqual(['リスト'])
    expect(names({ type: 'reminder', reminderNoteIds: new Set(['新しい']) })).toEqual(['新しい'])
    expect(names({ color: 'blue' })).toEqual(['写真'])
    expect(names({ since: 500 })).toEqual(['新しい'])
    expect(names({ type: 'image', query: 'リスト' })).toEqual([])
  })

  test('URL は、続く句読点やかっこを除いて重なりなく取り出す', () => {
    expect(urlsOf(note('x', { text: '参考（https://a.jp/p?q=1）。https://b.com/x, もう一度 https://a.jp/p?q=1' }))).toEqual(['https://a.jp/p?q=1', 'https://b.com/x'])
  })

  test('リマインダーは未完了の ToDo を優先し、なければ最後に完了したもの。繰り返しの次の回にも引き継ぐ', () => {
    const todo = (id: string, o = {}) => makeTodo({ id, listId: 'default', order: 0, noteId: 'n', date: '2026-12-30', ...o }, 1)
    expect(reminderOfNote([todo('done', { done: true, completedAt: 5 }), todo('open')], 'n')?.id).toBe('open')
    expect(reminderOfNote([todo('old', { done: true, completedAt: 5 }), todo('new', { done: true, completedAt: 9 })], 'n')?.id).toBe('new')
    expect(reminderOfNote([todo('x', { date: null }), todo('y', { noteId: 'other' })], 'n')).toBeNull()
    const daily = todo('d', { repeat: simpleRepeat('day', '2026-12-30'), repeatStart: '2026-12-30' })
    expect(completeTodo(daily, [daily], '2026-12-30', 10, () => 'next').create[0]).toMatchObject({ id: 'next', noteId: 'n', date: '2026-12-31' })
  })
})
