// @vitest-environment happy-dom
/**
 * 카톡식 상단 새 채팅 배너 + Meetup 탭 읽지 않은 배지 DOM 통합 테스트
 *  - 홈 탭에 있을 때 상대(나 외 사람·AI)의 새 메시지가 오면 상단 배너 `💬 {보낸사람}: {미리보기}` +
 *    Meetup 탭 숫자 배지가 뜨고, 3.5초 뒤 배너만 사라진다(배지는 유지).
 *  - 배너를 탭하면 즉시 Meetup 탭으로 이동하고 배너·배지가 닫힌다.
 *  - 내 메시지·HYDRATE_LIVE(초기 로딩/새로고침)·채팅 탭에서 받은 메시지는 배너·배지를 띄우지 않는다.
 *  - 기존 좌우 탭 스와이프·터치 동작과 충돌하지 않는다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { imagePickerMock, clipboardMock } = vi.hoisted(() => ({
  imagePickerMock: vi.fn(async () => ({ canceled: true }) as {
    canceled: boolean;
    assets?: { uri: string }[];
  }),
  clipboardMock: vi.fn(async () => true),
}));

vi.mock('../../domain/fontAssets', () => ({
  FONT_LOAD_MAP: {},
  FONT_ASSETS: { noto: 1, pretendard: 1, nanum: 1, jua: 1, montserrat: 1 },
  BACKGROUND_BASE: { uri: 'data:image/png;base64,iVBORw0KGgo=' },
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: imagePickerMock }));
vi.mock('expo-clipboard', () => ({ setStringAsync: clipboardMock }));

import { DICTIONARIES } from '../../i18n/locales';
import { I18nProvider } from '../../i18n';
import type { Locale, Message } from '../../domain/types';
import {
  initRoomState,
  RoomProvider,
  useRoom,
  type RoomAction,
  type RoomState,
} from '../../state/RoomContext';
import {
  formatBannerPreview,
  formatUnreadBadge,
  MainScreen,
  NEW_CHAT_BANNER_MS,
  NEW_CHAT_BANNER_PREVIEW_MAX,
  UNREAD_BADGE_MAX_COUNT,
} from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;
let dispatchRef: React.Dispatch<RoomAction> | null = null;

function DispatchBridge() {
  const { dispatch } = useRoom();
  dispatchRef = dispatch;
  return null;
}

function freshState(): RoomState {
  return initRoomState(Date.now(), 51 * 3600 * 1000);
}

function mount(initialState: RoomState, locale: Locale = 'ko'): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <I18nProvider initialLocale={locale}>
        <RoomProvider initialState={initialState}>
          <MainScreen />
          <DispatchBridge />
        </RoomProvider>
      </I18nProvider>,
    );
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  dispatchRef = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function tid<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.querySelector(`[data-testid="${id}"]`) as T | null;
}

function mustTid<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = tid<T>(id);
  if (!el) throw new Error(`testID를 찾을 수 없음: ${id}`);
  return el;
}

function clickTid(id: string): void {
  const el = mustTid(id);
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function selectedTab(): string | null {
  for (const id of ['tab_home', 'tab_chat']) {
    const el = mustTid(id);
    if (el.getAttribute('aria-selected') === 'true') return id;
  }
  return null;
}

function incomingMessage(id: string, memberId: string, body: string, createdAt = new Date().toISOString()): Message {
  return {
    id,
    roomId: 'room-demo',
    memberId,
    body,
    originalLang: 'ko',
    createdAt,
  };
}

function upsert(message: Message): void {
  act(() => {
    dispatchRef!({ type: 'UPSERT_MESSAGE', message });
  });
}

function touchEvent(type: 'touchstart' | 'touchend', x: number, y: number): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  const point = { pageX: x, pageY: y, clientX: x, clientY: y, identifier: 1 };
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [point] });
  Object.defineProperty(ev, 'changedTouches', { value: [point] });
  return ev;
}

function swipe(target: HTMLElement, x1: number, y1: number, x2: number, y2: number): void {
  act(() => {
    target.dispatchEvent(touchEvent('touchstart', x1, y1));
  });
  act(() => {
    target.dispatchEvent(touchEvent('touchend', x2, y2));
  });
}

describe('카톡식 상단 새 채팅 배너', () => {
  it('홈 탭에서 상대의 새 메시지가 오면 상단 배너(💬 보낸사람: 미리보기)와 Meetup 탭 배지가 뜬다', async () => {
    mount(freshState());
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();

    upsert(incomingMessage('live-1', 'ai_pickle', '새 메시지가 도착했어요!\n두 번째 줄'));
    await settle();

    expect(selectedTab()).toBe('tab_home');
    const banner = mustTid('new_chat_banner');
    expect(banner.getAttribute('role')).toBe('button');
    expect(banner.textContent).toBe('💬 피클: 새 메시지가 도착했어요! 두 번째 줄');
    // 1~2줄 말줄임은 numberOfLines 로 처리된다 (텍스트는 한 줄로 정리)
    expect(mustTid('new_chat_banner_text').textContent).not.toContain('\n');
    expect(banner.getAttribute('aria-label')).toBe(
      DICTIONARIES.ko.newMessageBannerA11y
        .replace('{name}', '피클')
        .replace('{message}', '새 메시지가 도착했어요! 두 번째 줄'),
    );
    // Meetup 탭 버튼에 읽지 않은 개수 배지
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('1');
    expect(mustTid('tab_chat').getAttribute('aria-label')).toContain('읽지 않은 새 메시지 1개');
    // 배너는 탭 콘텐츠(홈) 상단에 겹쳐서 뜬다
    expect(mustTid('tab_content').contains(banner)).toBe(true);

    // 두 번째 메시지가 오면 배너 문구가 최신으로 바뀌고 배지는 2가 된다
    upsert(incomingMessage('live-2', 'ai_kirae', '두 번째 새 메시지', new Date(Date.now() + 1000).toISOString()));
    await settle();
    expect(mustTid('new_chat_banner').textContent).toBe('💬 키래: 두 번째 새 메시지');
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('2');
  });

  it('배너를 탭하면 즉시 Meetup 탭으로 이동하고 배너·배지가 닫힌다 (채팅 내용이 보인다)', async () => {
    mount(freshState());
    await settle();
    upsert(incomingMessage('live-1', 'ai_pickle', '배너를 눌러 확인해 보세요'));
    await settle();
    expect(tid('new_chat_banner')).not.toBeNull();
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('1');

    clickTid('new_chat_banner');
    await settle();

    expect(selectedTab()).toBe('tab_chat');
    expect(tid('chat_tab')).not.toBeNull();
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();
    expect(mustTid('tab_chat').getAttribute('aria-label')).toBe(DICTIONARIES.ko.tabChat);
    expect(mustTid('chat_message_list').textContent).toContain('배너를 눌러 확인해 보세요');
  });

  it('Meetup 탭 버튼을 직접 눌러도 배지·배너가 읽음 처리된다', async () => {
    mount(freshState());
    await settle();
    upsert(incomingMessage('live-1', 'ai_pickle', '첫 번째'));
    upsert(incomingMessage('live-2', 'ai_pickle', '두 번째'));
    await settle();
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('2');

    clickTid('tab_chat');
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    expect(tid('tab_chat_unread_badge')).toBeNull();
    expect(tid('new_chat_banner')).toBeNull();

    // 다른 탭(Home)으로 돌아가도 이미 읽은 배지는 사라진 상태
    clickTid('tab_home');
    await settle();
    expect(tid('tab_chat_unread_badge')).toBeNull();
    expect(tid('new_chat_banner')).toBeNull();
  });

  it('배너는 약 3.5초(3500ms) 뒤 자동으로 닫히고, 읽지 않은 배지는 Meetup 탭에 들어가기 전까지 남는다', async () => {
    vi.useFakeTimers();
    mount(freshState());
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(NEW_CHAT_BANNER_MS).toBe(3500);
    upsert(incomingMessage('live-1', 'ai_pickle', '3.5초 뒤 사라질 배너'));
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(mustTid('new_chat_banner').textContent).toBe('💬 피클: 3.5초 뒤 사라질 배너');

    // 3.4초까지는 그대로
    act(() => {
      vi.advanceTimersByTime(NEW_CHAT_BANNER_MS - 100);
    });
    expect(tid('new_chat_banner')).not.toBeNull();

    // 3.5초가 지나면 배너만 닫힌다
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).not.toBeNull();
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('1');
  });

  it('내가 보낸 메시지(UPSERT_MESSAGE memberId === me)는 배너·배지를 띄우지 않는다', async () => {
    mount(freshState());
    await settle();
    upsert(incomingMessage('mine-1', 'u_kiwi', '내가 보낸 메시지'));
    await settle();
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();
  });

  it('HYDRATE_LIVE(초기 로딩·새로고침 스냅샷)로 들어온 메시지는 배너·배지를 띄우지 않는다', async () => {
    const base = freshState();
    mount(base);
    await settle();
    act(() => {
      dispatchRef!({
        type: 'HYDRATE_LIVE',
        room: { ...base.room, id: 'room-live' },
        members: [
          { id: 'me-live', kind: 'human', name: '나', color: '#2F8F83' },
          { id: 'other-live', kind: 'dialogue_ai', name: '피클', color: '#6F5FD0' },
        ],
        messages: [incomingMessage('old-1', 'other-live', '라이브 방의 예전 메시지')],
        meId: 'me-live',
      });
    });
    await settle();
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();

    // 라이브 방에서 내 메시지 → 무시, 다른 사람 새 메시지 → 배너
    upsert(incomingMessage('mine-live', 'me-live', '내 라이브 메시지'));
    await settle();
    expect(tid('new_chat_banner')).toBeNull();
    upsert(incomingMessage('new-live', 'other-live', '라이브 새 메시지'));
    await settle();
    expect(mustTid('new_chat_banner').textContent).toBe('💬 피클: 라이브 새 메시지');
    expect(mustTid('tab_chat_unread_badge').textContent).toBe('1');
  });

  it('Meetup 탭을 보고 있을 때 온 메시지는 배너를 띄우지 않고(이미 읽음), 다시 홈으로 가도 배지가 없다', async () => {
    mount(freshState());
    await settle();
    clickTid('tab_chat');
    await settle();
    upsert(incomingMessage('live-1', 'ai_pickle', '채팅 탭에서 받은 메시지'));
    await settle();
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();

    clickTid('tab_home');
    await settle();
    expect(tid('new_chat_banner')).toBeNull();
    expect(tid('tab_chat_unread_badge')).toBeNull();
  });

  it('배너 위 터치는 탭 스와이프로 오인되지 않고(배너를 누르면 Meetup 이동), 홈 위 좌우 스와이프는 그대로 동작한다', async () => {
    mount(freshState());
    await settle();
    upsert(incomingMessage('live-1', 'ai_pickle', '스와이프 충돌 확인용'));
    await settle();

    // 배너 위에서 옆으로 밀어도 스와이프가 아니라 배너 탭으로 처리되지 않고, 탭은 홈에 머문다
    const banner = mustTid('new_chat_banner');
    swipe(banner, 300, 100, 120, 104);
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('new_chat_banner')).not.toBeNull();

    // 배너가 아닌 홈 콘텐츠 위에서 왼쪽 스와이프 → 기존처럼 Meetup 전환
    const home = mustTid('home_tab');
    act(() => {
      home.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    swipe(home, 300, 300, 140, 306);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
  });

  it('4개 언어 i18n: 배너 접근성 라벨과 배지 라벨이 현재 언어로 표시된다', async () => {
    for (const locale of ['ko', 'en', 'ja', 'es'] as const) {
      mount(freshState(), locale);
      await settle();
      upsert(incomingMessage('live-1', 'ai_pickle', 'Hello'));
      await settle();
      expect(mustTid('new_chat_banner').textContent, locale).toBe('💬 피클: Hello');
      expect(mustTid('new_chat_banner').getAttribute('aria-label'), locale).toBe(
        DICTIONARIES[locale].newMessageBannerA11y
          .replace('{name}', '피클')
          .replace('{message}', 'Hello'),
      );
      expect(mustTid('tab_chat').getAttribute('aria-label'), locale).toBe(
        `${DICTIONARIES[locale].tabChat} · ${DICTIONARIES[locale].unreadMessagesLabel.replace('{n}', '1')}`,
      );
      act(() => root!.unmount());
      root = null;
      container?.remove();
      container = null;
      dispatchRef = null;
      document.body.innerHTML = '';
    }
  });

  it('formatBannerPreview·formatUnreadBadge 헬퍼', () => {
    expect(formatBannerPreview('  여러\n\n줄   공백  ')).toBe('여러 줄 공백');
    expect(formatBannerPreview('가'.repeat(NEW_CHAT_BANNER_PREVIEW_MAX + 10))).toHaveLength(NEW_CHAT_BANNER_PREVIEW_MAX);
    expect(formatBannerPreview('짧은 메시지')).toBe('짧은 메시지');
    expect(UNREAD_BADGE_MAX_COUNT).toBe(9);
    expect(formatUnreadBadge(0)).toBe('');
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(9)).toBe('9');
    expect(formatUnreadBadge(10)).toBe('9+');
    expect(formatUnreadBadge(120)).toBe('9+');
  });
});
