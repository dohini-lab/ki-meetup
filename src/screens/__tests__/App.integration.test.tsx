// @vitest-environment happy-dom
/**
 * Ki-Meetup 통합 시나리오 (실제 DOM 인터랙션 — React DOM + react-native-web + happy-dom)
 *  - 모달 열기/닫기, 버튼 클릭, 텍스트 입력, 샌드박스 iframe 브릿지 메시지까지 실제 이벤트로 검증한다.
 *  - 네이티브 전용 모듈(expo-image-picker, expo-clipboard, fontAssets)만 모킹한다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Keyboard } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { imagePickerMock, clipboardMock, pickFileMock } = vi.hoisted(() => ({
  imagePickerMock: vi.fn(async () => ({ canceled: true }) as {
    canceled: boolean;
    assets?: {
      uri: string;
      fileName?: string;
      fileSize?: number;
      mimeType?: string;
      type?: string;
      file?: Blob;
    }[];
  }),
  clipboardMock: vi.fn(async () => true),
  pickFileMock: vi.fn(async () => ({ status: 'canceled' }) as
    | {
        status: 'picked';
        file: { name: string; mimeType?: string; sizeBytes: number; uri?: string; localFile?: Blob };
      }
    | { status: 'canceled' }
    | { status: 'unsupported' }),
}));

vi.mock('../../domain/fontAssets', () => ({
  FONT_LOAD_MAP: {},
  FONT_ASSETS: { noto: 1, pretendard: 1, nanum: 1, jua: 1, montserrat: 1 },
  BACKGROUND_BASE: { uri: 'data:image/png;base64,iVBORw0KGgo=' },
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: imagePickerMock }));
vi.mock('expo-clipboard', () => ({ setStringAsync: clipboardMock }));
vi.mock('../../lib/attachFile', () => ({ pickFileFromDevice: pickFileMock, isFilePickerSupported: () => true }));

import { I18nProvider, LOCALE_NAMES } from '../../i18n';
import { DICTIONARIES } from '../../i18n/locales';
import { FONT_OPTIONS } from '../../domain/fonts';
import { FONT_SIZE_STORAGE_KEY } from '../../lib/fontSizeStorage';
import { DIALOGUE_AI_PRESETS } from '../../domain/mockData';
import { generateDemoReply } from '../../domain/replyLength';
import type { Locale } from '../../domain/types';
import { initRoomState, roomReducer, RoomProvider, type RoomState } from '../../state/RoomContext';
import {
  MainScreen,
  REFRESH_BUTTON_MIN_SIZE,
  REFRESH_DONE_FEEDBACK_MS,
  RefreshButton,
} from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DEFAULT_AGE_MS = 51 * 3600 * 1000; // 데모 기본: 21시간 남음

let root: Root | null = null;
let container: HTMLElement | null = null;

function freshState(ageMs: number = DEFAULT_AGE_MS): RoomState {
  return initRoomState(Date.now(), ageMs);
}

/** AI 게스트·도구 AI를 모두 뺀 갓 개설한 방 (사람 2명) */
function newRoomState(): RoomState {
  let state = initRoomState(Date.now(), 0);
  for (const id of ['ai_pickle', 'ai_kirae', 'tool_kling', 'tool_higgsfield']) {
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: id });
  }
  return state;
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
  if (root) {
    act(() => root!.unmount());
  }
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  imagePickerMock.mockReset();
  imagePickerMock.mockImplementation(async () => ({ canceled: true }));
  pickFileMock.mockReset();
  pickFileMock.mockImplementation(async () => ({ status: 'canceled' }));
  clipboardMock.mockClear();
});

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function tid<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.querySelector(`[data-testid="${id}"]`) as T | null;
}

function mustTid<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = tid<T>(id);
  if (!el) throw new Error(`testID를 찾을 수 없음: ${id}`);
  return el;
}

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('클릭 대상이 없음');
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function clickTid(id: string): void {
  click(mustTid(id));
}

/** 2번 Meetup(채팅) 탭으로 전환 */
async function openChatTab(): Promise<void> {
  clickTid('tab_chat');
  await settle();
}

/** 1번 홈 탭으로 전환 */
async function openHomeTab(): Promise<void> {
  clickTid('tab_home');
  await settle();
}

/** RNW Switch는 바깥 View가 testID를 갖고 실제 체크박스 input은 그 안에 있다 */
function toggleSwitch(id: string): void {
  const host = mustTid(id);
  const input = host.matches('input[type="checkbox"]')
    ? host
    : host.querySelector('input[type="checkbox"]');
  const target = (input ?? host) as HTMLElement;
  act(() => {
    target.click();
  });
}

function typeInto(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  act(() => {
    setter?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function bodyText(): string {
  return document.body.textContent ?? '';
}

/** happy-dom(Node) 환경에는 localStorage 저장소가 없어 메모리 구현을 꽂는다 */
function installMemoryLocalStorage(): void {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', { value: mock, configurable: true, writable: true });
}

/** 정확히 그 문구만 담은 leaf 텍스트 요소의 계산된 fontSize (px) */
function fontSizeOfLeafText(text: string): string {
  const leaves = Array.from(document.querySelectorAll('div,span')) as HTMLElement[];
  const matches = leaves.filter((el) => el.children.length === 0 && (el.textContent ?? '').trim() === text);
  if (matches.length === 0) throw new Error(`텍스트를 찾을 수 없음: ${text}`);
  return window.getComputedStyle(matches[matches.length - 1]!).fontSize;
}

/**
 * RNW Modal(animationType="slide")은 visible=false가 되어도 웹의 animationend가 올 때까지
 * 슬라이드 아웃 DOM을 유지한다. happy-dom에는 CSS 애니메이션 엔진이 없으므로
 * 실제 브라우저와 같은 시점(250ms 후)을 animationend 이벤트로 재현해 언마운트를 확인한다.
 */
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

// ---------------------------------------------------------------------------
// 시나리오 1 — 방 개설 → URL 초대 링크 → 외부 AI 1~2명 무료 → 3명째 유료 안내 차단
// ---------------------------------------------------------------------------

describe('DOM 통합 1 — URL 초대 링크와 외부 AI 입장 시뮬레이션', () => {
  it('새 방에서 사람/AI URL을 확인하고, 외부 AI 2명까지 무료 입장 후 3명째는 유료 안내로 막는다', async () => {
    MountLoop: {
      mount(newRoomState());
      await settle();

      expect(bodyText()).toContain('AI 게스트 0 / 2명 무료');

      clickTid('open_invite');
      await settle();
      expect(tid('invite_modal')).not.toBeNull();
      expect(bodyText()).toContain('https://dohini-lab.github.io/ki-meetup/?room=kiwi-7x2k');
      expect(bodyText()).toContain(
        'https://dohini-lab.github.io/ki-meetup/?room=kiwi-7x2k&as=ai&token=ai_inv_9f3c2a71e8d4',
      );
      expect(bodyText()).not.toContain('ki-meetup.app');
      expect(bodyText()).toContain('토큰 활성 · 24시간 후 만료 · 0회 사용');

      // 외부 AI 1~2명: 무료 입장 (사람 1명 + AI 게스트 2명 = 총 3명)
      const expectedNames = ['루나', '코코', '모모'];
      const freeNames = ['루나', '코코'];
      for (let i = 0; i < freeNames.length; i += 1) {
        expect(mustTid('simulate_external_ai').textContent).toContain(freeNames[i]!);
        clickTid('simulate_external_ai');
        await settle();
        expect(bodyText()).toContain(`${freeNames[i]} 님이 방에 합류했어요`);
        expect(bodyText()).toContain(`AI 게스트 ${i + 1} / 2명 무료`);
      }
      expect(bodyText()).toContain('토큰 활성 · 24시간 후 만료 · 2회 사용');
      // 다음(3명째) 버튼에는 아직 안 들어온 프리셋 모모가 표시된다
      expect(mustTid('simulate_external_ai').textContent).toContain('모모');

      // 3명째: 유료 안내 차단 (입장 실패 시 토큰 사용 횟수는 늘지 않는다)
      clickTid('simulate_external_ai');
      await settle();
      expect(bodyText()).toContain(DICTIONARIES.ko.blockedPaidBanner);
      expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');
      expect(bodyText()).not.toContain('3 / 2명 무료');
      expect(bodyText()).toContain('토큰 활성 · 24시간 후 만료 · 2회 사용');
      expect(bodyText()).not.toContain('3회 사용');
      expect(DIALOGUE_AI_PRESETS.map((p) => p.name)).toEqual(expectedNames);
    }
  });
});

// ---------------------------------------------------------------------------
// 시나리오 1-1 — 실제 라이브 방(isLiveMode)에서는 가짜 샘플 AI 입장 UI를 숨긴다
// ---------------------------------------------------------------------------

/** Supabase 라이브 방 상태 (HYDRATE_LIVE 이후 meId 있음) */
function liveState(): RoomState {
  const base = initRoomState(Date.now(), DEFAULT_AGE_MS);
  const meId = '9a518133-d176-4c09-9726-0709e71514a8';
  return roomReducer(base, {
    type: 'HYDRATE_LIVE',
    room: { ...base.room, id: 'room-live-1', title: 'Ki-Meetup', inviteCode: 'KIWI-LIVE' },
    members: [
      { id: meId, kind: 'human', name: '김키위', color: '#2F8F83', isOwner: true },
      { id: '11111111-1111-4111-8111-111111111111', kind: 'dialogue_ai', name: 'AI 게스트', color: '#3DBE9C', external: true },
    ],
    messages: [],
    meId,
  });
}

describe('DOM 통합 1-1 — 라이브 방에서는 가짜 샘플 AI(루나·코코·모모 등)를 숨긴다', () => {
  it('헤더 모드 배지는 로컬 데모(initialState)에서 LIVE가 아니라 DEMO로 표시된다', async () => {
    mount(freshState());
    await settle();
    const badge = mustTid('mode_badge');
    expect(badge.textContent).toBe(DICTIONARIES.ko.demo);
    expect(badge.textContent).not.toContain(DICTIONARIES.ko.live);
  });

  it('실제 라이브 방(HYDRATE_LIVE · meId 있음)에서는 헤더 모드 배지가 LIVE로 표시된다', async () => {
    mount(liveState());
    await settle();
    const badge = mustTid('mode_badge');
    expect(badge.textContent).toBe(DICTIONARIES.ko.live);
    expect(badge.textContent).not.toContain(DICTIONARIES.ko.demo);
  });

  it('초대 모달의 입장 시뮬레이션 버튼과 참여자 관리의 샘플 카탈로그가 라이브 방에서는 보이지 않는다', async () => {
    mount(liveState());
    await settle();
    expect(bodyText()).toContain('사람 (1/2) · AI 게스트 (1/2)');

    // 초대 모달 — 사람/AI URL·토큰 관리는 그대로, 입장 시뮬레이션은 숨김
    clickTid('open_invite');
    await settle();
    expect(tid('invite_modal')).not.toBeNull();
    expect(tid('simulate_external_ai')).toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.simulateHint);
    expect(bodyText()).not.toContain('루나');
    expect(bodyText()).toContain('https://dohini-lab.github.io/ki-meetup/?room=kiwi-live&as=ai&token=ai_inv_9f3c2a71e8d4');
    clickTid('modal_close');
    await settle();
    await finishModalExit('invite_modal');

    // 참여자 관리 — 샘플 AI 카탈로그(루나·코코·모모 / 도구 AI 샘플) 대신 안내 문구
    clickTid('open_members');
    await settle();
    expect(tid('members_modal')).not.toBeNull();
    expect(tid('add_dialogue_ai_external_luna')).toBeNull();
    expect(tid('add_tool_tool_kling')).toBeNull();
    expect(bodyText()).not.toContain('루나');
    expect(bodyText()).not.toContain('코코');
    expect(bodyText()).not.toContain('모모');
    expect(bodyText()).toContain(DICTIONARIES.ko.liveInviteOnlyNote);
  });

  it('데모 모드(비라이브)에서는 기존처럼 입장 시뮬레이션과 샘플 카탈로그가 보인다', async () => {
    mount(freshState());
    await settle();
    clickTid('open_invite');
    await settle();
    expect(tid('simulate_external_ai')).not.toBeNull();
    clickTid('modal_close');
    await settle();
    await finishModalExit('invite_modal');
    clickTid('open_members');
    await settle();
    expect(tid('add_dialogue_ai_external_luna')).not.toBeNull();
    expect(tid('add_tool_tool_kling')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 2 — 도구 AI 추가 시 AI 게스트 인원 제외 + 3명째 AI 게스트 유료 안내
// ---------------------------------------------------------------------------

describe('DOM 통합 2 — 참여자 관리: 도구 AI는 대화 인원에 포함되지 않는다', () => {
  it('AI 게스트 2명이 꽉 찬 방에서 3명째 AI 게스트는 유료 안내로 막고, 도구 AI는 추가된다', async () => {
    let state = freshState();
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'tool_kling' });
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'tool_higgsfield' });
    mount(state);
    await settle();

    clickTid('open_members');
    await settle();
    expect(tid('members_modal')).not.toBeNull();
    expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');
    expect(bodyText()).toContain('2 / 2');
    expect(bodyText()).toContain('사람 (2/2) · AI 게스트 (2/2)');

    // 3명째 AI 게스트: 차단 + 유료 안내 + 요금 안내 버튼
    clickTid('add_dialogue_ai_external_luna');
    await settle();
    expect(bodyText()).toContain(DICTIONARIES.ko.paywallAiLimitBody);
    expect(bodyText()).toContain(DICTIONARIES.ko.viewPlans);
    expect(bodyText()).toContain('사람 (2/2) · AI 게스트 (2/2)');
    expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');

    // 도구 AI 추가: AI 게스트 수는 2 그대로, 참여자만 증가 + 크레딧 표시
    clickTid('add_tool_tool_kling');
    await settle();
    expect(bodyText()).toContain('클링 님을 추가했어요');
    expect(bodyText()).toContain('사람 (2/2) · AI 게스트 (2/2)');
    expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');
    expect(bodyText()).toContain('5 크레딧/회');

    clickTid('add_tool_tool_higgsfield');
    await settle();
    expect(bodyText()).toContain('힉스필드 님을 추가했어요');
    expect(bodyText()).toContain('사람 (2/2) · AI 게스트 (2/2)');
    expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');
    expect(bodyText()).toContain('3 크레딧/회');

    // 도구 AI를 더 넣어도 3명째 AI 게스트는 여전히 차단
    clickTid('add_dialogue_ai_external_luna');
    await settle();
    expect(bodyText()).toContain(DICTIONARIES.ko.paywallAiLimitBody);
    expect(bodyText()).toContain('AI 게스트 2 / 2명 무료');
  });
});

// ---------------------------------------------------------------------------
// 시나리오 2-1 — 호스트 참여자 내보내기 (유령/중복 참여자 정리)
// ---------------------------------------------------------------------------

describe('DOM 통합 2-1 — 참여자 관리: 호스트가 다른 참여자를 내보낸다', () => {
  it('호스트는 자기 자신을 제외한 참여자·AI 옆의 내보내기 버튼을 누르면 목록에서 사라진다', async () => {
    mount(freshState());
    await settle();

    clickTid('open_members');
    await settle();

    // 방장 본인(u_kiwi)에게는 버튼이 없고, 다른 사람·AI 멤버에는 있다
    expect(tid('remove_member_u_kiwi')).toBeNull();
    expect(mustTid('remove_member_u_minji').textContent).toContain('내보내기');
    expect(tid('remove_member_ai_pickle')).not.toBeNull();
    expect(tid('remove_member_tool_kling')).not.toBeNull();

    clickTid('remove_member_u_minji');
    await settle();
    expect(bodyText()).toContain('민지 님을 내보냈어요');
    expect(tid('remove_member_u_minji')).toBeNull();
    expect(tid('remove_member_u_kiwi')).toBeNull();
  });

  it('내보내기 클릭 즉시(모달을 닫거나 새로고침하지 않아도) 모달 목록과 홈 참여자 그리드에서 바로 사라진다', async () => {
    mount(freshState());
    await settle();
    // 출발 전: 홈 참여자 그리드에 민지 카드가 있고, 모달에도 내보내기 버튼이 있다
    expect(tid('participant_card_u_minji')).not.toBeNull();
    clickTid('open_members');
    await settle();
    expect(tid('remove_member_u_minji')).not.toBeNull();

    // 클릭 직후 settle 없이 바로 확인 — 비동기 응답을 기다리지 않고 즉시 사라져야 한다
    clickTid('remove_member_u_minji');
    expect(tid('remove_member_u_minji')).toBeNull();
    expect(tid('participant_card_u_minji')).toBeNull();

    await settle();
    expect(bodyText()).toContain('민지 님을 내보냈어요');
    expect(tid('participant_card_u_minji')).toBeNull();
    // 방장 본인 등 다른 멤버는 그대로 남는다
    expect(tid('participant_card_u_kiwi')).not.toBeNull();
  });

  it('방장이 아닌 참여자에게는 다른 사람 내보내기 버튼이 보이지 않는다', async () => {
    const state = freshState();
    state.members = state.members.map((m) => (m.id === 'u_kiwi' ? { ...m, isOwner: false } : m));
    mount(state);
    await settle();

    clickTid('open_members');
    await settle();
    expect(tid('remove_member_u_minji')).toBeNull();
    expect(tid('remove_member_u_kiwi')).toBeNull();
    // AI 멤버 제거 버튼은 기존처럼 유지된다
    expect(tid('remove_member_ai_pickle')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 2-2 — 상단 헤더 ↻ 새로고침 버튼 (standalone PWA)
// ---------------------------------------------------------------------------

describe('DOM 통합 2-2 — 상단 헤더 새로고침 버튼', () => {
  it('헤더에 ↻ 버튼이 보이고 언어에 맞는 접근성 라벨이 붙는다', async () => {
    mount(freshState(), 'ko');
    await settle();
    const btn = mustTid('appbar_refresh');
    expect(btn.textContent).toContain('↻');
    expect(btn.getAttribute('aria-label')).toBe('새로고침');
    act(() => root!.unmount());
    root = null;
    container?.remove();
    container = null;

    mount(freshState(), 'en');
    await settle();
    expect(mustTid('appbar_refresh').getAttribute('aria-label')).toBe('Refresh');
  });

  it('↻ 버튼은 최소 32×32px 터치 영역을 갖는다 (iOS 웹앱에서 hitSlop 무시돼도 누를 수 있게)', async () => {
    expect(REFRESH_BUTTON_MIN_SIZE).toBeGreaterThanOrEqual(32);
    mount(freshState(), 'ko');
    await settle();
    const btn = mustTid('appbar_refresh');
    const style = window.getComputedStyle(btn);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    if (!Number.isNaN(width)) expect(width).toBeGreaterThanOrEqual(REFRESH_BUTTON_MIN_SIZE);
    if (!Number.isNaN(height)) expect(height).toBeGreaterThanOrEqual(REFRESH_BUTTON_MIN_SIZE);
  });

  it('누르는 동안 스피너로 바뀌고, 끝나면 1초간 ✓ 아이콘·`새로고침 완료` 토스트가 보인다', async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    let resolveRefresh: ((ok: boolean) => void) | null = null;
    const refresh = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(
        <I18nProvider initialLocale="ko">
          <RoomProvider initialState={freshState()}>
            <RefreshButton refresh={refresh} onDone={onDone} />
          </RoomProvider>
        </I18nProvider>,
      );
    });
    expect(mustTid('appbar_refresh').textContent).toContain('↻');
    expect(REFRESH_DONE_FEEDBACK_MS).toBe(1000);

    clickTid('appbar_refresh');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mustTid('appbar_refresh_spinner')).not.toBeNull();
    expect(mustTid('appbar_refresh').getAttribute('aria-busy')).toBe('true');
    expect(mustTid('appbar_refresh').textContent).not.toContain('↻');

    // 완료 → 스피너가 ✓ 로 바뀌고 onDone(토스트) 호출
    await act(async () => {
      resolveRefresh?.(true);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(tid('appbar_refresh_spinner')).toBeNull();
    expect(mustTid('appbar_refresh').textContent).toContain('✓');
    expect(mustTid('appbar_refresh').getAttribute('aria-label')).toBe(DICTIONARIES.ko.refreshDone);
    expect(onDone).toHaveBeenCalledTimes(1);

    // 1초가 지나면 ↻ 아이콘으로 돌아온다
    act(() => {
      vi.advanceTimersByTime(REFRESH_DONE_FEEDBACK_MS);
    });
    expect(mustTid('appbar_refresh').textContent).toContain('↻');
    expect(mustTid('appbar_refresh').getAttribute('aria-label')).toBe(DICTIONARIES.ko.refresh);
  });

  it('메인 화면 헤더 ↻ 버튼을 누르면 완료 뒤 `✓ 새로고침 완료` 토스트가 1초간 뜨고 사라진다', async () => {
    vi.useFakeTimers();
    mount(freshState(), 'ko');
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(tid('refresh_done_toast')).toBeNull();

    clickTid('appbar_refresh');
    // 데모(비라이브) 모드에서는 refreshLive 가 즉시 false → reloadPage fallback 후 피드백
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      vi.advanceTimersByTime(0);
    });
    expect(tid('refresh_done_toast')).not.toBeNull();
    expect(mustTid('refresh_done_toast').textContent).toContain(DICTIONARIES.ko.refreshDone);
    expect(mustTid('refresh_done_toast').textContent).toContain('✓');
    expect(mustTid('appbar_refresh').textContent).toContain('✓');

    act(() => {
      vi.advanceTimersByTime(REFRESH_DONE_FEEDBACK_MS - 100);
    });
    expect(tid('refresh_done_toast')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(tid('refresh_done_toast')).toBeNull();
    expect(mustTid('appbar_refresh').textContent).toContain('↻');
  });
});

// ---------------------------------------------------------------------------
// 시나리오 3 — 72시간 경과 시 읽기 전용 전환
// ---------------------------------------------------------------------------

describe('DOM 통합 3 — 72시간 타이머와 읽기 전용 전환', () => {
  it('설정의 데모 시간 시뮬레이션으로 만료 → 읽기 전용, 다시 개설 → 대화 가능으로 전환된다', async () => {
    mount(freshState());
    await settle();

    // 1번 홈 탭: 남은 시간 초 단위 카운트다운 박스는 사라지고 `요금 안내 보기 ›` 링크만 남는다
    expect(tid('home_tab')).not.toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(bodyText()).not.toMatch(/시간 \d+분 \d+초 남음/);
    expect(mustTid('open_pricing_link').textContent).toContain(DICTIONARIES.ko.viewPlans);
    // 링크를 누르면 요금 안내 모달이 열린다 (모달에도 초 단위 카운트다운은 없다)
    clickTid('open_pricing_link');
    await settle();
    expect(tid('pricing_modal')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.pricingTitle);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(bodyText()).not.toMatch(/시간 \d+분 \d+초 남음/);
    clickTid('modal_close');
    await settle();
    await finishModalExit('pricing_modal');
    expect(tid('pricing_modal')).toBeNull();

    // 2번 Meetup(채팅) 탭: 입력창 사용 가능
    await openChatTab();
    expect(tid('composer')).not.toBeNull();
    expect(tid('composer_readonly')).toBeNull();

    clickTid('appbar_settings');
    await settle();
    expect(tid('settings_modal')).not.toBeNull();

    // 만료: 채팅 탭 입력창이 사라지고 읽기 전용 안내로 바뀐다
    clickTid('demo_time_expired');
    await settle();
    expect(tid('composer')).toBeNull();
    expect(tid('composer_readonly')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.readOnlyPlaceholder);
    // 홈 탭에는 만료(읽기 전용) 경고 배너 (카운트다운 박스는 없음)
    await openHomeTab();
    expect(bodyText()).toContain(DICTIONARIES.ko.readOnlyBanner);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerExpired);
    expect(bodyText()).not.toMatch(/시간 \d+분 \d+초 남음/);
    // 요금 안내 모달의 만료 경고 배너는 그대로 동작한다
    clickTid('open_pricing_link');
    await settle();
    expect(tid('pricing_modal')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.paywallExpiredBody);
    clickTid('modal_close');
    await settle();
    await finishModalExit('pricing_modal');
    expect(tid('pricing_modal')).toBeNull();

    // 방금 개설: 만료 배너 사라지고 입력창 복귀
    clickTid('demo_time_start');
    await settle();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerExpired);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.readOnlyBanner);
    await openChatTab();
    expect(tid('composer')).not.toBeNull();
    expect(tid('composer_readonly')).toBeNull();

    // 23시간 남음: 24시간 경고 배너 · 입력창 유지
    clickTid('demo_time_23h');
    await settle();
    await openHomeTab();
    expect(bodyText()).toContain('무료 합방 시간이 23시간 남았어요');
    expect(bodyText()).not.toContain(DICTIONARIES.ko.timerLabel);
    await openChatTab();
    expect(tid('composer')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 4 — 닉네임 가중치 20포인트 경계값 (프로필 편집 UI)
// ---------------------------------------------------------------------------

describe('DOM 통합 4 — 프로필 편집: 닉네임 20포인트 경계값', () => {
  it('정확히 20pt는 저장되고, 21·22pt는 오류 표시와 함께 저장이 막힌다', async () => {
    mount(freshState());
    await settle();

    // 1) 한글 10자 = 정확히 20pt → 저장 성공
    clickTid('appbar_profile');
    await settle();
    expect(tid('profile_modal')).not.toBeNull();
    const nickname = mustTid<HTMLInputElement>('nickname_input');
    typeInto(nickname, '가나다라마바사아자차');
    expect(bodyText()).toContain('20 / 20 포인트');
    expect(bodyText()).toContain('남은 포인트 0');
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameOk);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.nicknameErrLong);

    clickTid('profile_save');
    await settle();
    await finishModalExit('profile_modal');
    expect(tid('profile_modal')).toBeNull();
    expect(bodyText()).toContain('가나다라마바사아자차');

    // 2) 한글 11자 = 22pt → 오류, 저장 눌러도 닫히지 않음
    clickTid('appbar_profile');
    await settle();
    const nickname2 = mustTid<HTMLInputElement>('nickname_input');
    expect(nickname2.value).toBe('가나다라마바사아자차');
    typeInto(nickname2, '가나다라마바사아자차카');
    expect(bodyText()).toContain('22 / 20 포인트');
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameErrLong);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.nicknameOk);
    clickTid('profile_save');
    await settle();
    expect(tid('profile_modal')).not.toBeNull(); // 저장 차단

    // 3) 최소 2포인트 경계: 'a'(1pt) → 너무 짧음
    typeInto(mustTid<HTMLInputElement>('nickname_input'), 'a');
    expect(bodyText()).toContain('1 / 20 포인트');
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameErrShort);

    // 4) 혼합 20pt (한글 5 + 영문/숫자 10) → 통과
    typeInto(mustTid<HTMLInputElement>('nickname_input'), '키위친구들ab12cd34ef');
    expect(bodyText()).toContain('20 / 20 포인트');
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameOk);

    // 5) 영문/숫자 20자 = 20pt → 통과·저장
    typeInto(mustTid<HTMLInputElement>('nickname_input'), 'abcdefghij0123456789');
    expect(bodyText()).toContain('20 / 20 포인트');
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameOk);
    clickTid('profile_save');
    await settle();
    await finishModalExit('profile_modal');
    expect(tid('profile_modal')).toBeNull();
    expect(bodyText()).toContain('abcdefghij0123456789');
  });
});

// ---------------------------------------------------------------------------
// 시나리오 4-2 — 방 제목: 기본 Ki-Meetup, ✏️ 버튼으로 바로 수정·저장
// ---------------------------------------------------------------------------

describe('DOM 통합 4-2 — 방 제목 편집', () => {
  it('✏️ 버튼을 누르면 제목 입력칸이 열리고 저장하면 메인 화면에 반영되며, 빈 제목은 저장되지 않는다', async () => {
    mount(freshState());
    await settle();

    expect(mustTid('room_title_text').textContent).toBe('Ki-Meetup');
    expect(mustTid('room_title_edit').textContent).toContain('✏️');

    // ✏️ → 입력칸이 열리고 현재 제목이 채워져 있다
    clickTid('room_title_edit');
    await settle();
    const input = mustTid<HTMLInputElement>('room_title_input');
    expect(input.value).toBe('Ki-Meetup');

    // 고쳐서 저장 → 화면에 반영되고 입력칸이 닫힌다
    typeInto(input, '주말 키위 합방');
    clickTid('room_title_save');
    await settle();
    expect(tid('room_title_input')).toBeNull();
    expect(mustTid('room_title_text').textContent).toBe('주말 키위 합방');
    expect(bodyText()).toContain('주말 키위 합방');

    // 공백만 입력하면 저장되지 않고 편집 상태가 유지된다
    clickTid('room_title_edit');
    await settle();
    expect(mustTid<HTMLInputElement>('room_title_input').value).toBe('주말 키위 합방');
    typeInto(mustTid<HTMLInputElement>('room_title_input'), '   ');
    clickTid('room_title_save');
    await settle();
    expect(tid('room_title_input')).not.toBeNull();

    // 취소하면 바꾸기 전 제목이 그대로 남는다
    clickTid('room_title_cancel');
    await settle();
    expect(tid('room_title_input')).toBeNull();
    expect(mustTid('room_title_text').textContent).toBe('주말 키위 합방');
  });
});

// ---------------------------------------------------------------------------
// 시나리오 5 — 4개 언어 i18n 즉시 전환 + 실시간 번역 토글
// ---------------------------------------------------------------------------

describe('DOM 통합 5 — 4개 언어 i18n 즉시 전환과 번역 토글', () => {
  it('설정에서 언어를 바꾸면 메인 UI·입력창 placeholder가 즉시 바뀌고, 번역 토글 ON이면 원문+번역을 함께 보여준다', async () => {
    mount(freshState(), 'ko');
    await settle();
    // 1번 홈 탭: 방 제목 · 타이머 · 배경 편집
    expect(bodyText()).toContain(DICTIONARIES.ko.roomTitle);
    // 2번 Meetup(채팅) 탭: 입력창 placeholder
    await openChatTab();
    expect(mustTid('composer_input').getAttribute('placeholder')).toBe(DICTIONARIES.ko.composerPlaceholder);

    clickTid('appbar_language');
    await settle();
    expect(tid('settings_modal')).not.toBeNull();

    for (const locale of ['ja', 'en', 'es', 'ko'] as const) {
      clickTid(`locale_${locale}`);
      await settle();
      const dict = DICTIONARIES[locale];
      expect(bodyText(), locale).toContain(dict.settingsTitle);
      expect(bodyText(), locale).toContain(dict.replyLengthLabel);
      expect(bodyText(), locale).toContain(dict.replyLengthConcise);
      expect(mustTid('composer_reply_toggle').textContent, locale).toContain(dict.replyLengthNormalShort);
      expect(bodyText(), locale).toContain(LOCALE_NAMES[locale]);
      expect(mustTid('composer_input').getAttribute('placeholder'), locale).toBe(dict.composerPlaceholder);
      // 1번 홈 탭 문구와 참여자 요약·기본 호스트 닉네임도 함께 즉시 바뀐다
      await openHomeTab();
      expect(bodyText(), locale).toContain(dict.roomTitle);
      expect(bodyText(), locale).toContain(dict.viewPlans);
      expect(bodyText(), locale).not.toContain(dict.timerLabel);
      expect(bodyText(), locale).toContain(dict.bgEdit);
      expect(mustTid('tab_home').textContent, locale).toBe(dict.tabHome);
      expect(mustTid('tab_chat').textContent, locale).toBe(dict.tabChat);
      expect(mustTid('participant_summary').textContent, locale).toBe(
        dict.participantSummary
          .replace('{human}', '2')
          .replace('{humanLimit}', '2')
          .replace('{n}', '2')
          .replace('{limit}', '2'),
      );
      const myCard = mustTid('participant_me_avatar').closest('button');
      expect(myCard?.getAttribute('aria-label'), locale).toBe(`${dict.roleHost} · ${dict.roleHost}`);
      await openChatTab();
    }

    // 설정 닫고 번역 토글 ON (기본 OFF) — 스위치는 1번 홈 탭에, 메시지는 2번 Meetup 탭에 있다
    clickTid('modal_close');
    await settle();
    await finishModalExit('settings_modal');
    expect(tid('settings_modal')).toBeNull();
    expect(bodyText()).toContain('Great! I brought a tiny headline generator idea');
    expect(bodyText()).not.toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');

    await openHomeTab();
    toggleSwitch('translate_switch_main');
    await settle();
    await openChatTab();
    expect(bodyText()).toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
    expect(bodyText()).toContain('저는 일본어 자기소개 카드를 제안해요');
    expect(bodyText()).toContain(DICTIONARIES.ko.translateBadge);

    // 다시 OFF
    await openHomeTab();
    toggleSwitch('translate_switch_main');
    await settle();
    await openChatTab();
    expect(bodyText()).not.toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
    expect(bodyText()).toContain('Great! I brought a tiny headline generator idea');
  });
});

describe('DOM 통합 5-1 — 기본 닉네임 언어 전환과 직접 수정 유지', () => {
  it('초대 참여자의 기본 닉네임은 언어 전환을 따라 Guest/参加者/Invitado로 바뀐다', async () => {
    const guestState = freshState();
    guestState.members = guestState.members.map((m) =>
      m.id === 'u_kiwi' ? { ...m, name: '참여자', isOwner: false } : m,
    );
    mount(guestState, 'ko');
    await settle();
    expect(mustTid('participant_me_avatar').closest('button')?.getAttribute('aria-label')).toBe(
      '참여자 · 참여자',
    );

    clickTid('appbar_language');
    await settle();
    for (const locale of ['en', 'ja', 'es', 'ko'] as const) {
      clickTid(`locale_${locale}`);
      await settle();
      const expected = DICTIONARIES[locale].roleGuest;
      expect(
        mustTid('participant_me_avatar').closest('button')?.getAttribute('aria-label'),
        locale,
      ).toBe(`${expected} · ${expected}`);
    }
  });

  it('직접 수정한 닉네임은 언어를 바꿔도 그대로 유지된다', async () => {
    mount(freshState(), 'ko');
    await settle();
    clickTid('appbar_profile');
    await settle();
    typeInto(mustTid<HTMLInputElement>('nickname_input'), '키위');
    clickTid('profile_save');
    await settle();
    await finishModalExit('profile_modal');

    clickTid('appbar_language');
    await settle();
    clickTid('locale_en');
    await settle();
    expect(mustTid('participant_me_avatar').closest('button')?.getAttribute('aria-label')).toBe(
      '키위 · Host',
    );
  });
});

// ---------------------------------------------------------------------------
// 시나리오 6 — 배경·폰트 5종 전환
// ---------------------------------------------------------------------------

describe('DOM 통합 6 — 배경 편집: 폰트 5종·지원 언어 경고·사진/기본 복원', () => {
  it('폰트 5종을 차례로 선택하면 메인 화면 폰트 표시가 바뀌고, 미지원 언어 경고와 배경 복원이 동작한다', async () => {
    mount(freshState(), 'ko');
    await settle();

    clickTid('open_background_edit');
    await settle();
    expect(tid('background_modal')).not.toBeNull();
    expect(bodyText()).toContain('SIL OFL 1.1');
    expect(bodyText()).toContain(DICTIONARIES.ko.previewLabel);
    // 밝기·오버레이 슬라이더는 배경 편집 화면에서 제거됨
    expect(tid('brightness_slider')).toBeNull();
    expect(tid('overlay_slider')).toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.brightness);
    expect(bodyText()).not.toContain(DICTIONARIES.ko.overlay);

    for (const font of FONT_OPTIONS) {
      expect(tid(`font_${font.id}`), font.id).not.toBeNull();
      clickTid(`font_${font.id}`);
      await settle();
      expect(bodyText(), font.label).toContain(`폰트: ${font.label}`);
    }
    expect(FONT_OPTIONS.map((f) => f.label)).toEqual([
      'Noto Sans KR',
      'Pretendard',
      'NanumSquareRound',
      'Jua',
      'Montserrat',
    ]);

    // 한국어 UI에서 Montserrat(한국어 미지원) 선택 시 대체 렌더 경고
    expect(bodyText()).toContain(
      DICTIONARIES.ko.fontMissingWarning.replace('{lang}', LOCALE_NAMES.ko),
    );
    // Noto Sans KR(모든 언어 지원)로 돌리면 경고 사라짐
    clickTid('font_noto');
    await settle();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.fontMissingWarning.replace('{lang}', '한국어'));

    // 사용자 사진 선택 → 내 사진 모드, 기본 배경 복원 → 기본 모드
    imagePickerMock.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file://photo.jpg' }] });
    clickTid('pick_photo');
    await settle();
    expect(imagePickerMock).toHaveBeenCalledTimes(1);
    expect(bodyText()).toContain('🖼 내 사진');
    expect(bodyText()).not.toContain('🎬 기본 배경');

    clickTid('restore_default_bg');
    await settle();
    expect(bodyText()).toContain('🎬 기본 배경');
    expect(bodyText()).toContain('기본 배경으로 복원');
    expect(bodyText()).not.toMatch(/🖼 내 사진(?! 선택)/);
  });

  it('일본어 UI에서 Jua(한국어 전용)를 고르면 일본어 미지원 경고가 뜬다', async () => {
    mount(freshState(), 'ja');
    await settle();
    clickTid('open_background_edit');
    await settle();
    clickTid('font_jua');
    await settle();
    expect(bodyText()).toContain(
      DICTIONARIES.ja.fontMissingWarning.replace('{lang}', LOCALE_NAMES.ja),
    );
    clickTid('font_noto');
    await settle();
    expect(bodyText()).not.toContain(DICTIONARIES.ja.fontMissingWarning.replace('{lang}', LOCALE_NAMES.ja));
  });
});

// ---------------------------------------------------------------------------
// 시나리오 6-b — 글씨 크기 4단계 (1단계 14px → 4단계 20px)
// ---------------------------------------------------------------------------

describe('DOM 통합 6-b — 글씨 크기 4단계: ⚙️ 설정·배경/폰트 모달 연동 · 말풍선/입력창/미리보기 즉시 반영 · localStorage 저장', () => {
  const FIRST_BODY = "다들 안녕! 오늘 합방 주제는 '주말에 바로 쓸 수 있는 미니 앱 만들기'야.";

  it('⚙️ 설정 상단의 1~4단계 칩으로 바꾸면 말풍선 본문·입력창·미리보기 px 가 즉시 바뀌고 두 모달이 같은 값을 공유한다', async () => {
    installMemoryLocalStorage();
    window.localStorage.clear();
    mount(freshState(), 'ko');
    await settle();

    // 홈에서 ⚙️ 설정 → 글씨 크기 섹션이 맨 위(데모 시나리오보다 위)
    clickTid('appbar_settings');
    await settle();
    expect(tid('settings_modal')).not.toBeNull();
    const sizeSection = mustTid('settings_font_size_section');
    const testIds = Array.from(mustTid('settings_modal').querySelectorAll('[data-testid]'));
    expect(testIds.indexOf(sizeSection)).toBeLessThan(testIds.indexOf(mustTid('demo_reset')));
    expect(bodyText()).toContain(DICTIONARIES.ko.fontSizeLabel);

    // 4개 칩 라벨: 1단계 · 2단계 · 3단계 · 4단계 — 버튼 글자 자체도 14 · 16 · 18 · 20px 로 커진다
    for (const [id, label, px] of [
      ['font_size_level1', '1단계', '14px'],
      ['font_size_level2', '2단계', '16px'],
      ['font_size_level3', '3단계', '18px'],
      ['font_size_level4', '4단계', '20px'],
    ] as const) {
      expect(mustTid(id).textContent, id).toContain(label);
      expect(window.getComputedStyle(mustTid(`${id}_label`)).fontSize, id).toBe(px);
    }
    // 기본 1단계: 미리보기 14px
    expect(mustTid('font_size_level1').getAttribute('aria-checked')).toBe('true');
    expect(window.getComputedStyle(mustTid('font_size_preview_text')).fontSize).toBe('14px');

    clickTid('font_size_level4');
    await settle();
    expect(mustTid('font_size_level4').getAttribute('aria-checked')).toBe('true');
    expect(window.getComputedStyle(mustTid('font_size_preview_text')).fontSize).toBe('20px');
    expect(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('level4');

    clickTid('modal_close');
    await settle();
    await finishModalExit('settings_modal');

    // 채팅 탭 — 말풍선 본문 20px · 입력창 23px (16 × 1.43)
    await openChatTab();
    expect(fontSizeOfLeafText(FIRST_BODY)).toBe('20px');
    expect(window.getComputedStyle(mustTid('composer_input')).fontSize).toBe('23px');

    // 채팅 탭에서도 ⚙️ 를 열어 바로 2단계로: 말풍선 16px · 입력창 18px
    clickTid('appbar_settings');
    await settle();
    expect(mustTid('font_size_level4').getAttribute('aria-checked')).toBe('true');
    clickTid('font_size_level2');
    await settle();
    expect(window.getComputedStyle(mustTid('font_size_preview_text')).fontSize).toBe('16px');
    expect(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('level2');
    clickTid('modal_close');
    await settle();
    await finishModalExit('settings_modal');
    expect(fontSizeOfLeafText(FIRST_BODY)).toBe('16px');
    expect(window.getComputedStyle(mustTid('composer_input')).fontSize).toBe('18px');

    // 홈의 폰트/배경 모달(폰트 선택)에서도 같은 2단계가 선택되어 있고, 3단계로 바꾸면 서로 연동된다
    await openHomeTab();
    clickTid('open_background_edit');
    await settle();
    expect(tid('background_modal')).not.toBeNull();
    expect(mustTid('font_picker_size_level2').getAttribute('aria-checked')).toBe('true');
    expect(window.getComputedStyle(mustTid('font_picker_size_preview_text')).fontSize).toBe('16px');
    // 폰트 모달의 단계 버튼 글자도 14 · 16 · 18 · 20px
    expect([
      'font_picker_size_level1_label',
      'font_picker_size_level2_label',
      'font_picker_size_level3_label',
      'font_picker_size_level4_label',
    ].map((id) => window.getComputedStyle(mustTid(id)).fontSize)).toEqual([
      '14px',
      '16px',
      '18px',
      '20px',
    ]);
    clickTid('font_picker_size_level3');
    await settle();
    expect(window.getComputedStyle(mustTid('font_picker_size_preview_text')).fontSize).toBe('18px');
    expect(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('level3');
    clickTid('modal_close');
    await settle();
    await finishModalExit('background_modal');

    // 채팅: 말풍선 18px · 입력창 21px, ⚙️ 설정에도 3단계가 선택되어 있다
    await openChatTab();
    expect(fontSizeOfLeafText(FIRST_BODY)).toBe('18px');
    expect(window.getComputedStyle(mustTid('composer_input')).fontSize).toBe('21px');
    clickTid('appbar_settings');
    await settle();
    expect(mustTid('font_size_level3').getAttribute('aria-checked')).toBe('true');
    expect(window.getComputedStyle(mustTid('font_size_preview_text')).fontSize).toBe('18px');

    // 1단계로 되돌리면 말풍선 14px(현재 기본) · 입력창 16px
    clickTid('font_size_level1');
    await settle();
    expect(window.getComputedStyle(mustTid('font_size_preview_text')).fontSize).toBe('14px');
    clickTid('modal_close');
    await settle();
    await finishModalExit('settings_modal');
    expect(fontSizeOfLeafText(FIRST_BODY)).toBe('14px');
    expect(window.getComputedStyle(mustTid('composer_input')).fontSize).toBe('16px');
    expect(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('level1');
    window.localStorage.clear();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 7 — @멘션 라우팅 + 샌드박스 실행/브릿지 보안
// ---------------------------------------------------------------------------

describe('DOM 통합 7 — @멘션 자동완성·라우팅과 샌드박스 바로 실행', () => {
  it('@ 자동완성으로 멘션을 넣고, 지목 대상·도구 AI 실행 안내가 미리보기와 메시지에 반영된다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const input = mustTid<HTMLTextAreaElement>('composer_input');

    // '@' 입력 → 참여자 후보 패널 (@전체 먼저)
    typeInto(input, '@');
    expect(tid('mention_panel')).not.toBeNull();
    expect(tid('mention_panel')!.textContent).toContain('@전체');

    // '@호' → 기본 닉네임 '호스트'만 후보
    typeInto(input, '@호');
    const hostPanel = mustTid('mention_panel');
    expect(hostPanel.textContent).toContain('@호스트');
    expect(hostPanel.textContent).not.toContain('@피클');
    expect(hostPanel.textContent).not.toContain('@키래');

    // '@' 전체 후보에서 키래 클릭 → '@키래 ' 치환
    typeInto(input, '@');
    const panel = mustTid('mention_panel');
    expect(panel.textContent).toContain('@호스트');
    expect(panel.textContent).toContain('@키래');
    const kiraeChip = Array.from(panel.querySelectorAll('[role="button"]')).find((el) =>
      (el.textContent ?? '').includes('@키래'),
    );
    click(kiraeChip);
    await settle();
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('@키래 ');
    expect(tid('mention_panel')).toBeNull();

    // 지목 미리보기 + 전송 → 메시지에 응답 대상 기록
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), '@키래 버튼 색 바꿔줘');
    expect(bodyText()).toContain('응답: 키래 (지목됨)');
    clickTid('composer_send');
    await settle();
    expect(bodyText()).toContain('@키래 버튼 색 바꿔줘');
    expect(bodyText()).toContain('응답 대상: 키래');
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('');

    // 도구 AI 지목 → 크레딧 미리보기 + 전송 시 AI 응답 없음
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), '@클링 영상 만들어줘');
    expect(bodyText()).toContain('도구 AI 실행: 클링 (5크레딧)');
    clickTid('composer_send');
    await settle();
    expect(bodyText()).toContain('응답 대상 없음');

    // @전체 → AI 게스트 전원
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), '@전체 모여라');
    expect(bodyText()).toContain('응답: AI 게스트 전원 · 자동 턴 최대 3턴');
    clickTid('composer_send');
    await settle();
    expect(bodyText()).toContain('응답 대상: 피클, 키래');
  });

  it('바로 실행: 격리 iframe(sandbox=allow-scripts)에서 열리고, 허용된 브릿지 메시지만 반영되며 재실행 횟수·저장 로그가 유지된다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    clickTid('run_art_wash_timer');
    await settle();
    expect(tid('sandbox_modal')).not.toBeNull();
    expect(bodyText()).toContain('1 runs');
    expect(bodyText()).toContain(DICTIONARIES.ko.sandboxNote);
    expect(bodyText()).toContain(DICTIONARIES.ko.sandboxBridgeNote);

    const iframe = document.querySelector('iframe') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe!.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe!.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe!.getAttribute('referrerpolicy')).toBe('no-referrer');
    const srcdoc = iframe!.getAttribute('srcdoc') ?? '';
    expect(srcdoc).toContain("default-src 'none'");
    expect(srcdoc).toContain('ki-meetup-sandbox');
    expect(srcdoc).toContain('20초 손세정 타이머');

    const frameWindow = iframe!.contentWindow;
    expect(frameWindow).not.toBeNull();

    const post = (data: Record<string, unknown>, source: Window | null) => {
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data, source: source as Window }),
        );
      });
    };

    // 1) 다른 출처(우리 앱 창)에서 온 메시지 → 무시
    post({ source: 'ki-meetup-sandbox', type: 'saveResult', payload: { hacked: true } }, window);
    await settle();
    expect(bodyText()).not.toContain('hacked');

    // 2) iframe에서 왔지만 source 표식이 다르면 → 무시
    post({ source: 'evil', type: 'saveResult', payload: { nope: 1 } }, frameWindow);
    await settle();
    expect(bodyText()).not.toContain('nope');

    // 3) 허용되지 않은 브릿지 타입 → 무시
    post({ source: 'ki-meetup-sandbox', type: 'evilType', payload: { boom: 1 } }, frameWindow);
    await settle();
    expect(bodyText()).not.toContain('evilType');
    expect(bodyText()).not.toContain('boom');

    // 4) resize: 높이를 220~560px 범위로 보정
    post({ source: 'ki-meetup-sandbox', type: 'resize', payload: { height: 50 } }, frameWindow);
    await settle();
    expect(iframe!.style.height).toBe('220px');
    post({ source: 'ki-meetup-sandbox', type: 'resize', payload: { height: 9999 } }, frameWindow);
    await settle();
    expect(iframe!.style.height).toBe('560px');

    // 5) saveResult: 로그에 남고 결과물이 저장 상태로 바뀐다
    const payload = { timer: 20, finishedAt: '2026-12-20T05:20:00.000Z' };
    post({ source: 'ki-meetup-sandbox', type: 'saveResult', payload }, frameWindow);
    await settle();
    expect(bodyText()).toContain('saveResult');
    expect(bodyText()).toContain('"timer":20');
    expect(bodyText()).toContain(DICTIONARIES.ko.sandboxSaved);

    // 6) 닫았다가 다시 실행하면 실행 횟수가 2로 증가하고, 저장 버튼의 로그도 사라지지 않는다
    clickTid('modal_close');
    await settle();
    await finishModalExit('sandbox_modal');
    expect(tid('sandbox_modal')).toBeNull();

    clickTid('run_art_wash_timer');
    await settle();
    expect(tid('sandbox_modal')).not.toBeNull();
    // 결과물 카드(뒤쪽 메시지)의 실행 횟수가 2로 증가 (모달 배지는 저장됨으로 바뀐 상태)
    expect(bodyText()).toMatch(/▶\s*2/);
    clickTid('sandbox_save');
    await settle();
    expect(bodyText()).toContain('"savedBy":"user"');
    expect(bodyText()).toContain(`💾 ${DICTIONARIES.ko.sandboxSaved}`);
  });
});

// ---------------------------------------------------------------------------
// 시나리오 8 — 답변 길이 선택 (절약형 / 일반형) UI와 로컬 데모 응답 생성
// ---------------------------------------------------------------------------

describe('DOM 통합 8 — 답변 길이 선택 (절약형 / 일반형)', () => {
  it('글쓰기 박스 툴바 토글과 설정에서 길이를 고르면 로컬 데모 응답이 그 길이로 생성된다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    // 기본은 일반형 — 답변 길이는 글쓰기 박스 내부 하단 툴바의 토글 버튼 1개다
    expect(tid('composer_reply_toggle')).not.toBeNull();
    expect(tid('composer_reply_concise')).toBeNull();
    expect(tid('composer_reply_normal')).toBeNull();
    expect(mustTid('composer').contains(mustTid('composer_reply_toggle'))).toBe(true);
    expect(mustTid('composer').contains(mustTid('composer_toolbar'))).toBe(true);
    expect(mustTid('composer_reply_toggle').textContent).toContain('💬');
    expect(mustTid('composer_reply_toggle').textContent).toContain(DICTIONARIES.ko.replyLengthNormalShort);

    // 글쓰기 박스 하단 툴바 토글을 누르면 절약형으로 즉시 전환
    clickTid('composer_reply_toggle');
    await settle();
    expect(mustTid('composer_reply_toggle').textContent).toContain('⚡');
    expect(mustTid('composer_reply_toggle').textContent).toContain(DICTIONARIES.ko.replyLengthConciseShort);

    const concisePrompt = '@키래 한 줄로 알려줘';
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), concisePrompt);
    clickTid('composer_send');
    await settle();
    const conciseReply = generateDemoReply({ prompt: concisePrompt, locale: 'ko', length: 'concise', turn: 0 });
    expect(bodyText()).toContain(conciseReply);
    expect(conciseReply.includes('\n')).toBe(false);
    expect(bodyText()).toContain('응답 대상: 키래');

    // 설정 모달에서 일반형으로 전환
    clickTid('appbar_settings');
    await settle();
    expect(tid('settings_reply_concise')).not.toBeNull();
    expect(tid('settings_reply_normal')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.replyLengthNote);
    clickTid('settings_reply_normal');
    await settle();
    clickTid('modal_close');
    await settle();
    await finishModalExit('settings_modal');
    expect(tid('settings_modal')).toBeNull();
    expect(mustTid('composer_reply_toggle').textContent).toContain('💬');
    expect(mustTid('composer_reply_toggle').textContent).toContain(DICTIONARIES.ko.replyLengthNormalShort);

    // 일반형 응답은 같은 발화에서 절약형보다 긴 보통 길이로 생성된다
    const normalPrompt = '@피클 자세히 알려줘';
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), normalPrompt);
    clickTid('composer_send');
    await settle();
    const normalReply = generateDemoReply({ prompt: normalPrompt, locale: 'ko', length: 'normal', turn: 0 });
    expect(bodyText()).toContain(normalReply);
    expect(normalReply.length).toBeGreaterThan(conciseReply.length);
  });
});

// ---------------------------------------------------------------------------
// 시나리오 9 — 컴팩트 글쓰기 박스: 네모 툴바(감정 팝오버·멘션·사진·파일 첨부)
// ---------------------------------------------------------------------------

describe('DOM 통합 9 — 컴팩트 글쓰기 박스: 감정 팝오버·멘션 버튼·사진/파일 첨부', () => {
  it('툴바 버튼이 글쓰기 박스 안에 있고, 감정 팝오버·@멘션 버튼·사진/파일 첨부 칩이 동작한다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    // 1) 하나의 둥근 글쓰기 박스 안에 입력칸·전송·하단 툴바(답변 길이·감정·멘션·사진·파일)가 모두 들어 있다
    const composer = mustTid('composer');
    for (const id of [
      'composer_input',
      'composer_send',
      'composer_toolbar',
      'composer_reply_toggle',
      'composer_emotion_button',
      'composer_mention_button',
      'composer_photo_button',
      'composer_file_button',
    ]) {
      expect(composer.contains(mustTid(id)), id).toBe(true);
    }
    // 감정 팝오버는 닫힌 상태
    expect(tid('composer_emotion_popover')).toBeNull();
    expect(mustTid('composer_emotion_button').textContent).toContain('😄');
    expect(mustTid('composer_emotion_button').textContent).toContain(DICTIONARIES.ko.composerEmotionButton);
    expect(mustTid('composer_mention_button').textContent).toContain('@');
    expect(mustTid('composer_photo_button').textContent).toContain('📷');
    expect(mustTid('composer_file_button').textContent).toContain('📎');

    // 2) 감정 버튼 → 바로 위에 6종 감정 팝오버가 열리고, 고르면 버튼에 반영 + 팝오버 닫힘
    clickTid('composer_emotion_button');
    await settle();
    const popover = mustTid('composer_emotion_popover');
    for (const em of ['happy', 'thinking', 'fire', 'laugh', 'touched', 'sleepy'] as const) {
      expect(tid(`composer_emotion_${em}`), em).not.toBeNull();
      expect(popover.textContent).toContain(DICTIONARIES.ko[`emotion_${em}`]);
    }
    clickTid('composer_emotion_fire');
    await settle();
    expect(tid('composer_emotion_popover')).toBeNull();
    expect(mustTid('composer_emotion_button').textContent).toContain('🔥');
    expect(mustTid('composer_emotion_button').textContent).toContain(DICTIONARIES.ko.emotion_fire);

    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), '오늘도 화이팅');
    clickTid('composer_send');
    await settle();
    expect(bodyText()).toContain('오늘도 화이팅');
    // 말풍선에 선택한 감정 배지가 붙는다 (aria-label = 감정 이름)
    expect(document.querySelector('[aria-label="열일"]')).not.toBeNull();

    // 3) @ 멘션 버튼 → 입력 끝에 '@'가 들어가고 참여자 목록이 열린다
    clickTid('composer_mention_button');
    await settle();
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('@');
    expect(tid('mention_panel')).not.toBeNull();
    expect(tid('mention_panel')!.textContent).toContain('@전체');

    // 후보를 고르면 기존 자동완성처럼 치환된다
    const kiraeChip = Array.from(mustTid('mention_panel').querySelectorAll('[role="button"]')).find((el) =>
      (el.textContent ?? '').includes('@키래'),
    );
    click(kiraeChip);
    await settle();
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('@키래 ');
    expect(tid('mention_panel')).toBeNull();

    // 4) 📷 사진 첨부 — 고르면 입력창 안에 썸네일 칩, 전송하면 말풍선에 이미지 첨부 표시
    imagePickerMock.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'data:image/png;base64,AAAA', fileName: 'cat.png', fileSize: 2048, mimeType: 'image/png' }],
    });
    clickTid('composer_photo_button');
    await settle();
    expect(imagePickerMock).toHaveBeenCalledTimes(1);
    const chips = mustTid('composer_attachment_chips');
    expect(chips.textContent).toContain('cat.png');
    expect(chips.textContent).toContain(DICTIONARIES.ko.attachmentPhotoLabel);
    expect(chips.querySelector('[data-testid^="composer_attachment_thumb_"]')).not.toBeNull();
    expect(mustTid('composer').contains(chips)).toBe(true);
    // 사진만 붙여도 전송할 수 있다 (본문은 '@키래' 그대로)
    typeInto(mustTid<HTMLTextAreaElement>('composer_input'), '@키래 사진 확인해줘');
    clickTid('composer_send');
    await settle();
    expect(tid('composer_attachment_chips')).toBeNull();
    expect(document.querySelector('[data-testid^="message_attachment_image_"]')).not.toBeNull();
    expect(bodyText()).toContain('📷 cat.png');
    expect(bodyText()).toContain('사진 확인해줘');
    expect(bodyText()).toContain('응답 대상: 키래');

    // 5) 📎 파일 첨부 — 파일명·크기 칩, ✕로 지우기, 전송하면 말풍선에 파일 첨부 카드
    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: { name: '기획서.pdf', mimeType: 'application/pdf', sizeBytes: 15360 },
    });
    clickTid('composer_file_button');
    await settle();
    expect(pickFileMock).toHaveBeenCalledTimes(1);
    expect(mustTid('composer_attachment_chips').textContent).toContain('기획서.pdf');
    expect(mustTid('composer_attachment_chips').textContent).toContain('15 KB');
    const removeBtn = document.querySelector('[data-testid^="composer_attachment_remove_"]') as HTMLElement | null;
    expect(removeBtn).not.toBeNull();
    click(removeBtn);
    await settle();
    expect(tid('composer_attachment_chips')).toBeNull();

    // 다시 고르고 첨부만으로 전송 (본문 비어 있어도 전송 가능)
    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: { name: '기획서.pdf', mimeType: 'application/pdf', sizeBytes: 15360 },
    });
    clickTid('composer_file_button');
    await settle();
    expect(mustTid<HTMLTextAreaElement>('composer_input').value).toBe('');
    clickTid('composer_send');
    await settle();
    expect(tid('composer_attachment_chips')).toBeNull();
    const fileCard = document.querySelector('[data-testid^="message_attachment_file_"]') as HTMLElement | null;
    expect(fileCard).not.toBeNull();
    expect(fileCard!.textContent).toContain('📎');
    expect(fileCard!.textContent).toContain('기획서.pdf');
    expect(fileCard!.textContent).toContain('15 KB');

    // 6) 파일 선택이 지원되지 않는 기기(네이티브 기본 구현)에서는 안내 문구가 뜬다
    pickFileMock.mockResolvedValueOnce({ status: 'unsupported' });
    clickTid('composer_file_button');
    await settle();
    expect(mustTid('composer_attach_error').textContent).toContain(DICTIONARIES.ko.composerFileUnsupported);
    expect(tid('composer_attachment_chips')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 9-b — 동영상 첨부 인라인 <video> 재생·일반 파일 다운로드 링크
// ---------------------------------------------------------------------------

describe('DOM 통합 9-b — 동영상 첨부 인라인 <video> 재생과 파일 다운로드 링크', () => {
  it('파일 첨부로 동영상을 고르면 🎬 칩이 뜨고, 전송하면 말풍선에 인라인 <video controls playsInline preload="metadata"> 플레이어·파일명·다운로드 버튼이 표시된다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: {
        name: 'clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 2048,
        uri: 'blob:http://localhost/clip.mp4',
        localFile: new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' }),
      },
    });
    clickTid('composer_file_button');
    await settle();
    const chips = mustTid('composer_attachment_chips');
    expect(chips.textContent).toContain('🎬');
    expect(chips.textContent).toContain('clip.mp4');
    expect(chips.textContent).toContain(DICTIONARIES.ko.attachmentVideoLabel);
    expect(chips.textContent).toContain('2.0 KB');
    expect(chips.querySelector('[aria-label="동영상 첨부"]')).not.toBeNull();

    clickTid('composer_send');
    await settle();
    expect(tid('composer_attachment_chips')).toBeNull();

    const videoCard = document.querySelector('[data-testid^="message_attachment_video_"]') as HTMLElement | null;
    expect(videoCard).not.toBeNull();
    const player = videoCard!.querySelector('video') as HTMLVideoElement | null;
    expect(player).not.toBeNull();
    expect(player!.hasAttribute('controls')).toBe(true);
    expect(player!.hasAttribute('playsinline')).toBe(true);
    expect(player!.getAttribute('preload')).toBe('metadata');
    expect(player!.getAttribute('src')).toBe('blob:http://localhost/clip.mp4');
    // 반응형 박스(16:9 기본 280×158)
    expect(player!.style.width).toBe('100%');
    expect(videoCard!.textContent).toContain('clip.mp4');

    // 파일명 옆 다운로드 버튼 (blob: URI + download 속성)
    const download = videoCard!.querySelector('a[download]') as HTMLAnchorElement | null;
    expect(download).not.toBeNull();
    expect(download!.getAttribute('href')).toBe('blob:http://localhost/clip.mp4');
    expect(download!.getAttribute('download')).toBe('clip.mp4');
    expect(download!.textContent).toContain(DICTIONARIES.ko.attachmentDownload);
  });

  it('📷 사진 버튼(images + videos)에서도 동영상을 고를 수 있고, 50MB를 넘는 동영상·파일은 첨부되지 않고 안내를 띄운다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    imagePickerMock.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'blob:http://localhost/cam.mov',
          fileName: 'cam.mov',
          fileSize: 1024,
          mimeType: 'video/quicktime',
          type: 'video',
        },
      ],
    });
    clickTid('composer_photo_button');
    await settle();
    expect(imagePickerMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ mediaTypes: ['images', 'videos'] }),
    );
    expect(mustTid('composer_attachment_chips').textContent).toContain('🎬');
    expect(mustTid('composer_attachment_chips').textContent).toContain('cam.mov');
    const removeBtn = document.querySelector('[data-testid^="composer_attachment_remove_"]') as HTMLElement | null;
    click(removeBtn);
    await settle();
    expect(tid('composer_attachment_chips')).toBeNull();

    // 50MB 초과 동영상 파일 → 첨부되지 않고 안내
    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: {
        name: 'huge.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 50 * 1024 * 1024 + 1,
        uri: 'blob:http://localhost/huge.mp4',
      },
    });
    clickTid('composer_file_button');
    await settle();
    expect(mustTid('composer_attach_error').textContent).toContain(DICTIONARIES.ko.attachmentTooLarge);
    expect(tid('composer_attachment_chips')).toBeNull();
  });

  it('일반 파일 첨부도 uri가 있으면 카드 전체가 다운로드 링크가 되어 탭해 다운로드/열기할 수 있다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();
    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: {
        name: '기획서.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 15360,
        uri: 'blob:http://localhost/plan.pdf',
      },
    });
    clickTid('composer_file_button');
    await settle();
    clickTid('composer_send');
    await settle();
    const fileCard = document.querySelector('[data-testid^="message_attachment_file_"]') as HTMLElement | null;
    expect(fileCard).not.toBeNull();
    const link = fileCard!.querySelector('a[data-testid^="message_attachment_file_link_"]') as HTMLAnchorElement | null;
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe('blob:http://localhost/plan.pdf');
    expect(link!.getAttribute('download')).toBe('기획서.pdf');
    expect(link!.textContent).toContain('📎');
    expect(link!.textContent).toContain('기획서.pdf');
    expect(link!.textContent).toContain('15 KB');
    expect(link!.textContent).toContain(DICTIONARIES.ko.attachmentDownload);
  });
});

// ---------------------------------------------------------------------------
// 시나리오 10 — 전송 후 입력창 포커스 유지(자판 유지) · 채팅 말풍선 영역 터치로 자판 내림
// ---------------------------------------------------------------------------

describe('DOM 통합 10 — 전송 뒤에도 입력창 포커스가 유지되고, 채팅 말풍선 영역을 터치하면 자판이 내려간다', () => {
  it('전송 버튼을 눌러도 입력창이 blur되지 않고 포커스가 유지되어 다음 메시지를 바로 이어서 보낼 수 있다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    // @멘션 버튼은 입력창에 포커스를 준다 → 자판이 올라와 있는 상태
    clickTid('composer_mention_button');
    await settle();
    expect(document.activeElement).toBe(input);
    const blurSpy = vi.spyOn(input, 'blur');
    const dismissSpy = vi.spyOn(Keyboard, 'dismiss');

    typeInto(input, '@키래 자판 유지 확인');
    clickTid('composer_send');
    await settle();

    // 전송 직후: 텍스트만 비워지고 입력창 포커스 유지 (blur / Keyboard.dismiss 호출 없음)
    expect(blurSpy).not.toHaveBeenCalled();
    expect(dismissSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');

    // 새 말풍선이 추가되고 메시지 목록의 마지막 말풍선으로 붙는다
    const list = mustTid('chat_message_list');
    expect(list.textContent).toContain('@키래 자판 유지 확인');
    const bubbles = list.querySelectorAll('[data-testid="message_avatar"]');
    const lastRow = bubbles[bubbles.length - 1]?.parentElement?.parentElement as HTMLElement | null;
    expect(lastRow?.textContent).toContain(DICTIONARIES.ko.sentResponders.replace('{names}', '키래'));

    // 포커스가 살아 있으니 바로 다음 메시지를 이어서 입력·전송할 수 있다 (카톡식 연속 전송)
    typeInto(input, '두 번째 메시지');
    clickTid('composer_send');
    await settle();
    expect(list.textContent).toContain('두 번째 메시지');
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');

    // 첨부만 보낸 경우에도 포커스가 유지된다
    blurSpy.mockClear();
    dismissSpy.mockClear();
    pickFileMock.mockResolvedValueOnce({
      status: 'picked',
      file: { name: '메모.txt', mimeType: 'text/plain', sizeBytes: 12 },
    });
    clickTid('composer_file_button');
    await settle();
    clickTid('composer_send');
    await settle();
    expect(blurSpy).not.toHaveBeenCalled();
    expect(dismissSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    expect(list.textContent).toContain('메모.txt');

    blurSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  it('전송 버튼은 mousedown 기본 동작을 막아 웹·iOS Safari에서 입력창 포커스가 빠지지 않게 한다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    typeInto(input, '포커스 확인');
    await settle();
    const sendBtn = mustTid('composer_send');
    const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      sendBtn.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
  });

  it('채팅 말풍선 영역을 터치(클릭)하면 입력창이 blur되고 자판이 내려가며, 말풍선 안 결과물 버튼 클릭은 방해하지 않는다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    clickTid('composer_mention_button');
    await settle();
    expect(document.activeElement).toBe(input);

    const blurSpy = vi.spyOn(input, 'blur');
    const dismissSpy = vi.spyOn(Keyboard, 'dismiss');

    // 1) 말풍선 본문 글(인터랙티브 요소 아님)을 클릭 → blur + Keyboard.dismiss 로 자판이 내려간다
    const list = mustTid('chat_message_list');
    const bubbleText = Array.from(list.querySelectorAll('div')).find(
      (el) => el.textContent === "다들 안녕! 오늘 합방 주제는 '주말에 바로 쓸 수 있는 미니 앱 만들기'야.",
    );
    expect(bubbleText).toBeTruthy();
    click(bubbleText);
    await settle();
    expect(blurSpy).toHaveBeenCalledTimes(1);
    expect(dismissSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(input);

    // 2) 다시 포커스한 뒤 말풍선 안 결과물 실행 버튼을 클릭 → 자판 내림 처리 없이 버튼 동작(샌드박스 모달 열림)
    clickTid('composer_mention_button');
    await settle();
    expect(document.activeElement).toBe(input);
    blurSpy.mockClear();
    dismissSpy.mockClear();
    const runBtn = mustTid('run_art_wash_timer');
    expect(list.contains(runBtn)).toBe(true);
    click(runBtn);
    await settle();
    expect(blurSpy).not.toHaveBeenCalled();
    expect(dismissSpy).not.toHaveBeenCalled();
    expect(tid('sandbox_modal')).not.toBeNull();

    blurSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  it('새 메시지 자동 스크롤(scroll)로는 자판이 내려가지 않고, 채팅 목록을 세로로 드래그하면 자판이 내려간다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    const list = mustTid('chat_message_list');
    const blurSpy = vi.spyOn(input, 'blur');
    const dismissSpy = vi.spyOn(Keyboard, 'dismiss');

    clickTid('composer_mention_button');
    await settle();
    typeInto(input, '스크롤 확인');
    clickTid('composer_send');
    await settle();
    expect(document.activeElement).toBe(input);

    // 새 메시지 추가 뒤 자동 스크롤(scrollToEnd)로 scroll 이벤트가 나도 자판이 내려가지 않는다
    // (웹에서는 react-native-web의 keyboardDismissMode="on-drag"가 프로그램 스크롤에도 반응해 blur시키므로 쓰지 않는다)
    act(() => {
      list.dispatchEvent(new Event('scroll'));
    });
    await settle();
    expect(blurSpy).not.toHaveBeenCalled();
    expect(dismissSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);

    // 채팅 목록을 세로로 끌어내리는 터치 드래그(touchmove > 10px) → 자판 내림
    const makeTouch = (type: string, clientY: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      const points = type === 'touchend' ? [] : [{ identifier: 1, clientX: 120, clientY }];
      Object.defineProperty(ev, 'touches', { value: points });
      Object.defineProperty(ev, 'changedTouches', { value: [{ identifier: 1, clientX: 120, clientY }] });
      return ev;
    };
    act(() => {
      list.dispatchEvent(makeTouch('touchstart', 300));
      list.dispatchEvent(makeTouch('touchmove', 285));
      list.dispatchEvent(makeTouch('touchend', 285));
    });
    await settle();
    expect(blurSpy).toHaveBeenCalledTimes(1);
    expect(dismissSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(input);

    blurSpy.mockRestore();
    dismissSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 시나리오 10-b — 말풍선 시각은 상대 시간 대신 실제 시계 시각(로케일별) · 타이머 없음
// ---------------------------------------------------------------------------

describe('DOM 통합 10-b — 말풍선 시각이 실제 시계 시각으로 표시된다', () => {
  it('오늘 메시지는 시계 시각만, 어제 이전 메시지는 날짜+시각을 보여 주고 30초 타이머를 쓰지 않는다', async () => {
    // 로컬 시간대 기준 2026-12-20 19:14 로 시각 고정 (Date만 가짜로, 타이머는 실제 유지)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 20, 19, 14, 0, 0));
    try {
      const intervalSpy = vi.spyOn(globalThis, 'setInterval');
      const base = freshState();
      const state: RoomState = {
        ...base,
        messages: base.messages.map((m, idx) => {
          if (idx === 0) return { ...m, createdAt: new Date(2026, 11, 20, 9, 5, 0, 0).toISOString() };
          if (idx === 1) return { ...m, createdAt: new Date(2026, 11, 19, 19, 14, 0, 0).toISOString() };
          return m;
        }),
      };
      mount(state, 'ko');
      await settle();
      await openChatTab();

      const list = mustTid('chat_message_list');
      // ko: 오늘은 `오전 09:05`, 어제는 `12/19 오후 07:14` (시 두 자리 0패딩)
      expect(list.textContent).toContain('오전 09:05');
      expect(list.textContent).toContain('12/19 오후 07:14');
      // 상대 시간 표기는 더 이상 나오지 않는다
      expect(list.textContent).not.toContain('방금 전');
      expect(list.textContent).not.toMatch(/\d+분 전/);
      expect(list.textContent).not.toMatch(/\d+시간 전/);
      // 말풍선 시각을 위한 30초(30000ms) 인터벌 타이머가 없다
      const delays = intervalSpy.mock.calls.map((call) => call[1]);
      expect(delays).not.toContain(30000);
      intervalSpy.mockRestore();

      // 영어 로케일: `9:05 AM` · `12/19 7:14 PM`
      act(() => root!.unmount());
      root = null;
      container?.remove();
      container = null;
      document.body.innerHTML = '';
      mount(state, 'en');
      await settle();
      await openChatTab();
      const enList = mustTid('chat_message_list');
      expect(enList.textContent).toContain('9:05 AM');
      expect(enList.textContent).toContain('12/19 7:14 PM');
    } finally {
      vi.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------------------
// 시나리오 11 — 입력창 포커스 시 IT 결과물 창 자동 접기 · 자연 대화 안내 줄 제거 · 답변 길이 토글 1개
// ---------------------------------------------------------------------------

describe('DOM 통합 11 — 입력창 포커스 시 자동 접기와 슬림 입력창', () => {
  it('입력창에 포커스하면 위쪽 artifact_window가 자동으로 접히고, 멘션 없는 입력에는 안내 줄이 뜨지 않는다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    // 처음에는 결과물 창이 펼쳐져 있다 (파일 열기 버튼 보임)
    expect(tid('artifact_window_open_file')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactWindowCollapse);

    const input = mustTid<HTMLTextAreaElement>('composer_input');
    act(() => {
      input.focus();
    });
    await settle();

    // 자판이 열리는 포커스 순간 결과물 창이 자동으로 접힌다 → 채팅 말풍선 영역 확보
    expect(document.activeElement).toBe(input);
    expect(tid('artifact_window_open_file')).toBeNull();
    expect(mustTid('artifact_window')).not.toBeNull();
    expect(mustTid('artifact_window_title').textContent).toBe('20초 손세정 타이머');
    expect(tid('artifact_window_run')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.artifactWindowExpand);

    // 멘션 없는 입력: '응답: 자연 대화 …' 안내 줄이 뜨지 않는다
    typeInto(input, '그냥 메시지');
    expect(tid('composer_responder_preview')).toBeNull();
    expect(bodyText()).not.toContain(DICTIONARIES.ko.responderPreviewNatural);

    // @전체처럼 지목이 있을 때만 미리보기 줄이 뜬다
    typeInto(input, '@전체 모여라');
    expect(tid('composer_responder_preview')).not.toBeNull();
    expect(mustTid('composer_responder_preview').textContent).toContain(DICTIONARIES.ko.responderPreviewAll);

    // 결과물 창을 다시 펼쳐도 입력창 포커스와 무관하게 유지되고, 다시 포커스하면 또 접힌다
    clickTid('artifact_window_toggle');
    await settle();
    expect(tid('artifact_window_open_file')).not.toBeNull();
    act(() => {
      input.blur();
      input.focus();
    });
    await settle();
    expect(tid('artifact_window_open_file')).toBeNull();
  });

  it('답변 길이 토글 버튼 1개가 절약형 ↔ 일반형으로 즉시 전환되고 툴바는 5개 버튼뿐이다', async () => {
    mount(freshState(), 'ko');
    await settle();
    await openChatTab();

    const toolbar = mustTid('composer_toolbar');
    // 하단 툴바 버튼은 정확히 5개: 답변 길이 토글 · 감정 · 멘션 · 사진 · 파일 (🎤 마이크 버튼 없음)
    for (const id of [
      'composer_reply_toggle',
      'composer_emotion_button',
      'composer_mention_button',
      'composer_photo_button',
      'composer_file_button',
    ]) {
      expect(toolbar.contains(mustTid(id)), id).toBe(true);
    }
    const buttons = Array.from(toolbar.querySelectorAll('button, [role="button"]'));
    expect(buttons).toHaveLength(5);
    // 제거한 🎤 마이크 버튼·녹음 안내는 렌더되지 않는다
    expect(tid('composer_mic_button')).toBeNull();
    expect(tid('composer_mic_status')).toBeNull();
    expect(toolbar.textContent ?? '').not.toContain('🎤');

    const toggle = mustTid('composer_reply_toggle');
    expect(toggle.textContent).toBe(`💬 ${DICTIONARIES.ko.replyLengthNormalShort}`);
    clickTid('composer_reply_toggle');
    await settle();
    expect(toggle.textContent).toBe(`⚡ ${DICTIONARIES.ko.replyLengthConciseShort}`);
    clickTid('composer_reply_toggle');
    await settle();
    expect(toggle.textContent).toBe(`💬 ${DICTIONARIES.ko.replyLengthNormalShort}`);
  });

  it('라이브 전송 실패(lastSendError)가 기록되면 입력창 위에 전송 실패 안내가 뜬다', async () => {
    const state: RoomState = {
      ...freshState(),
      lastSendError: { clientId: 'client_fail_1', at: Date.now() },
    };
    mount(state, 'ko');
    await settle();
    await openChatTab();
    expect(mustTid('composer_send_error').textContent).toBe(DICTIONARIES.ko.sendFailed);
  });
});
