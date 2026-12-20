// @vitest-environment happy-dom
/**
 * iOS 홈 화면 웹앱(PWA) 노치 상단바 고정 — 고정 쉘 구조 테스트
 *  - 루트는 세로 flex 컬럼, 상단 헤더(app_bar) + Home/Meetup 탭바(tab_bar)는 flexShrink: 0 고정 쉘
 *  - 본문(tab_content)만 flex: 1 + minHeight: 0 으로 남은 공간을 차지한다
 *  - public/index.html: html·body·#root 가 position: fixed; inset: 0; overflow hidden 으로 뷰포트를 못 박고,
 *    app_bar 에 max(env(safe-area-inset-top), constant(safe-area-inset-top)), 본문 영역에 overflow-y: auto,
 *    입력창에 safe-area-inset-bottom
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../domain/fontAssets', () => ({
  FONT_LOAD_MAP: {},
  FONT_ASSETS: { noto: 1, pretendard: 1, nanum: 1, jua: 1, montserrat: 1 },
  BACKGROUND_BASE: { uri: 'data:image/png;base64,iVBORw0KGgo=' },
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: vi.fn(async () => ({ canceled: true })) }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn(async () => true) }));

import { I18nProvider } from '../../i18n';
import { initRoomState, RoomProvider } from '../../state/RoomContext';
import { MainScreen } from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
});

async function mountAndSettle(): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <I18nProvider initialLocale="ko">
        <RoomProvider initialState={initRoomState(Date.now(), 51 * 3600 * 1000)}>
          <MainScreen />
        </RoomProvider>
      </I18nProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

function mustTid<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.querySelector(`[data-testid="${id}"]`) as T | null;
  if (!el) throw new Error(`testID를 찾을 수 없음: ${id}`);
  return el;
}

const indexHtml = readFileSync(resolve(__dirname, '../../../public/index.html'), 'utf8');

describe('PWA 노치 상단바 고정 — 고정 쉘 레이아웃 (DOM)', () => {
  it('상단 헤더(app_bar)와 탭바(tab_bar)는 flexShrink: 0 고정 쉘이고, 본문(tab_content)만 flex: 1 + minHeight: 0 으로 남은 공간을 차지한다', async () => {
    await mountAndSettle();

    // 헤더가 탭바보다 위(DOM 순서), 본문은 그 아래
    const appBar = mustTid('app_bar');
    const tabBar = mustTid('tab_bar');
    const tabContent = mustTid('tab_content');
    expect(appBar.compareDocumentPosition(tabBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tabBar.compareDocumentPosition(tabContent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 헤더에 브랜드·LIVE 배지·새로고침 버튼이 그대로 있다
    expect(mustTid('app_brand').textContent).toBe('Ki-Meetup');
    expect(mustTid('mode_badge')).not.toBeNull();
    expect(mustTid('appbar_refresh')).not.toBeNull();

    const appBarStyle = window.getComputedStyle(appBar);
    const tabBarStyle = window.getComputedStyle(tabBar);
    const tabContentStyle = window.getComputedStyle(tabContent);

    expect(appBarStyle.flexShrink).toBe('0');
    expect(tabBarStyle.flexShrink).toBe('0');
    expect(parseFloat(tabContentStyle.flexGrow)).toBe(1);
    expect(tabContentStyle.minHeight === '0' || tabContentStyle.minHeight === '0px' || tabContentStyle.minHeight === '').toBe(true);
  });

  it('Meetup 탭의 IT 결과물 창과 입력창은 고정(flexShrink: 0)이고 메시지 목록만 스크롤된다', async () => {
    await mountAndSettle();
    act(() => {
      mustTid('tab_chat').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    const chatTab = mustTid('chat_tab');
    const composerDock = mustTid('chat_composer_dock');
    const messageList = mustTid('chat_message_list');
    // 입력창 도크는 채팅 탭의 맨 마지막(하단 고정)
    expect(chatTab.contains(composerDock)).toBe(true);
    expect(window.getComputedStyle(composerDock).flexShrink).toBe('0');
    expect(window.getComputedStyle(messageList).flexGrow).toBe('1');
  });
});

describe('PWA 노치 상단바 고정 — public/index.html 뷰포트 잠금 · safe-area CSS', () => {
  it('html, body, #root 가 position: fixed; inset: 0; overflow: hidden 으로 뷰포트를 못 박는다', () => {
    // html·body: 화면에 고정 + overflow hidden + overscroll-behavior none (자판·앱 전환에 문서가 밀리지 않는다)
    expect(indexHtml).toMatch(
      /html,\s*\n\s*body\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*overflow:\s*hidden;[^}]*overscroll-behavior:\s*none;/s,
    );
    // #root: flow 레이아웃의 height: 100dvh 대신 position: fixed; inset: 0; width·height 100%; overflow hidden
    expect(indexHtml).toMatch(
      /#root\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/s,
    );
    // 이전 방식(flow height: 100dvh)은 남아 있지 않다
    expect(indexHtml).not.toContain('100dvh');
  });

  it('app_bar 는 max(env(safe-area-inset-top, 0px), constant(safe-area-inset-top, 0px)) 만큼 내려가 노치·상태바 아래에 고정된다', () => {
    expect(indexHtml).toMatch(
      /\[data-testid="app_bar"\]\s*\{[^}]*padding-top:\s*max\(env\(safe-area-inset-top,\s*0px\),\s*constant\(safe-area-inset-top,\s*0px\)\)\s*!important;[^}]*flex-shrink:\s*0\s*!important;/s,
    );
    expect(indexHtml).toMatch(/\[data-testid="tab_bar"\]\s*\{[^}]*flex-shrink:\s*0\s*!important;/s);
  });

  it('본문(tab_content)만 overflow-y: auto 로 스크롤되고, 입력창은 홈 인디케이터(safe-area-inset-bottom)만큼 여백을 확보한다', () => {
    expect(indexHtml).toMatch(/\[data-testid="tab_content"\]\s*\{[^}]*flex:\s*1 1 0%\s*!important;[^}]*min-height:\s*0\s*!important;[^}]*overflow-y:\s*auto\s*!important;/s);
    expect(indexHtml).toMatch(/\[data-testid="chat_composer_dock"\]\s*\{[^}]*padding-bottom:\s*calc\(8px \+ env\(safe-area-inset-bottom,\s*0px\)\)\s*!important;/s);
  });

  it('viewport 메타는 viewport-fit=cover 를 유지한다', () => {
    expect(indexHtml).toContain('viewport-fit=cover');
  });
});
