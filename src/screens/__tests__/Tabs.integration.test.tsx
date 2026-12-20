// @vitest-environment happy-dom
/**
 * 2탭 분리 DOM 통합 테스트 (1번 🏠 Home · 2번 💬 Meetup)
 *  - 상단 앱바 바로 아래 2탭 바, 탭 전환 시 선택 상태(aria-selected) 변경
 *  - 1번 Home 탭: 방송 스테이지·배경/폰트·타이머·방 제목/초대·번역 스위치·참여자 스트립만 노출
 *    (채팅 말풍선·입력창·IT 결과물 창은 렌더되지 않는다)
 *  - 2번 Meetup 탭: 상단 고정 IT 결과물 창(가장 최근 결과물 + 바로 실행) 아래 독립 채팅창
 *    (메시지 리스트 스크롤 영역 + 하단 Composer)만 노출 (스테이지·배경/폰트·타이머·참여자 없음)
 *  - IT 결과물 창은 메시지 스크롤 영역 바깥(고정)에 있고 DOM 순서상 맨 위에 온다
 *  - 접기/펼치기, 바로 실행 → 샌드박스 모달, 홈의 「채팅창으로 이동」 버튼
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
import type { Locale } from '../../domain/types';
import { initRoomState, RoomProvider, type RoomState } from '../../state/RoomContext';
import {
  APP_BRAND_NAME,
  MainScreen,
  PULL_DAMPING,
  PULL_MAX_OFFSET,
  PULL_REFRESH_DIRECTION_RATIO,
  PULL_REFRESH_MIN_DY,
  pullOffsetFor,
  refreshRoomLight,
  resolvePullToRefresh,
  resolveSwipeTab,
  SWIPE_DIRECTION_RATIO,
  SWIPE_MIN_DX,
} from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

function freshState(): RoomState {
  return initRoomState(Date.now(), 51 * 3600 * 1000);
}

/** 결과물·메시지가 하나도 없는 갓 개설한 방 */
function emptyArtifactState(): RoomState {
  const base = initRoomState(Date.now(), 51 * 3600 * 1000);
  return {
    ...base,
    artifacts: {},
    messages: base.messages.map((m) => (m.artifactId ? { ...m, artifactId: undefined } : m)),
  };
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
  document.body.innerHTML = '';
  imagePickerMock.mockReset();
  imagePickerMock.mockImplementation(async () => ({ canceled: true }));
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

function bodyText(): string {
  return document.body.textContent ?? '';
}

async function finishModalExit(testId: string): Promise<void> {
  const modal = tid(testId);
  if (modal) {
    let node: HTMLElement | null = modal;
    while (node) {
      act(() => {
        node!.dispatchEvent(new Event('animationend', { bubbles: true }));
      });
      node = node.parentElement;
    }
  }
  await settle();
}

function selectedTab(): string | null {
  for (const id of ['tab_home', 'tab_chat']) {
    const el = mustTid(id);
    if (el.getAttribute('aria-selected') === 'true') return id;
  }
  return null;
}

/** 터치 이벤트(DOM TouchEvent 형태)를 만들어 반환한다 */
function touchEvent(type: 'touchstart' | 'touchend', x: number, y: number): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  const point = { pageX: x, pageY: y, clientX: x, clientY: y, identifier: 1 };
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [point] });
  Object.defineProperty(ev, 'changedTouches', { value: [point] });
  return ev;
}

/** target 위에서 (x1,y1) → (x2,y2) 터치 스와이프를 일으킨다 */
function swipe(target: HTMLElement, x1: number, y1: number, x2: number, y2: number): void {
  act(() => {
    target.dispatchEvent(touchEvent('touchstart', x1, y1));
  });
  act(() => {
    target.dispatchEvent(touchEvent('touchend', x2, y2));
  });
}

describe('2탭 분리 — 1번 🏠 Home / 2번 💬 Meetup', () => {
  it('기본은 1번 Home 탭: 탭 바가 앱바 바로 아래 있고, 홈 요소만 렌더되며 채팅 요소는 없다', async () => {
    mount(freshState());
    await settle();

    // 탭 바: 4개 언어 공통 영문 표기 🏠 Home · 💬 Meetup
    expect(mustTid('tab_home').textContent).toBe('🏠 Home');
    expect(mustTid('tab_chat').textContent).toBe('💬 Meetup');
    expect(selectedTab()).toBe('tab_home');
    expect(mustTid('tab_home').getAttribute('role')).toBe('tab');
    expect(mustTid('tab_chat').getAttribute('role')).toBe('tab');

    // 탭 바는 앱바(설정·아바타) 다음, 콘텐츠(홈 탭) 이전에 위치
    const appBarSettings = mustTid('appbar_settings');
    const tabBar = mustTid('tab_home').parentElement!.parentElement!;
    const homeTab = mustTid('home_tab');
    expect(appBarSettings.compareDocumentPosition(tabBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tabBar.compareDocumentPosition(homeTab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // 홈 탭 노출 요소
    expect(tid('broadcast_stage')).not.toBeNull();
    expect(tid('open_background_edit')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.bgEdit);
    expect(bodyText()).toContain(DICTIONARIES.ko.fontLabelShort);
    // 남은 시간 카운트다운 박스 대신 `요금 안내 보기 ›` 링크만 남는다
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(bodyText()).not.toMatch(/시간 \d+분 \d+초 남음/);
    expect(mustTid('open_pricing_link').textContent).toContain(DICTIONARIES.ko.viewPlans);
    expect(tid('room_title_text')?.textContent).toBe('Ki-Meetup');
    expect(tid('room_title_edit')?.textContent).toContain('✏️');
    expect(tid('open_invite')).not.toBeNull();
    expect(tid('translate_switch_main')).not.toBeNull();
    expect(bodyText()).toContain('사람 (2/2) · AI 게스트 (2/2)');
    expect(tid('participant_avatar_u_kiwi_default')).not.toBeNull();

    // 홈 탭에는 채팅 말풍선·입력창·IT 결과물 창이 렌더되지 않는다
    expect(tid('chat_tab')).toBeNull();
    expect(tid('composer')).toBeNull();
    expect(tid('composer_input')).toBeNull();
    expect(tid('artifact_window')).toBeNull();
    expect(tid('chat_message_list')).toBeNull();
    expect(tid('message_avatar')).toBeNull();
    expect(bodyText()).not.toContain('20초 손세정 타이머');
    expect(bodyText()).not.toContain('Great! I brought a tiny headline generator idea');
  });

  it('2번 Meetup 탭으로 전환하면 IT 결과물 창 + 독립 채팅창만 남고, 홈 요소는 사라진다', async () => {
    mount(freshState());
    await settle();

    clickTid('tab_chat');
    await settle();

    expect(selectedTab()).toBe('tab_chat');
    expect(tid('home_tab')).toBeNull();
    expect(tid('chat_tab')).not.toBeNull();

    // 홈 요소 미노출
    expect(tid('broadcast_stage')).toBeNull();
    expect(tid('open_background_edit')).toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.viewPlans);
    expect(tid('open_pricing_link')).toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.bgEdit);
    expect(bodyText()).not.toContain('사람 (2/2) · AI 게스트 (2/2)');
    expect(tid('participant_avatar_u_kiwi')).toBeNull();
    expect(tid('translate_switch_main')).toBeNull();

    // 상단 IT 결과물 창 + 독립 채팅창
    expect(tid('artifact_window')).not.toBeNull();
    expect(tid('chat_message_list')).not.toBeNull();
    expect(tid('composer')).not.toBeNull();
    expect(tid('composer_input')).not.toBeNull();
    expect(bodyText()).toContain('Great! I brought a tiny headline generator idea');

    // 다시 1번 Home으로 돌아오면 채팅 요소가 사라진다
    clickTid('tab_home');
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('chat_tab')).toBeNull();
    expect(tid('composer')).toBeNull();
    expect(tid('broadcast_stage')).not.toBeNull();
  });

  it('IT 결과물 창은 채팅 탭 맨 위에 고정되고(스크롤 영역 바깥) 가장 최근 결과물의 「바로 실행」을 제공한다', async () => {
    mount(freshState());
    await settle();
    clickTid('tab_chat');
    await settle();

    const chatTab = mustTid('chat_tab');
    const windowEl = mustTid('artifact_window');
    const messageList = mustTid('chat_message_list');
    const composerDock = mustTid('chat_composer_dock');

    // 고정 배치: 채팅 탭 바로 아래, 메시지 스크롤 영역 바깥에 있다
    expect(windowEl.parentElement?.parentElement?.parentElement).toBe(chatTab);
    expect(messageList.contains(windowEl)).toBe(false);
    expect(composerDock.contains(windowEl)).toBe(false);
    // DOM 순서: IT 결과물 창 → 메시지 리스트 → 하단 입력창
    expect(windowEl.compareDocumentPosition(messageList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(messageList.compareDocumentPosition(composerDock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 메시지 리스트 안에 말풍선과 결과물 카드가 있다
    expect(messageList.contains(tid('message_avatar'))).toBe(true);
    expect(messageList.contains(tid('artifact_art_wash_timer'))).toBe(true);

    // 가장 최근 결과물 정보 + 바로 실행 버튼
    expect(mustTid('artifact_window_title').textContent).toBe('20초 손세정 타이머');
    expect(mustTid('artifact_window_run').textContent).toContain(DICTIONARIES.ko.runNow);
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactWindowTitle);
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactBadge);
    expect(mustTid('artifact_window').textContent).toContain('키래');
    expect(mustTid('artifact_window').textContent).toMatch(/▶\s*0/);

    // 바로 실행 → 샌드박스 모달이 열리고 실행 횟수가 늘어난다
    clickTid('artifact_window_run');
    await settle();
    expect(tid('sandbox_modal')).not.toBeNull();
    expect(mustTid('artifact_window').textContent).toMatch(/▶\s*1/);

    clickTid('modal_close');
    await settle();
    await finishModalExit('sandbox_modal');
    expect(tid('sandbox_modal')).toBeNull();

    // 접기/펼치기: 접어도 제목·바로 실행은 남고, 펼치면 파일 열기가 다시 보인다
    expect(tid('artifact_window_open_file')).not.toBeNull();
    clickTid('artifact_window_toggle');
    await settle();
    expect(tid('artifact_window_open_file')).toBeNull();
    expect(mustTid('artifact_window_title').textContent).toBe('20초 손세정 타이머');
    expect(tid('artifact_window_run')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactWindowExpand);

    clickTid('artifact_window_toggle');
    await settle();
    expect(tid('artifact_window_open_file')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactWindowCollapse);
  });

  it('가장 최근 메시지에 첨부된 결과물을 상단 창에 보여준다 (여러 개일 때 최신 우선)', async () => {
    const base = freshState();
    const newer = {
      ...base.artifacts.art_wash_timer!,
      id: 'art_headline',
      title: '브런치 한 줄 문구 생성기',
      createdAt: new Date(Date.parse(base.artifacts.art_wash_timer!.createdAt) + 60000).toISOString(),
    };
    const state: RoomState = {
      ...base,
      artifacts: { ...base.artifacts, art_headline: newer },
      messages: [
        ...base.messages,
        {
          id: 'msg_newer',
          roomId: base.room.id,
          memberId: 'ai_pickle',
          body: '브런치 카페용 한 줄 문구 생성기를 공유했어요.',
          originalLang: 'en',
          artifactId: 'art_headline',
          createdAt: newer.createdAt,
        },
      ],
    };
    mount(state);
    await settle();
    clickTid('tab_chat');
    await settle();

    expect(mustTid('artifact_window_title').textContent).toBe('브런치 한 줄 문구 생성기');
    // 첫 번째 결과물은 메시지 말풍선 카드로 여전히 남아 있다
    expect(tid('artifact_art_wash_timer')).not.toBeNull();
  });

  it('공유된 IT 결과물이 없으면 상단 창에 빈 안내를 보여주고 바로 실행 버튼은 없다', async () => {
    mount(emptyArtifactState());
    await settle();
    clickTid('tab_chat');
    await settle();

    expect(tid('artifact_window')).not.toBeNull();
    expect(mustTid('artifact_window').textContent).toContain(DICTIONARIES.ko.artifactWindowEmpty);
    expect(tid('artifact_window_run')).toBeNull();
    expect(tid('artifact_window_toggle')).toBeNull();
    // 채팅창은 그대로 동작한다
    expect(tid('composer')).not.toBeNull();
  });

  it('홈 탭 하단 「채팅창으로 이동」 버튼으로도 2번 Meetup 탭에 진입한다', async () => {
    mount(freshState());
    await settle();

    expect(mustTid('home_go_chat').textContent).toContain('Meetup');
    clickTid('home_go_chat');
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    expect(tid('chat_tab')).not.toBeNull();
    expect(tid('artifact_window_run')).not.toBeNull();
  });

  it('채팅 탭에서 메시지를 보내면 말풍선이 추가되고 입력창이 비워진다 (탭 전환과 무관하게 대화 상태 유지)', async () => {
    mount(freshState());
    await settle();
    clickTid('tab_chat');
    await settle();

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(input, '@키래 안녕');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    clickTid('composer_send');
    await settle();
    expect(tid('chat_message_list')?.textContent).toContain('@키래 안녕');
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('');

    // 홈 탭에 갔다가 돌아와도 메시지가 유지된다
    clickTid('tab_home');
    await settle();
    clickTid('tab_chat');
    await settle();
    expect(tid('chat_message_list')?.textContent).toContain('@키래 안녕');
  });

  it('전 언어 탭 라벨은 🏠 Home · 💬 Meetup으로 동일하고, 탭 전환 문구는 현재 언어로 표시된다', async () => {
    for (const locale of ['ko', 'en', 'ja', 'es'] as const) {
      mount(freshState(), locale);
      await settle();
      expect(mustTid('tab_home').textContent, locale).toBe('🏠 Home');
      expect(mustTid('tab_chat').textContent, locale).toBe('💬 Meetup');
      expect(mustTid('home_go_chat').textContent, locale).toContain(DICTIONARIES[locale].goToChat);
      clickTid('tab_chat');
      await settle();
      expect(mustTid('artifact_window').textContent, locale).toContain(DICTIONARIES[locale].artifactWindowTitle);
      expect(mustTid('artifact_window_run').textContent, locale).toContain(DICTIONARIES[locale].runNow);
      // cleanup for next locale
      act(() => root!.unmount());
      root = null;
      container?.remove();
      container = null;
      document.body.innerHTML = '';
    }
  });
});

describe('탭 스와이프 제스처 (손가락으로 밀어 탭 넘기기)', () => {
  it('1번 Home에서 왼쪽으로 밀면 2번 Meetup, Meetup에서 오른쪽으로 밀면 Home으로 전환된다', async () => {
    mount(freshState());
    await settle();
    expect(selectedTab()).toBe('tab_home');

    // 홈 콘텐츠 위에서 왼쪽 스와이프 (dx = -120, dy = 12 → 뚜렷한 수평 이동)
    swipe(mustTid('home_tab'), 220, 300, 100, 312);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    expect(tid('chat_tab')).not.toBeNull();
    expect(tid('artifact_window')).not.toBeNull();

    // 채팅 메시지 리스트 위에서 오른쪽 스와이프 (dx = +110, dy = -8)
    swipe(mustTid('chat_message_list'), 80, 400, 190, 392);
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('home_tab')).not.toBeNull();
    expect(tid('broadcast_stage')).not.toBeNull();

    // Meetup 탭에서 또 왼쪽으로 밀어도 그대로 Meetup
    clickTid('tab_chat');
    await settle();
    swipe(mustTid('chat_message_list'), 220, 300, 100, 300);
    await settle();
    expect(selectedTab()).toBe('tab_chat');

    // 홈 탭에서 오른쪽으로 밀어도 그대로 Home
    clickTid('tab_home');
    await settle();
    swipe(mustTid('home_tab'), 100, 300, 220, 300);
    await settle();
    expect(selectedTab()).toBe('tab_home');
  });

  it('세로 스크롤·작은 이동·사선 이동은 탭을 넘기지 않는다', async () => {
    mount(freshState());
    await settle();

    // 세로 스크롤 (dx = -10, dy = 220)
    swipe(mustTid('home_tab'), 200, 500, 190, 280);
    await settle();
    expect(selectedTab()).toBe('tab_home');

    // 임계값 미만 수평 이동 (|dx| = 40 → 통과 못 함)
    swipe(mustTid('home_tab'), 200, 300, 200 - SWIPE_MIN_DX, 300);
    await settle();
    expect(selectedTab()).toBe('tab_home');

    // 사선 이동: |dx| = 70 > 18 이지만 |dy| = 60 → 70 > 60 * 1.5 = 90 거짓 (세로 스크롤 우선)
    swipe(mustTid('home_tab'), 200, 300, 130, 360);
    await settle();
    expect(selectedTab()).toBe('tab_home');

    // 경계 바로 위: dx = -57, dy = 35 → 57 > 18 이고 57 > 35 * 1.5 = 52.5 → 전환
    swipe(mustTid('home_tab'), 200, 300, 143, 335);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
  });

  it('참여자 스트립(ParticipantStrip) 가로 스크롤 위에서 미는 터치는 탭을 넘기지 않는다', async () => {
    mount(freshState());
    await settle();

    // 참여자 카드(내 아바타) 위에서 왼쪽으로 밀어도 Home 유지 (가로 스크롤 영역)
    swipe(mustTid('participant_avatar_u_kiwi_default'), 320, 700, 140, 705);
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('home_tab')).not.toBeNull();

    // 참여자 관리(+) 카드 위에서도 동일
    swipe(mustTid('open_members'), 320, 700, 180, 700);
    await settle();
    expect(selectedTab()).toBe('tab_home');

    // 스트립을 벗어나 홈 콘텐츠 위에서 밀면 정상 전환된다 (가드가 남아 있지 않음)
    swipe(mustTid('home_tab'), 320, 300, 180, 305);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
  });

  it('채팅 입력창(Composer) 영역에서 시작한 가로 터치는 탭을 넘기지 않는다', async () => {
    mount(freshState());
    await settle();
    clickTid('tab_chat');
    await settle();

    swipe(mustTid('composer_input'), 300, 800, 120, 802);
    await settle();
    expect(selectedTab()).toBe('tab_chat');

    // 상단 IT 결과물 창 위에서는 가로 스와이프로 홈에 돌아올 수 있다
    swipe(mustTid('artifact_window'), 120, 150, 300, 152);
    await settle();
    expect(selectedTab()).toBe('tab_home');
  });

  it('resolveSwipeTab 판정: |dx| > 18 이고 |dx| > |dy| * 1.5 일 때만 왼쪽=Meetup · 오른쪽=Home', () => {
    expect(SWIPE_MIN_DX).toBe(18);
    expect(SWIPE_DIRECTION_RATIO).toBe(1.5);
    expect(resolveSwipeTab({ x: 200, y: 0 }, { x: 200 - 19, y: 0 })).toBe('chat');
    expect(resolveSwipeTab({ x: 200, y: 0 }, { x: 200 - 18, y: 0 })).toBeNull();
    expect(resolveSwipeTab({ x: 200, y: 0 }, { x: 200 + 19, y: 0 })).toBe('home');
    expect(resolveSwipeTab({ x: 200, y: 0 }, { x: 200 + 18, y: 0 })).toBeNull();
    // |dx| = 100, |dy| = 66 → 100 > 99 통과
    expect(resolveSwipeTab({ x: 300, y: 0 }, { x: 200, y: 66 })).toBe('chat');
    // |dx| = 100, |dy| = 67 → 100 > 100.5 거짓
    expect(resolveSwipeTab({ x: 300, y: 0 }, { x: 200, y: 67 })).toBeNull();
    // 짧은 스와이프(|dx| = 24)도 세로 이동이 작으면 인식 (18px 임계값)
    expect(resolveSwipeTab({ x: 200, y: 100 }, { x: 176, y: 108 })).toBe('chat');
  });

  it('웹(iOS 사파리) DOM 터치 리스너: tab_content 노드에 직접 붙은 passive 리스너가 스와이프를 판정한다', async () => {
    mount(freshState());
    await settle();
    const tabContent = mustTid('tab_content');
    // tab_content 위에서 직접 시작한 터치도 인식된다
    swipe(tabContent, 240, 400, 180, 406); // dx=-60, dy=6
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    swipe(mustTid('tab_content'), 120, 300, 180, 304); // dx=+60
    await settle();
    expect(selectedTab()).toBe('tab_home');
    // 방향 비율: |dx|=50, |dy|=30 → 50 > 45 (|dy|*1.5) 통과
    swipe(mustTid('tab_content'), 200, 300, 150, 330);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    // |dx|=44, |dy|=30 → 44 > 45 거짓 → 전환 안 함 (세로 스크롤 중 오인 방지)
    swipe(mustTid('tab_content'), 200, 300, 244, 330);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    // 짧은 수평 스와이프 |dx|=18 경계: 18 은 부족, 19 는 통과 (18px 임계값)
    swipe(mustTid('tab_content'), 200, 300, 218, 300);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    swipe(mustTid('tab_content'), 200, 300, 219, 300);
    await settle();
    expect(selectedTab()).toBe('tab_home');
  });

  it('DOM 터치 리스너는 모두 { passive: true } 로 등록되고 tab_content·스크롤 영역은 touch-action: pan-y 를 쓴다', async () => {
    const touchRegistrations: { target: EventTarget; type: string; options: unknown }[] = [];
    // happy-dom 의 요소(addEventListener 를 소유한 프로토타입)를 직접 감싼다
    const probe = document.createElement('div');
    let owner: object = probe;
    while (owner && !Object.prototype.hasOwnProperty.call(owner, 'addEventListener')) {
      owner = Object.getPrototypeOf(owner) as object;
    }
    const original = (owner as { addEventListener: EventTarget['addEventListener'] }).addEventListener;
    const patched = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type.startsWith('touch')) touchRegistrations.push({ target: this, type, options });
      return original.call(this, type, listener, options);
    };
    (owner as { addEventListener: unknown }).addEventListener = patched;
    try {
      mount(freshState());
      await settle();
      const tabContent = mustTid('tab_content');
      const onTabContent = touchRegistrations.filter((r) => r.target === tabContent);
      expect(onTabContent.map((r) => r.type).sort()).toEqual(['touchcancel', 'touchend', 'touchmove', 'touchstart']);
      for (const reg of onTabContent) {
        expect((reg.options as AddEventListenerOptions | undefined)?.passive, reg.type).toBe(true);
      }
      // 스크롤 영역에도 touch-action: pan-y 가 적용된다 (RNW 인라인 스타일)
      expect((tabContent.getAttribute('style') ?? '').toLowerCase()).toContain('touch-action: pan-y');
      expect(window.getComputedStyle(tabContent).touchAction).toBe('pan-y');
      expect(window.getComputedStyle(mustTid('home_tab')).touchAction).toBe('pan-y');

      // 채팅 탭의 말풍선 영역 터치 리스너도 passive 다
      clickTid('tab_chat');
      await settle();
      const chatList = mustTid('chat_message_list');
      const onChatList = touchRegistrations.filter((r) => r.target === chatList);
      expect(onChatList.length).toBeGreaterThan(0);
      for (const reg of onChatList) {
        expect((reg.options as AddEventListenerOptions | undefined)?.passive, reg.type).toBe(true);
      }
    } finally {
      (owner as { addEventListener: unknown }).addEventListener = original;
    }
  });
});

describe('당겨서 새로고침 (Pull-to-Refresh, 홈 맨 위에서 아래로 당기기)', () => {
  it('resolvePullToRefresh: scrollY <= 0 이고 dy > 70 && dy > |dx| * 1.5 일 때만 새로고침', () => {
    expect(PULL_REFRESH_MIN_DY).toBe(70);
    expect(PULL_REFRESH_DIRECTION_RATIO).toBe(1.5);
    // 맨 위에서 아래로 120px 당김 → 새로고침
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 200, y: 220 }, 0)).toBe(true);
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 210, y: 220 }, 0)).toBe(true);
    // 임계값 경계: dy = 70 은 부족, 71 은 통과
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 200, y: 170 }, 0)).toBe(false);
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 200, y: 171 }, 0)).toBe(true);
    // 스크롤이 내려져 있으면(scrollY > 0) 당겨도 새로고침하지 않는다
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 200, y: 260 }, 30)).toBe(false);
    // 위로 미는 스크롤은 새로고침이 아니다
    expect(resolvePullToRefresh({ x: 200, y: 400 }, { x: 200, y: 220 }, 0)).toBe(false);
    // 가로 이동이 크면(dy <= |dx| * 1.5) 좌우 탭 스와이프에 양보한다
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 100, y: 200 }, 0)).toBe(false);
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 140, y: 180 }, 0)).toBe(false);
    // 경계 바로 위: dx = 60, dy = 91 → 91 > 90 통과
    expect(resolvePullToRefresh({ x: 200, y: 100 }, { x: 140, y: 191 }, 0)).toBe(true);
  });

  it('홈 맨 위에서 아래로 당기면 ↻ 새로고침… 인디케이터가 뜨고 탭은 바뀌지 않는다', async () => {
    mount(freshState());
    await settle();
    expect(tid('pull_refresh_indicator')).toBeNull();

    // 홈 맨 위(scrollTop=0)에서 아래로 120px 당김
    swipe(mustTid('home_tab'), 200, 120, 210, 240);
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('pull_refresh_indicator')).not.toBeNull();
    expect(mustTid('pull_refresh_indicator').textContent).toBe(DICTIONARIES.ko.pullToRefresh);
    // 정적 ↻ 문자만이 아니라 실제로 도는 ActivityIndicator 스피너가 함께 표시된다
    expect(tid('pull_refresh_spinner')).not.toBeNull();
    expect(bodyText()).toContain('↻ 새로고침…');
    // 타이머(450ms)가 새로고침을 실행하기 전에 언마운트해 정리한다
    act(() => root!.unmount());
    root = null;
  });

  it('Meetup 탭이거나 스크롤이 내려가 있으면 당겨도 새로고침 인디케이터가 뜨지 않는다', async () => {
    mount(freshState());
    await settle();

    // 홈 스크롤이 내려져 있으면(scrollTop > 0) 당겨도 새로고침 아님
    const homeTab = mustTid('home_tab');
    homeTab.scrollTop = 40;
    swipe(homeTab, 200, 120, 200, 260);
    await settle();
    expect(tid('pull_refresh_indicator')).toBeNull();
    homeTab.scrollTop = 0;

    // Meetup 탭에서 같은 세로 당김을 해도 새로고침하지 않음
    clickTid('tab_chat');
    await settle();
    swipe(mustTid('chat_message_list'), 200, 120, 200, 260);
    await settle();
    expect(selectedTab()).toBe('tab_chat');
    expect(tid('pull_refresh_indicator')).toBeNull();
  });

  it('pullOffsetFor: 아래로 당긴 거리 × 0.45 감쇠, 최대 56px, 위로/0/비정상 값은 0', () => {
    expect(PULL_MAX_OFFSET).toBe(56);
    expect(PULL_DAMPING).toBe(0.45);
    expect(pullOffsetFor(0)).toBe(0);
    expect(pullOffsetFor(-30)).toBe(0);
    expect(pullOffsetFor(Number.NaN)).toBe(0);
    expect(pullOffsetFor(40)).toBe(18);
    expect(pullOffsetFor(100)).toBe(45);
    // 56px 상한 (dy 124.44 이상)
    expect(pullOffsetFor(125)).toBe(56);
    expect(pullOffsetFor(400)).toBe(56);
  });

  it('홈을 아래로 끌면 화면(Home 컨테이너)과 스피너가 함께 내려오고, 놓으면 제자리로 돌아오며 새로고침이 된다', async () => {
    mount(freshState());
    await settle();
    const homeTab = mustTid('home_tab');
    // 당기기 전: 인디케이터 없음, transform 없음
    expect(tid('pull_refresh_indicator')).toBeNull();
    expect(window.getComputedStyle(homeTab).transform).not.toContain('translateY(36px)');

    const touch = (type: string, clientY: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      const points = type === 'touchend' ? [] : [{ identifier: 1, clientX: 200, clientY }];
      Object.defineProperty(ev, 'touches', { value: points });
      Object.defineProperty(ev, 'changedTouches', { value: [{ identifier: 1, clientX: 200, clientY }] });
      return ev;
    };
    // touchstart → touchmove (dy = 80px → 오프셋 36px): 손가락을 따라 내려오는 중
    act(() => {
      homeTab.dispatchEvent(touch('touchstart', 120));
      homeTab.dispatchEvent(touch('touchmove', 200));
    });
    await settle();
    // 당기는 중에도 스피너 인디케이터가 함께 표시되고, 화면과 같은 오프셋(36px)만큼 같이 내려온다
    expect(tid('pull_refresh_indicator')).not.toBeNull();
    expect(tid('pull_refresh_spinner')).not.toBeNull();
    expect(window.getComputedStyle(homeTab).transform).toContain('translateY(36px)');
    expect(window.getComputedStyle(mustTid('pull_refresh_indicator')).transform).toContain('translateY(36px)');
    // 놓으면 부드럽게 돌아오는 CSS 전환(transform 200ms)이 적용된다 (당기는 중엔 전환 없음)
    expect(window.getComputedStyle(homeTab).transitionDuration).not.toBe('200ms');

    // 손을 놓으면(touchend, dy 80 > 70) 새로고침이 시작되고 화면은 제자리 오프셋(0)으로 돌아간다
    act(() => {
      homeTab.dispatchEvent(touch('touchend', 200));
    });
    await settle();
    expect(selectedTab()).toBe('tab_home');
    expect(tid('pull_refresh_indicator')).not.toBeNull();
    expect(window.getComputedStyle(homeTab).transform).not.toContain('translateY(36px)');
    expect(window.getComputedStyle(homeTab).transitionDuration).toBe('200ms');
    expect(window.getComputedStyle(mustTid('pull_refresh_indicator')).transform).not.toContain('translateY(36px)');

    // 타이머(450ms)가 새로고침을 실행하기 전에 언마운트해 정리한다
    act(() => root!.unmount());
    root = null;
  });

  it('앱바 브랜드는 numberOfLines=1(한 줄 고정)이라 390px에서도 두 줄로 꺾이지 않는다', async () => {
    mount(freshState());
    await settle();
    const brand = mustTid('app_brand');
    expect(brand.textContent).toBe(APP_BRAND_NAME);
    expect(APP_BRAND_NAME).toBe('Ki-Meetup');
    // numberOfLines=1 → nowrap 한 줄 스타일이 적용된다
    const style = window.getComputedStyle(brand);
    const classText = brand.className;
    expect(style.whiteSpace === 'nowrap' || (brand.getAttribute('style') ?? '').includes('nowrap')).toBe(true);
    expect(classText.length).toBeGreaterThan(0);
  });
});

describe('새로고침 — 라이브 모드에서는 가벼운 스냅샷 재조회(refreshLive), 실패·비라이브만 reloadPage fallback', () => {
  it('라이브 모드에서 refreshLive가 성공하면 페이지 reload 없이 true를 반환한다', async () => {
    const refreshLive = vi.fn(async () => true);
    expect(await refreshRoomLight(true, refreshLive)).toBe(true);
    expect(refreshLive).toHaveBeenCalledTimes(1);
  });

  it('라이브 모드에서 refreshLive가 false를 반환하거나 던지면 false를 반환한다 (reloadPage fallback)', async () => {
    expect(await refreshRoomLight(true, async () => false)).toBe(false);
    expect(
      await refreshRoomLight(true, async () => {
        throw new Error('boom');
      }),
    ).toBe(false);
  });

  it('비라이브(데모/오류) 모드에서는 refreshLive를 부르지 않는다', async () => {
    const refreshLive = vi.fn(async () => true);
    expect(await refreshRoomLight(false, refreshLive)).toBe(false);
    expect(refreshLive).not.toHaveBeenCalled();
  });
});
