// @vitest-environment happy-dom
/**
 * 아바타 갤러리·꾸미기 DOM 통합 테스트
 *  - 데모 이모지 아바타 제거 + 기본 실루엣 아바타(+ 배지)
 *  - 프로필 편집 미리보기 터치 → 바로 갤러리 사진 선택(1:1 크롭)
 *  - 테두리 컬러 링 6종 선택 → 헤더·참여자·말풍선 아바타에 실시간 반영
 *  - 기본 아바타 복원, 취소 시 원복, 저장 시 유지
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

import { AVATAR_CROP_ASPECT, AVATAR_RINGS } from '../../domain/avatar';
import { DIALOGUE_AI_PRESETS, TOOL_AI_PRESETS } from '../../domain/mockData';
import { DICTIONARIES } from '../../i18n/locales';
import { I18nProvider } from '../../i18n';
import { initRoomState, RoomProvider, type RoomState } from '../../state/RoomContext';
import { MainScreen } from '../MainScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

function freshState(): RoomState {
  return initRoomState(Date.now(), 51 * 3600 * 1000);
}

function mount(initialState: RoomState): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <I18nProvider initialLocale="ko">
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

function typeInto(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  act(() => {
    setter?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** 2번 Meetup(채팅) 탭으로 전환 (말풍선 아바타는 채팅 탭에 있다) */
async function openChatTab(): Promise<void> {
  clickTid('tab_chat');
  await settle();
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

function colorChannels(value: string): string | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const v = hex[1];
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)).join(',');
  }
  const rgba = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value);
  if (rgba) return [rgba[1], rgba[2], rgba[3]].join(',');
  return null;
}

function hasBorderColor(el: HTMLElement, hex: string): boolean {
  const style = el.getAttribute('style') ?? '';
  const border = /border-color:\s*([^;]+)/i.exec(style)?.[1] ?? '';
  const expected = colorChannels(hex);
  return expected !== null && colorChannels(border) === expected;
}

describe('아바타 갤러리·꾸미기', () => {
  it('이모지 아바타가 사라지고 기본 실루엣(+ 배지) 아바타가 헤더·참여자·말풍선에 렌더된다', async () => {
    mount(freshState());
    await settle();

    for (const emoji of ['🥝', '🌿', '🥬', '🎵', '🐰', '🎬', '📸']) {
      expect(bodyText()).not.toContain(emoji);
    }
    // 상단 내 프로필 아바타: 기본 실루엣 + 우측 하단 + 배지
    expect(tid('appbar_avatar_default')).not.toBeNull();
    expect(tid('appbar_avatar_add')).not.toBeNull();
    // 참여자 스트립 아바타 (1번 홈 탭)
    expect(tid('participant_avatar_u_kiwi_default')).not.toBeNull();
    expect(tid('participant_avatar_ai_pickle_default')).not.toBeNull();
    // + 배지는 편집 가능한 내 카드에만 — 다른 참여자·AI 실루엣에는 보이지 않는다
    expect(tid('participant_avatar_u_kiwi_add')).not.toBeNull();
    for (const id of ['u_minji', 'ai_pickle', 'ai_kirae', 'tool_kling', 'tool_higgsfield']) {
      expect(tid(`participant_avatar_${id}_default`)).not.toBeNull();
      expect(tid(`participant_avatar_${id}_add`)).toBeNull();
    }
    // 말풍선 아바타 (2번 Meetup 탭): 내가 보낸 말풍선(msg_1)에만 + 배지
    await openChatTab();
    expect(document.querySelectorAll('[data-testid="message_avatar_default"]').length).toBeGreaterThan(0);
    expect(tid('message_avatar_add')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="message_avatar_add"]').length).toBe(1);
  });

  it('참여자 관리 모달에서도 내 아바타에만 + 배지가 보이고, 다른 참여자·AI·추가 프리셋에는 표시되지 않는다', async () => {
    mount(freshState());
    await settle();
    clickTid('open_members');
    await settle();
    expect(tid('members_modal')).not.toBeNull();

    expect(tid('member_avatar_u_kiwi_add')).not.toBeNull();
    for (const id of ['u_minji', 'ai_pickle', 'ai_kirae', 'tool_kling', 'tool_higgsfield']) {
      expect(tid(`member_avatar_${id}_default`)).not.toBeNull();
      expect(tid(`member_avatar_${id}_add`)).toBeNull();
    }
    // 추가 프리셋(AI) 아바타에도 + 배지를 표시하지 않는다
    for (const p of [...DIALOGUE_AI_PRESETS, ...TOOL_AI_PRESETS]) {
      expect(tid(`preset_avatar_${p.id}_add`)).toBeNull();
    }
  });

  it('상단 아바타 → 프로필 편집이 열리고, 미리보기를 누르면 바로 갤러리 사진 선택(1:1)이 실행된다', async () => {
    mount(freshState());
    await settle();

    clickTid('appbar_profile');
    await settle();
    expect(tid('profile_modal')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.avatarDecorate);
    expect(bodyText()).toContain('아바타 프로필 설정');

    // 컬러 링 6종 칩
    for (const ring of AVATAR_RINGS) {
      expect(tid(`avatar_ring_${ring.id}`)).not.toBeNull();
    }
    expect(tid('avatar_ring_none')).not.toBeNull();

    imagePickerMock.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'file:///gallery/kiwi-photo.png' }],
    }));
    clickTid('profile_avatar_preview');
    await settle();

    expect(imagePickerMock).toHaveBeenCalledTimes(1);
    expect(imagePickerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: AVATAR_CROP_ASPECT,
        quality: 0.9,
      }),
    );
    // 사진 선택 즉시 미리보기·헤더·참여자 아바타에 반영
    expect(tid('profile_avatar_photo')).not.toBeNull();
    expect(tid('appbar_avatar_photo')).not.toBeNull();
    expect(tid('participant_avatar_u_kiwi_photo')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.avatarPhotoSelected);
  });

  it('컬러 링을 고르면 미리보기·헤더·참여자·말풍선에 실시간 반영되고, 취소하면 원래대로 돌아온다', async () => {
    mount(freshState());
    await settle();
    clickTid('appbar_profile');
    await settle();

    const coral = AVATAR_RINGS.find((r) => r.id === 'coral')!;
    const purple = AVATAR_RINGS.find((r) => r.id === 'purple')!;

    clickTid('avatar_ring_coral');
    await settle();

    expect(hasBorderColor(mustTid('profile_avatar'), coral.color)).toBe(true);
    expect(hasBorderColor(mustTid('appbar_avatar'), coral.color)).toBe(true);
    expect(hasBorderColor(mustTid('participant_avatar_u_kiwi'), coral.color)).toBe(true);
    // 말풍선 아바타는 2번 Meetup 탭에서도 실시간 반영된다
    await openChatTab();
    expect(hasBorderColor(mustTid('message_avatar'), coral.color)).toBe(true);

    // 다른 링으로 교체
    clickTid('avatar_ring_purple');
    await settle();
    expect(hasBorderColor(mustTid('appbar_avatar'), purple.color)).toBe(true);

    // 닫기(취소) → 원래 링 없음으로 원복
    clickTid('modal_close');
    await settle();
    await finishModalExit('profile_modal');
    expect(tid('profile_modal')).toBeNull();
    expect(hasBorderColor(mustTid('appbar_avatar'), purple.color)).toBe(false);
    expect(tid('appbar_avatar_add')).not.toBeNull();
  });

  it('기본 아바타로 복원 버튼으로 사진을 지우고, 저장하면 프로필에 유지된다', async () => {
    mount(freshState());
    await settle();
    clickTid('appbar_profile');
    await settle();

    imagePickerMock.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'file:///gallery/kiwi-photo.png' }],
    }));
    clickTid('pick_avatar_photo');
    await settle();
    expect(tid('profile_avatar_photo')).not.toBeNull();

    clickTid('restore_default_avatar');
    await settle();
    expect(tid('profile_avatar_photo')).toBeNull();
    expect(tid('profile_avatar_default')).not.toBeNull();
    expect(tid('profile_avatar_add')).not.toBeNull();
    expect(tid('appbar_avatar_default')).not.toBeNull();

    // 링 저장 유지
    const gold = AVATAR_RINGS.find((r) => r.id === 'gold')!;
    clickTid('avatar_ring_gold');
    await settle();
    clickTid('profile_save');
    await settle();
    await finishModalExit('profile_modal');
    expect(tid('profile_modal')).toBeNull();
    expect(hasBorderColor(mustTid('appbar_avatar'), gold.color)).toBe(true);
    expect(tid('appbar_avatar_default')).not.toBeNull();

    // 다시 열어도 저장된 링 선택 상태가 유지된다
    clickTid('appbar_profile');
    await settle();
    expect(hasBorderColor(mustTid('profile_avatar'), gold.color)).toBe(true);
    expect(tid('profile_avatar_default')).not.toBeNull();
  });

  it('참여자 스트립의 내 카드 아바타를 눌러도 프로필 편집이 열린다', async () => {
    mount(freshState());
    await settle();
    expect(tid('profile_modal')).toBeNull();
    clickTid('participant_me_avatar');
    await settle();
    expect(tid('profile_modal')).not.toBeNull();
    // 미리보기 클릭 → 사진 선택
    imagePickerMock.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'file:///gallery/from-me-card.png' }],
    }));
    clickTid('profile_avatar_preview');
    await settle();
    expect(tid('appbar_avatar_photo')).not.toBeNull();
  });

  it('호스트는 AI 게스트 카드를 눌러 이름·아바타·테두리 색을 꾸민다 — 다른 사람 카드는 클릭해도 열리지 않는다', async () => {
    mount(freshState());
    await settle();

    // 다른 사람(민지) 카드는 클릭 불가 — 눌러도 모달이 열리지 않는다
    expect(mustTid('participant_card_u_minji').getAttribute('aria-disabled')).toBe('true');
    clickTid('participant_card_u_minji');
    await settle();
    expect(tid('profile_modal')).toBeNull();

    // 호스트(me)는 AI 게스트(피클) 카드를 눌러 프로필 편집을 연다
    expect(mustTid('participant_card_ai_pickle').getAttribute('aria-disabled')).not.toBe('true');
    clickTid('participant_card_ai_pickle');
    await settle();
    expect(tid('profile_modal')).not.toBeNull();
    expect(bodyText()).toContain(DICTIONARIES.ko.guestProfileTitle.replace('{name}', '피클'));
    expect(bodyText()).toContain(DICTIONARIES.ko.hostGuestEditHint);
    expect(mustTid<HTMLInputElement>('nickname_input').value).toBe('피클');
    // AI 카드 편집에서는 내 감정 섹션을 보여주지 않는다
    expect(bodyText()).not.toContain(DICTIONARIES.ko.defaultEmotionLabel);

    // 이름(공백 포함 가능) + 컬러 링 + 사진을 바꿔서 저장
    typeInto(mustTid<HTMLInputElement>('nickname_input'), '키클 AI');
    await settle();
    expect(bodyText()).toContain(DICTIONARIES.ko.nicknameOk);
    const coral = AVATAR_RINGS.find((r) => r.id === 'coral')!;
    clickTid('avatar_ring_coral');
    await settle();
    expect(hasBorderColor(mustTid('participant_avatar_ai_pickle'), coral.color)).toBe(true);
    imagePickerMock.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'data:image/jpeg;base64,AAAA' }],
    }));
    clickTid('pick_avatar_photo');
    await settle();
    expect(tid('participant_avatar_ai_pickle_photo')).not.toBeNull();

    clickTid('profile_save');
    await settle();
    await finishModalExit('profile_modal');
    expect(tid('profile_modal')).toBeNull();
    const card = mustTid('participant_card_ai_pickle');
    expect(card.textContent).toContain('키클 AI');
    expect(hasBorderColor(mustTid('participant_avatar_ai_pickle'), coral.color)).toBe(true);
    expect(tid('participant_avatar_ai_pickle_photo')).not.toBeNull();

    // 다시 열면 저장된 AI 게스트 이름·링이 유지된다
    clickTid('participant_card_ai_pickle');
    await settle();
    expect(mustTid<HTMLInputElement>('nickname_input').value).toBe('키클 AI');
    expect(hasBorderColor(mustTid('profile_avatar'), coral.color)).toBe(true);
  });

  it('호스트가 아니면 AI 게스트 카드를 눌러도 편집이 열리지 않는다', async () => {
    const base = freshState();
    const nonHost: RoomState = {
      ...base,
      members: base.members.map((m) => (m.id === 'u_kiwi' ? { ...m, isOwner: false } : m)),
    };
    mount(nonHost);
    await settle();
    expect(mustTid('participant_card_ai_pickle').getAttribute('aria-disabled')).toBe('true');
    clickTid('participant_card_ai_pickle');
    await settle();
    expect(tid('profile_modal')).toBeNull();
  });
});
