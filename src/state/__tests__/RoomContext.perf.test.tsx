// @vitest-environment happy-dom
/**
 * RoomProvider 리렌더 회귀 테스트 — 1초 전체 트리 리렌더 제거
 *  - 예전에는 RoomProvider 가 useNow(1000) 으로 매초 컨텍스트 값을 바꿔 화면 전체(모든 탭·
 *    아바타·말풍선)가 1초마다 리렌더됐다.
 *  - 이제 남은 시간 초 단위 카운트다운 UI 자체가 없어졌고, trial 은 1분 간격으로만
 *    다시 계산된다. 60초 사이에는 컨텍스트 값이 바뀌지 않는다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n';
import { initRoomState, RoomProvider, useRoom } from '../RoomContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

function Probe({ onRender }: { onRender: () => void }) {
  useRoom();
  onRender();
  return null;
}

afterEach(() => {
  vi.useRealTimers();
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
});

describe('RoomProvider 리렌더 최적화 — 1초 타이머 제거', () => {
  it('컨텍스트(trial 포함)는 1초마다가 아니라 1분 간격으로만 갱신된다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));
    const onRender = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const state = initRoomState(Date.now(), 51 * 3600 * 1000);
    act(() => {
      root!.render(
        <I18nProvider initialLocale="ko">
          <RoomProvider initialState={state}>
            <Probe onRender={onRender} />
          </RoomProvider>
        </I18nProvider>,
      );
    });

    // 마운트 직후(초기 렌더 + useNow 활성화 시각 맞춤)까지만 렌더된다
    const mounted = onRender.mock.calls.length;
    expect(mounted).toBeLessThanOrEqual(3);

    // 1초·5초·30초가 지나도 컨텍스트가 바뀌지 않아 리렌더가 없다
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onRender.mock.calls.length).toBe(mounted);
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(onRender.mock.calls.length).toBe(mounted);

    // 60초가 되면 1분 간격 trial 재계산으로 1번 갱신된다
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onRender.mock.calls.length).toBeGreaterThanOrEqual(mounted + 1);
    expect(onRender.mock.calls.length).toBeLessThanOrEqual(mounted + 2);
  });
});
