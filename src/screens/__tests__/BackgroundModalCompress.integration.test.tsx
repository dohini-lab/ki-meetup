// @vitest-environment happy-dom
/**
 * 합방 배경화면 모달 — 큰 사진 선택 시 16:9 JPEG로 압축하는 동안 스피너를 보여 주고,
 * 원본(blob: URL)은 상태에 넣지 않고 압축된 data URL만 미리보기·저장(setBackground)에 넘긴다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { imagePickerMock, shrinkMock, supportMock } = vi.hoisted(() => ({
  imagePickerMock: vi.fn(async () => ({ canceled: true }) as { canceled: boolean; assets?: { uri: string }[] }),
  shrinkMock: vi.fn(async (uri: string) => uri),
  supportMock: vi.fn(() => true),
}));

vi.mock('../../domain/fontAssets', () => ({
  FONT_LOAD_MAP: {},
  FONT_ASSETS: { noto: 1, pretendard: 1, nanum: 1, jua: 1, montserrat: 1 },
  BACKGROUND_BASE: { uri: 'data:image/png;base64,iVBORw0KGgo=' },
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: imagePickerMock }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn(async () => true) }));
vi.mock('../../lib/backgroundImage', () => ({
  isBackgroundShrinkSupported: supportMock,
  shrinkBackgroundUri: shrinkMock,
}));

import { DICTIONARIES } from '../../i18n/locales';
import { I18nProvider } from '../../i18n';
import { initRoomState, RoomProvider, useRoom, type RoomState } from '../../state/RoomContext';
import { MainScreen } from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

function Probe() {
  const { room } = useRoom();
  return <span data-testid="probe_bg">{room.background.customUri ?? room.background.source}</span>;
}

function freshState(): RoomState {
  return initRoomState(Date.now(), 51 * 3600 * 1000);
}

function mount(): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <I18nProvider initialLocale="ko">
        <RoomProvider initialState={freshState()}>
          <>
            <MainScreen />
            <Probe />
          </>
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
  shrinkMock.mockReset();
  shrinkMock.mockImplementation(async (uri: string) => uri);
  supportMock.mockReset();
  supportMock.mockReturnValue(true);
});

function tid(id: string): HTMLElement | null {
  return document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
}

function click(id: string): void {
  const el = tid(id);
  if (!el) throw new Error(`testID를 찾을 수 없음: ${id}`);
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

describe('배경 사진 압축 — 스피너 · 원본 URI 미노출 · 압축 data URL 적용', () => {
  it('큰 사진(blob:)을 고르면 압축 중 스피너를 보여 주고, 원본 대신 압축된 data URL을 background.customUri 에 넣는다', async () => {
    let resolveShrink: ((value: string) => void) | null = null;
    const compressed = `data:image/jpeg;base64,${'A'.repeat(120_000)}`;
    shrinkMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveShrink = resolve;
        }),
    );
    imagePickerMock.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'blob:https://dohini-lab.github.io/big-photo' }],
    });

    mount();
    await settle();
    click('open_background_edit');
    await settle();
    expect(tid('background_modal')).not.toBeNull();

    click('pick_photo');
    await settle();
    // 압축 중: 스피너·안내가 보이고, 아직 원본 blob URI 가 상태에 들어가지 않는다
    expect(tid('bg_compressing')).not.toBeNull();
    expect(tid('bg_compressing')?.textContent).toContain(DICTIONARIES.ko.bgCompressing);
    expect(tid('probe_bg')?.textContent).toBe('default');
    expect(shrinkMock).toHaveBeenCalledWith('blob:https://dohini-lab.github.io/big-photo');

    // 압축 완료 → 압축된 data URL 적용, 스피너 사라짐
    await act(async () => {
      resolveShrink?.(compressed);
      await Promise.resolve();
    });
    await settle();
    expect(tid('bg_compressing')).toBeNull();
    expect(tid('probe_bg')?.textContent).toBe(compressed);
    expect(tid('probe_bg')?.textContent).not.toContain('blob:');
    expect(document.body.textContent).toContain('🖼 내 사진');
  });

  it('이미 저장 가능한 작은 data URL이면 압축하지 않고 바로 적용한다', async () => {
    const small = 'data:image/jpeg;base64,AAAA';
    imagePickerMock.mockResolvedValueOnce({ canceled: false, assets: [{ uri: small }] });

    mount();
    await settle();
    click('open_background_edit');
    await settle();
    click('pick_photo');
    await settle();
    expect(shrinkMock).not.toHaveBeenCalled();
    expect(tid('probe_bg')?.textContent).toBe(small);
    expect(tid('bg_compressing')).toBeNull();
  });

  it('압축을 기다리지 않고 기본 배경 복원을 누르면 늦게 끝난 압축 결과는 무시된다', async () => {
    let resolveShrink: ((value: string) => void) | null = null;
    shrinkMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveShrink = resolve;
        }),
    );
    imagePickerMock.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'blob:https://dohini-lab.github.io/big-photo' }],
    });

    mount();
    await settle();
    click('open_background_edit');
    await settle();
    click('pick_photo');
    await settle();
    expect(tid('bg_compressing')).not.toBeNull();

    click('restore_default_bg');
    await settle();
    expect(tid('bg_compressing')).toBeNull();
    await act(async () => {
      resolveShrink?.('data:image/jpeg;base64,AAAA');
      await Promise.resolve();
    });
    await settle();
    // 복원 이후에 도착한 압축 결과는 적용되지 않는다
    expect(tid('probe_bg')?.textContent).toBe('default');
  });
});
