/**
 * 웹(특히 iOS 홈 화면 웹앱 PWA) 전용 — 브라우저 뷰포트 스크롤 원복 도우미.
 *
 * 다른 앱을 갔다 돌아왔을 때(`visibilitychange` → visible, `pageshow`, `focus`)와
 * 자판이 열리거나 닫힐 때(iOS WebKit 이 visualViewport 를 줄이거나 스크롤할 때: `visualViewport` resize/scroll)
 * 문서(window)가 위로 밀린 채 남아 상단 헤더(`Ki-Meetup • LIVE` · ↻ · 🌐 · KO · 아바타 · ⚙️)가
 * 아이폰 노치/상태바 뒤로 말려 올라가 잘리는 현상을 즉시 원복하기 위해
 * `window.scrollTo(0, 0)` 과 html/body 의 scrollTop 을 0으로 되돌린다.
 */

/** iOS visualViewport 일부 (테스트·SSR 안전) */
export interface VisualViewportLike {
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

/** 최소한의 window 형태 (테스트·SSR 안전) */
export interface ScrollResetWindow {
  scrollTo?: (x: number, y: number) => void;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
  /** iOS Safari/WebKit 자판·핀치 확대에 따라 변하는 시각 뷰포트 */
  visualViewport?: VisualViewportLike | null;
}

/** 최소한의 document 형태 (테스트·SSR 안전) */
export interface ScrollResetDocument {
  visibilityState?: string;
  documentElement?: { scrollTop?: number } | null;
  body?: { scrollTop?: number } | null;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

/** window 와 html/body 의 스크롤 오프셋을 즉시 (0, 0)으로 되돌린다 */
export function resetViewportScroll(
  win: ScrollResetWindow | null | undefined,
  doc: ScrollResetDocument | null | undefined,
): void {
  try {
    if (win && typeof win.scrollTo === 'function') win.scrollTo(0, 0);
  } catch {
    // 스크롤 원복이 막힌 환경(테스트 등)에서는 무시
  }
  try {
    if (doc?.documentElement) doc.documentElement.scrollTop = 0;
  } catch {
    // ignore
  }
  try {
    if (doc?.body) doc.body.scrollTop = 0;
  } catch {
    // ignore
  }
}

/**
 * 앱 복귀 시점(`visibilitychange`·`pageshow`·`focus`)과 시각 뷰포트 변화(`visualViewport` resize/scroll)마다
 * 뷰포트 스크롤을 (0, 0)으로 원복하는 리스너를 등록하고, 해제 함수를 돌려준다.
 * - `visibilitychange` 는 문서가 실제로 보일 때(`visibilityState === 'visible'`)만 원복한다.
 * - `pageshow` 는 bfcache 복원(persisted)까지 포함한다.
 * - iOS WebKit 이 자판을 열며 뷰포트를 위로 밀어 올리는 것을 막는다(visualViewport resize/scroll → scrollTo(0,0)).
 */
export function installViewportScrollReset(
  win: ScrollResetWindow | null | undefined,
  doc: ScrollResetDocument | null | undefined,
): () => void {
  if (
    !win ||
    !doc ||
    typeof win.addEventListener !== 'function' ||
    typeof doc.addEventListener !== 'function'
  ) {
    return () => {};
  }

  const reset = () => resetViewportScroll(win, doc);
  const onVisibilityChange = () => {
    if (doc.visibilityState === 'visible') reset();
  };

  doc.addEventListener('visibilitychange', onVisibilityChange);
  win.addEventListener('pageshow', reset);
  win.addEventListener('focus', reset);

  const vv = win.visualViewport ?? null;
  const hasVisualViewport = Boolean(vv && typeof vv.addEventListener === 'function');
  if (hasVisualViewport && vv) {
    vv.addEventListener?.('resize', reset);
    vv.addEventListener?.('scroll', reset);
  }

  return () => {
    try {
      doc.removeEventListener?.('visibilitychange', onVisibilityChange);
      win.removeEventListener?.('pageshow', reset);
      win.removeEventListener?.('focus', reset);
      if (hasVisualViewport && vv) {
        vv.removeEventListener?.('resize', reset);
        vv.removeEventListener?.('scroll', reset);
      }
    } catch {
      // ignore
    }
  };
}
