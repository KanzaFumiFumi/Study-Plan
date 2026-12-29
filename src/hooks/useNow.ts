import { useEffect, useState } from 'react'

/** 今の時刻（ミリ秒）。30秒ごとと、アプリを開き直したときに更新する（遅れの色・お知らせ用、v0.14〜） */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}
