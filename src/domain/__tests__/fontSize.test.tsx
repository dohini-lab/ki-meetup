// @vitest-environment happy-dom
/**
 * 글씨 크기 4단계 (1단계 14px · 2단계 16px · 3단계 18px · 4단계 20px)
 *  - 배율·px 계산, 4개 언어 라벨, localStorage 저장, 라이브 스냅샷에서도 선택 유지
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_FONT_SIZE,
  FONT_SIZE_OPTIONS,
  FONT_SIZE_SCALES,
  getFontSizeScale,
  isFontSizeOption,
  normalizeFontSize,
  scaleFontSize,
} from '../fonts';
import { DICTIONARIES } from '../../i18n/locales';
import type { BackgroundSettings, FontSizeOption, Room } from '../types';
import { initRoomState, roomReducer, RoomProvider, useRoom } from '../../state/RoomContext';
import { I18nProvider } from '../../i18n';
import {
  FONT_SIZE_STORAGE_KEY,
  loadStoredFontSize,
  saveStoredFontSize,
} from '../../lib/fontSizeStorage';
import { mapLiveRoom, type LiveRoomRow } from '../../lib/liveRoom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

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

beforeEach(() => {
  installMemoryLocalStorage();
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  window.localStorage.clear();
});

describe('글씨 크기 4단계 — 배율과 px', () => {
  it('1단계가 현재 기본(1.0x · 14px)이고 4단계까지 커진다', () => {
    expect(FONT_SIZE_OPTIONS).toEqual(['level1', 'level2', 'level3', 'level4']);
    expect(DEFAULT_FONT_SIZE).toBe('level1');
    expect(FONT_SIZE_SCALES).toEqual({
      level1: 1.0,
      level2: 1.14,
      level3: 1.29,
      level4: 1.43,
    });
    // 말풍선 본문(기본 14px) → 14 · 16 · 18 · 20px
    expect(FONT_SIZE_OPTIONS.map((option) => scaleFontSize(14, option))).toEqual([14, 16, 18, 20]);
    expect(getFontSizeScale('level1')).toBe(1.0);
    expect(getFontSizeScale('level4')).toBe(1.43);
    // 입력창(기본 16px) → 16 · 18 · 21 · 23px
    expect(FONT_SIZE_OPTIONS.map((option) => scaleFontSize(16, option))).toEqual([16, 18, 21, 23]);
  });

  it('알 수 없는 값은 1단계로 안전하게 fallback 한다', () => {
    expect(isFontSizeOption('level3')).toBe(true);
    expect(isFontSizeOption('small')).toBe(false);
    expect(isFontSizeOption(null)).toBe(false);
    expect(normalizeFontSize('unknown')).toBe('level1');
    expect(normalizeFontSize(undefined)).toBe('level1');
    expect(getFontSizeScale('nope')).toBe(1.0);
  });

  it('4개 언어 라벨이 1단계 · Level 1 · 1段階 · Nivel 1 형식으로 들어 있다', () => {
    for (const dict of Object.values(DICTIONARIES)) {
      expect(dict.fontSizeLabel.length).toBeGreaterThan(0);
      expect(dict.fontSizeSmall.length).toBeGreaterThan(0);
      expect(dict.fontSizeMedium.length).toBeGreaterThan(0);
      expect(dict.fontSizeLarge.length).toBeGreaterThan(0);
      expect(dict.fontSizeXLarge.length).toBeGreaterThan(0);
    }
    expect([
      DICTIONARIES.ko.fontSizeSmall,
      DICTIONARIES.ko.fontSizeMedium,
      DICTIONARIES.ko.fontSizeLarge,
      DICTIONARIES.ko.fontSizeXLarge,
    ]).toEqual(['1단계', '2단계', '3단계', '4단계']);
    expect([
      DICTIONARIES.en.fontSizeSmall,
      DICTIONARIES.en.fontSizeMedium,
      DICTIONARIES.en.fontSizeLarge,
      DICTIONARIES.en.fontSizeXLarge,
    ]).toEqual(['Level 1', 'Level 2', 'Level 3', 'Level 4']);
    expect([
      DICTIONARIES.ja.fontSizeSmall,
      DICTIONARIES.ja.fontSizeMedium,
      DICTIONARIES.ja.fontSizeLarge,
      DICTIONARIES.ja.fontSizeXLarge,
    ]).toEqual(['1段階', '2段階', '3段階', '4段階']);
    expect([
      DICTIONARIES.es.fontSizeSmall,
      DICTIONARIES.es.fontSizeMedium,
      DICTIONARIES.es.fontSizeLarge,
      DICTIONARIES.es.fontSizeXLarge,
    ]).toEqual(['Nivel 1', 'Nivel 2', 'Nivel 3', 'Nivel 4']);
  });
});

describe('글씨 크기 저장 · 상태 유지', () => {
  it('localStorage 에 저장하고 읽어 온다 (없거나 잘못된 값이면 1단계)', () => {
    expect(loadStoredFontSize()).toBe('level1');
    saveStoredFontSize('level3');
    expect(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('level3');
    expect(loadStoredFontSize()).toBe('level3');
    window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, 'garbage');
    expect(loadStoredFontSize()).toBe('level1');
  });

  it('기본 배경은 1단계이고 SET_BACKGROUND 로 바꾸면 유지되며 RESET_DEMO 후에도 남는다', () => {
    const initial = initRoomState(Date.now(), 51 * 3600 * 1000, 'ko');
    expect(initial.room.background.fontSize).toBe('level1');
    const changed = roomReducer(initial, { type: 'SET_BACKGROUND', patch: { fontSize: 'level4' } });
    expect(changed.room.background.fontSize).toBe('level4');
    const reset = roomReducer(changed, {
      type: 'RESET_DEMO',
      now: Date.now(),
      roomAgeMs: 51 * 3600 * 1000,
      locale: 'ko',
    });
    expect(reset.room.background.fontSize).toBe('level4');
  });

  it('라이브 스냅샷에 글씨 크기가 없어도 현재 선택(fallback)을 유지한다', () => {
    const initial = initRoomState(Date.now(), 51 * 3600 * 1000, 'ko');
    const withSize = roomReducer(initial, { type: 'SET_BACKGROUND', patch: { fontSize: 'level2' } });
    const row = {
      id: 'room-1',
      title: 'Ki-Meetup',
      owner_id: 'u1',
      room_created_at: new Date().toISOString(),
      plan: 'free',
      room_language: 'auto',
      translate_enabled: false,
      background: { source: 'default', fontId: 'jua', brightness: 1, overlay: 0 },
    } as unknown as LiveRoomRow;
    const mapped = mapLiveRoom(row, withSize.room, 'kiwi-live', 'normal');
    expect(mapped.background.fontId).toBe('jua');
    expect(mapped.background.fontSize).toBe('level2');

    const hydrated = roomReducer(withSize, {
      type: 'HYDRATE_LIVE',
      room: mapped,
      members: [],
      messages: [],
      meId: 'm1',
    });
    expect(hydrated.room.background.fontSize).toBe('level2');
  });

  it('새로고침(초기 상태 없이 재마운트) 후에도 localStorage 에 저장한 단계로 시작한다', async () => {
    window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, 'level4');
    function Probe() {
      const { room } = useRoom();
      return <span data-testid="probe_size">{room.background.fontSize}</span>;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(
        <I18nProvider initialLocale="ko">
          <RoomProvider>
            <Probe />
          </RoomProvider>
        </I18nProvider>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="probe_size"]')?.textContent).toBe('level4');
  });

  it('BackgroundSettings 타입에 fontSize 가 들어 있다', () => {
    const bg: BackgroundSettings = {
      source: 'default',
      brightness: 1,
      overlay: 0,
      fontId: 'noto',
      fontSize: 'level3' satisfies FontSizeOption,
    };
    expect(bg.fontSize).toBe('level3');
    const room = initRoomState().room as Room;
    expect(room.background.fontSize).toBe('level1');
  });
});
