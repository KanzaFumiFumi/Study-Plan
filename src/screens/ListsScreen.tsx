import { ScreenTitle, Segmented } from '../components/ui.tsx'
import { StudyBoard } from './lists/StudyBoard.tsx'
import { TodoBoard } from './lists/TodoBoard.tsx'
import { usePersisted } from './lists/board.tsx'

// リスト（v0.3〜）。v0.14 で Google ToDo リストの配置にし、「ToDo」と「学習」を切り替えるようにした。
// - ToDo：自分で書くやること（todos）。リスト・日時・繰り返し・期限・スター・サブタスク
// - 学習：教材から自動でできるタスク（tasks）。課題・何周目か・暗記

export function ListsScreen() {
  const [mode, setMode] = usePersisted<'todo' | 'study'>('studyplan.lists.mode', 'todo')
  return (
    <>
      <ScreenTitle
        action={
          <div className="w-44">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'todo', label: 'ToDo' },
                { value: 'study', label: '学習' },
              ]}
            />
          </div>
        }
      >
        リスト
      </ScreenTitle>
      {mode === 'study' ? <StudyBoard /> : <TodoBoard />}
    </>
  )
}
