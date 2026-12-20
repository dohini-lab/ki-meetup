import { useEffect, useState } from 'react';

/** intervalMs마다 현재 시각(ms)을 갱신하는 훅 — 72시간 카운트다운용 */
export function useNow(intervalMs: number = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
