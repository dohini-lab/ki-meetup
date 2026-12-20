// @vitest-environment happy-dom
/**
 * 라이브 방 새로고침 깜빡임 제거 검증
 *  - 실제 Supabase 라이브 모드에서는 초기 상태가 빈 멤버/메시지 + isLoadingLive=true로 시작한다.
 *  - HYDRATE_LIVE 전에는 데모 멤버(민지·피클·키래)가 화면·상태 어디에도 나타나지 않는다.
 *  - ?demo=1 · 테스트 런타임 · initialState 주입 · Supabase 미설정은 기존 로컬 데모로 시작한다.
 *  - 오프라인 등 연결 실패 시 FALLBACK_DEMO로 기존 데모 기능이 정상 동작한다.
 */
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

import { DICTIONARIES } from '../../i18n/locales';
import { I18nProvider } from '../../i18n';
import {
  initLiveLoadingState,
  initRoomState,
  isLiveBootRequested,
  roomReducer,
  RoomProvider,
  useRoom,
  type RoomAction,
} from '../../state/RoomContext';
import { MainScreen } from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2026-12-20T08:00:00.000Z');
const DEMO_NAMES = ['민지', '피클', '키래'];
const DEMO_MESSAGE = 'Great! I brought a tiny headline generator idea';

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
});

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function bodyText(): string {
  return document.body.textContent ?? '';
}

function tid<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.querySelector(`[data-testid="${id}"]`) as T | null;
}

describe('라이브 모드 부팅 판정', () => {
  const live = { hasInitialState: false, isTestRuntime: false, hasWindow: true, search: '?room=kiwi-live', configured: true };

  it('실제 Supabase 라이브 모드에서만 라이브 부팅(빈 연결 중 상태)을 쓴다', () => {
    expect(isLiveBootRequested(live)).toBe(true);
    expect(isLiveBootRequested({ ...live, search: '' })).toBe(true);
  });

  it('initialState 주입 · 테스트 런타임 · SSR · Supabase 미설정 · ?demo=1 은 기존 로컬 데모로 시작한다', () => {
    expect(isLiveBootRequested({ ...live, hasInitialState: true })).toBe(false);
    expect(isLiveBootRequested({ ...live, isTestRuntime: true })).toBe(false);
    expect(isLiveBootRequested({ ...live, hasWindow: false })).toBe(false);
    expect(isLiveBootRequested({ ...live, configured: false })).toBe(false);
    expect(isLiveBootRequested({ ...live, search: '?room=kiwi-live&demo=1' })).toBe(false);
    expect(isLiveBootRequested({ ...live, search: '?demo=1' })).toBe(false);
  });
});

describe('initLiveLoadingState · 리듀서', () => {
  it('초기 라이브 상태는 멤버·메시지·결과물이 비어 있고 데모 이름을 전혀 품지 않는다', () => {
    const state = initLiveLoadingState(NOW, 'ko');
    expect(state.isLoadingLive).toBe(true);
    expect(state.members).toEqual([]);
    expect(state.messages).toEqual([]);
    expect(state.artifacts).toEqual({});
    const serialized = JSON.stringify(state);
    for (const name of DEMO_NAMES) {
      expect(serialized).not.toContain(name);
    }
    expect(serialized).not.toContain(DEMO_MESSAGE);
  });

  it('HYDRATE_LIVE 가 실제 방을 채우면 isLoadingLive가 꺼진다', () => {
    const loading = initLiveLoadingState(NOW, 'ko');
    const hydrated = roomReducer(loading, {
      type: 'HYDRATE_LIVE',
      room: { ...loading.room, id: 'room-live-1', title: '주말 키위 합방' },
      members: [{ id: 'me-1', kind: 'human', name: '김키위', color: '#2F8F83', isOwner: true }],
      messages: [
        {
          id: 'db-1',
          roomId: 'room-live-1',
          memberId: 'me-1',
          body: '라이브 첫 메시지',
          originalLang: 'ko',
          createdAt: '2026-12-20T07:59:00.000Z',
        },
      ],
      meId: 'me-1',
    });
    expect(hydrated.isLoadingLive).toBe(false);
    expect(hydrated.members.map((m) => m.name)).toEqual(['김키위']);
    expect(hydrated.messages.map((m) => m.body)).toEqual(['라이브 첫 메시지']);
    expect(hydrated.room.title).toBe('주말 키위 합방');
  });

  it('FALLBACK_DEMO 는 연결 중 상태에서만 기존 데모 상태로 전환하고, 이미 불러온 라이브 방은 덮어쓰지 않는다', () => {
    const loading = initLiveLoadingState(NOW, 'ko');
    const demo = roomReducer(loading, { type: 'FALLBACK_DEMO', now: NOW, locale: 'ko' });
    expect(demo.isLoadingLive).toBe(false);
    expect(demo.members.map((m) => m.name)).toContain('민지');
    expect(demo.members.map((m) => m.name)).toContain('피클');
    expect(demo.messages.length).toBeGreaterThan(0);
    expect(demo.meId).toBeUndefined();

    const hydrated = roomReducer(loading, {
      type: 'HYDRATE_LIVE',
      room: { ...loading.room, id: 'room-live-1' },
      members: [{ id: 'me-1', kind: 'human', name: '김키위', color: '#2F8F83', isOwner: true }],
      messages: [],
      meId: 'me-1',
    });
    const afterDisconnect = roomReducer(hydrated, { type: 'FALLBACK_DEMO', now: NOW, locale: 'ko' });
    expect(afterDisconnect).toBe(hydrated);
  });
});

describe('라이브 연결 중 화면 — 데모 멤버 깜빡임 0회', () => {
  let dispatchRef: React.Dispatch<RoomAction> | null = null;
  function DispatchProbe() {
    const { dispatch } = useRoom();
    dispatchRef = dispatch;
    return null;
  }

  function mount(state = initLiveLoadingState(NOW, 'ko')): void {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    dispatchRef = null;
    act(() => {
      root!.render(
        <I18nProvider initialLocale="ko">
          <RoomProvider initialState={state}>
            <DispatchProbe />
            <MainScreen />
          </RoomProvider>
        </I18nProvider>,
      );
    });
  }

  it('연결 중에는 깔끔한 연결 안내만 보이고 데모 멤버·메시지·결과물은 0건이다', async () => {
    mount();
    await settle();
    expect(tid('live_connecting')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.liveConnecting);
    expect(bodyText()).toContain(DICTIONARIES.ko.liveConnectingHint);
    // 데모 멤버·메시지·참여자 카드·타이머 카드가 전혀 없다
    for (const name of DEMO_NAMES) {
      expect(bodyText()).not.toContain(name);
    }
    expect(bodyText()).not.toContain(DEMO_MESSAGE);
    expect(bodyText()).not.toContain('20초 손세정 타이머');
    expect(tid('home_tab')).toBeNull();
    expect(tid('participant_summary')).toBeNull();
    expect(tid('broadcast_stage')).toBeNull();
  });

  it('HYDRATE_LIVE 로 실제 방이 도착하면 그때 실제 참여자·메시지가 표시된다 (민지 깜빡임 없음)', async () => {
    const loading = initLiveLoadingState(NOW, 'ko');
    mount(loading);
    await settle();
    expect(tid('live_connecting')).not.toBeNull();

    act(() => {
      dispatchRef!({
        type: 'HYDRATE_LIVE',
        room: { ...loading.room, id: 'room-live-1', title: '키위 라이브' },
        members: [
          { id: 'me-1', kind: 'human', name: '김키위', color: '#2F8F83', isOwner: true },
          { id: 'guest-1', kind: 'human', name: '참여자', color: '#5D9C6B' },
        ],
        messages: [
          {
            id: 'db-1',
            roomId: 'room-live-1',
            memberId: 'guest-1',
            body: '라이브 방 첫 인사',
            originalLang: 'ko',
            createdAt: '2026-12-20T07:59:00.000Z',
          },
        ],
        meId: 'me-1',
      });
    });
    await settle();

    expect(tid('live_connecting')).toBeNull();
    expect(tid('home_tab')).not.toBeNull();
    expect(bodyText()).toContain('키위 라이브');
    expect(bodyText()).toContain('김키위');
    for (const name of DEMO_NAMES) {
      expect(bodyText()).not.toContain(name);
    }
    expect(bodyText()).not.toContain(DEMO_MESSAGE);
  });

  it('오프라인 연결 실패(FALLBACK_DEMO) 시에는 기존 데모 상태로 정상 동작한다', async () => {
    mount();
    await settle();
    expect(tid('live_connecting')).not.toBeNull();

    act(() => {
      dispatchRef!({ type: 'FALLBACK_DEMO', now: NOW, locale: 'ko' });
    });
    await settle();

    expect(tid('live_connecting')).toBeNull();
    expect(tid('home_tab')).not.toBeNull();
    expect(bodyText()).toContain('민지');
    expect(bodyText()).toContain('피클');
    expect(bodyText()).toContain('키래');
  });

  it('기존 로컬 데모 초기 상태(initialState)는 그대로 데모 화면을 바로 보여준다', async () => {
    mount(initRoomState(NOW, 51 * 3600 * 1000, 'ko'));
    await settle();
    expect(tid('live_connecting')).toBeNull();
    expect(tid('home_tab')).not.toBeNull();
    expect(bodyText()).toContain('민지');
    expect(bodyText()).toContain('피클');
    expect(bodyText()).toContain('키래');
  });
});
