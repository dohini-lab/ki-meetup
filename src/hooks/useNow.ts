import { useEffect, useState } from 'react';

/**
 * intervalMs마다 현재 시각(ms)을 갱신하는 훅
 *  - intervalMs <= 0 이면 타이머를 멈춘다 (닫힌 모달·비활성 상태에서 불필요한 리렌더 방지).
 *  - 리렌더 범위를 최소화하려면 화면 전체가 아니라 이 값이 꼭 필요한 리프 컴포넌트에서만 쓴다.
 *  - 기본값을 두지 않는다: 1초(1000ms) 타이머를 실수로 다시 켜지 않도록 주기를 항상 명시한다.
 */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return;
    // 다시 활성화된 순간 바로 최신 시각으로 맞춘 뒤 주기 갱신한다
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
