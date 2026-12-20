/**
 * 웹(iOS 홈 화면 웹앱 PWA) 뷰포트 스크롤 원복 헬퍼 테스트
 *  - 다른 앱을 갔다 돌아올 때 visibilitychange(visible)·pageshow·focus 에서 window.scrollTo(0, 0) + scrollTop 0 원복
 *  - 문서가 숨겨진 상태의 visibilitychange 에서는 원복하지 않는다
 *  - 등록 해제(cleanup) 후에는 원복하지 않는다
 */
import { describe, expect, it, vi } from 'vitest';

import { installViewportScrollReset, resetViewportScroll } from '../viewportLock';

function makeEventTarget() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    addEventListener(type: string, listener: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: () => void) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
    count(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

describe('viewportLock — 앱 복귀 시 뷰포트 스크롤 원복', () => {
  it('resetViewportScroll 은 window.scrollTo(0, 0) 과 html/body 의 scrollTop 을 0으로 되돌린다', () => {
    const win = { scrollTo: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const doc = { documentElement: { scrollTop: 58 }, body: { scrollTop: 58 } };
    resetViewportScroll(win, doc);
    expect(win.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.documentElement.scrollTop).toBe(0);
    expect(doc.body.scrollTop).toBe(0);
  });

  it('scrollTo 가 없거나 던져도 예외를 삼키고 scrollTop 은 원복한다', () => {
    const doc = { documentElement: { scrollTop: 40 }, body: { scrollTop: 40 } };
    expect(() =>
      resetViewportScroll(
        {
          scrollTo: () => {
            throw new Error('blocked');
          },
        },
        doc,
      ),
    ).not.toThrow();
    expect(doc.documentElement.scrollTop).toBe(0);
    expect(doc.body.scrollTop).toBe(0);
    expect(() => resetViewportScroll(null, null)).not.toThrow();
  });

  it('visibilitychange(visible)·pageshow·focus 마다 원복하고, hidden 상태의 visibilitychange 에서는 하지 않는다', () => {
    const winTarget = makeEventTarget();
    const docTarget = makeEventTarget();
    const scrollTo = vi.fn();
    const win = { scrollTo, ...winTarget };
    const doc = { visibilityState: 'hidden', documentElement: { scrollTop: 58 }, body: { scrollTop: 58 }, ...docTarget };

    const cleanup = installViewportScrollReset(win, doc);

    // 다른 앱으로 전환(숨김): 원복하지 않는다
    docTarget.dispatch('visibilitychange');
    expect(scrollTo).not.toHaveBeenCalled();
    expect(doc.documentElement.scrollTop).toBe(58);

    // 다시 보임: 즉시 원복
    doc.visibilityState = 'visible';
    docTarget.dispatch('visibilitychange');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.documentElement.scrollTop).toBe(0);
    expect(doc.body.scrollTop).toBe(0);

    // bfcache 복원 포함 pageshow
    scrollTo.mockClear();
    doc.documentElement.scrollTop = 58;
    winTarget.dispatch('pageshow');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.documentElement.scrollTop).toBe(0);

    // focus 복귀
    scrollTo.mockClear();
    doc.body.scrollTop = 58;
    winTarget.dispatch('focus');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.body.scrollTop).toBe(0);

    // 해제 후에는 더 이상 원복하지 않는다
    cleanup();
    expect(docTarget.count('visibilitychange')).toBe(0);
    expect(winTarget.count('pageshow')).toBe(0);
    expect(winTarget.count('focus')).toBe(0);
    scrollTo.mockClear();
    doc.documentElement.scrollTop = 58;
    docTarget.dispatch('visibilitychange');
    winTarget.dispatch('pageshow');
    winTarget.dispatch('focus');
    expect(scrollTo).not.toHaveBeenCalled();
    expect(doc.documentElement.scrollTop).toBe(58);
  });

  it('iOS 자판이 열렸다 닫힐 때 visualViewport resize/scroll 마다 원복하고, 해제 후에는 부르지 않는다', () => {
    const winTarget = makeEventTarget();
    const docTarget = makeEventTarget();
    const vvTarget = makeEventTarget();
    const scrollTo = vi.fn();
    const win = { scrollTo, ...winTarget, visualViewport: vvTarget };
    const doc = {
      visibilityState: 'visible',
      documentElement: { scrollTop: 58 },
      body: { scrollTop: 58 },
      ...docTarget,
    };

    const cleanup = installViewportScrollReset(win, doc);
    expect(vvTarget.count('resize')).toBe(1);
    expect(vvTarget.count('scroll')).toBe(1);

    // 자판이 열리며 iOS WebKit 이 뷰포트를 위로 밀어 올림 → resize 즉시 (0, 0) 원복
    vvTarget.dispatch('resize');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.documentElement.scrollTop).toBe(0);
    expect(doc.body.scrollTop).toBe(0);

    // 자판이 닫힐 때의 visualViewport scroll 에서도 원복
    scrollTo.mockClear();
    doc.documentElement.scrollTop = 58;
    doc.body.scrollTop = 58;
    vvTarget.dispatch('scroll');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(doc.documentElement.scrollTop).toBe(0);
    expect(doc.body.scrollTop).toBe(0);

    // 해제(cleanup) 후에는 visualViewport 리스너도 제거된다
    cleanup();
    expect(vvTarget.count('resize')).toBe(0);
    expect(vvTarget.count('scroll')).toBe(0);
    scrollTo.mockClear();
    doc.documentElement.scrollTop = 58;
    vvTarget.dispatch('resize');
    vvTarget.dispatch('scroll');
    expect(scrollTo).not.toHaveBeenCalled();
    expect(doc.documentElement.scrollTop).toBe(58);
  });

  it('visualViewport 가 없는 환경에서도 안전하게 설치·해제된다', () => {
    const winTarget = makeEventTarget();
    const docTarget = makeEventTarget();
    const cleanup = installViewportScrollReset({ scrollTo: vi.fn(), ...winTarget }, { ...docTarget });
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
    // visualViewport 에 addEventListener 가 없는 객체여도 안전
    const cleanup2 = installViewportScrollReset(
      { scrollTo: vi.fn(), ...winTarget, visualViewport: {} },
      { ...docTarget },
    );
    expect(() => cleanup2()).not.toThrow();
  });

  it('window/document 에 addEventListener 가 없으면(SSR 등) 아무 것도 하지 않고 안전한 해제 함수를 돌려준다', () => {
    const cleanup = installViewportScrollReset({}, {});
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
    expect(typeof installViewportScrollReset(null, null)).toBe('function');
  });
});
