import { describe, expect, it } from 'vitest';

import {
  AVATAR_CROP_ASPECT,
  AVATAR_RINGS,
  DEFAULT_AVATAR_BG,
  getAvatarRingColor,
  hasAvatarPhoto,
  isAvatarRingId,
  isPersistableAvatarUri,
  MAX_AVATAR_DATA_URL_CHARS,
} from '../avatar';
import { createDemoState, DIALOGUE_AI_PRESETS, TOOL_AI_PRESETS } from '../mockData';
import { initRoomState, roomReducer } from '../../state/RoomContext';
import { DICTIONARIES, LOCALES } from '../../i18n/locales';

describe('아바타 꾸미기 프리셋 (테두리 컬러 링)', () => {
  it('컬러 링은 5~6종이며 id·색상이 모두 고유하다', () => {
    expect(AVATAR_RINGS.length).toBeGreaterThanOrEqual(5);
    expect(AVATAR_RINGS.length).toBeLessThanOrEqual(6);
    expect(new Set(AVATAR_RINGS.map((r) => r.id)).size).toBe(AVATAR_RINGS.length);
    expect(new Set(AVATAR_RINGS.map((r) => r.color)).size).toBe(AVATAR_RINGS.length);
    for (const ring of AVATAR_RINGS) {
      expect(ring.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(getAvatarRingColor(ring.id)).toBe(ring.color);
      expect(isAvatarRingId(ring.id)).toBe(true);
    }
  });

  it('없는 링 id는 undefined로 처리한다', () => {
    expect(getAvatarRingColor(undefined)).toBeUndefined();
    expect(getAvatarRingColor('rainbow')).toBeUndefined();
    expect(isAvatarRingId('rainbow')).toBe(false);
  });

  it('갤러리 사진 크롭 비율은 1:1 정사각형이고 기본 아바타 배경은 #F2F2F2', () => {
    expect(AVATAR_CROP_ASPECT).toEqual([1, 1]);
    expect(DEFAULT_AVATAR_BG).toBe('#F2F2F2');
  });

  it('hasAvatarPhoto는 빈 문자열·공백만 있는 URI를 사진 없음으로 본다', () => {
    expect(hasAvatarPhoto('file:///photo.png')).toBe(true);
    expect(hasAvatarPhoto('')).toBe(false);
    expect(hasAvatarPhoto('   ')).toBe(false);
    expect(hasAvatarPhoto(undefined)).toBe(false);
  });
});

describe('데모 이모지 아바타 제거', () => {
  const DEMO_EMOJIS = ['🥝', '🌿', '🥬', '🎵', '🐰', '🎬', '📸', '🌙', '🥥', '🐣'];

  it('모든 데모 멤버·프리셋에 이모지 아바타가 없다', () => {
    const state = createDemoState(Date.now());
    const serialized = JSON.stringify([state.members, DIALOGUE_AI_PRESETS, TOOL_AI_PRESETS]);
    for (const emoji of DEMO_EMOJIS) {
      expect(serialized).not.toContain(emoji);
    }
    for (const member of state.members) {
      expect(member.avatarUri).toBeUndefined();
      expect('avatar' in member).toBe(false);
    }
  });
});

describe('프로필 업데이트 — 아바타 사진·링 반영과 기본 복원', () => {
  it('갤러리 사진 URI와 테두리 링이 저장되고, 기본 아바타로 복원하면 사진이 지워진다', () => {
    const base = initRoomState(Date.now());
    const withPhoto = roomReducer(base, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_kiwi',
      patch: { avatarUri: 'file:///gallery/kiwi.png', avatarRing: 'purple' },
    });
    const meAfter = withPhoto.members.find((m) => m.id === 'u_kiwi')!;
    expect(meAfter.avatarUri).toBe('file:///gallery/kiwi.png');
    expect(meAfter.avatarRing).toBe('purple');

    const restored = roomReducer(withPhoto, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_kiwi',
      patch: { avatarUri: undefined, avatarRing: 'gold' },
    });
    const meRestored = restored.members.find((m) => m.id === 'u_kiwi')!;
    expect(meRestored.avatarUri).toBeUndefined();
    expect(meRestored.avatarRing).toBe('gold');
  });
});

describe('아바타 프로필 설정 i18n (4개 언어)', () => {
  it('4개 언어 모두 새 아바타 문구가 있고 섹션 제목이 아바타 프로필 설정으로 맞춰져 있다', () => {
    const keys = [
      'avatarDecorate',
      'avatarPick',
      'avatarRestore',
      'avatarTapHint',
      'avatarRingLabel',
      'avatarRingNone',
      'avatarPhotoHint',
      'avatarPhotoError',
    ] as const;
    for (const locale of LOCALES) {
      for (const key of keys) {
        expect(DICTIONARIES[locale][key], `${locale}.${key}`).toBeTruthy();
      }
    }
    expect(DICTIONARIES.ko.avatarDecorate).toBe('아바타 프로필 설정');
    expect(DICTIONARIES.ko.avatarPick).toBe('갤러리에서 사진 고르기');
    expect(DICTIONARIES.ko.avatarRestore).toBe('기본 아바타로 복원');
  });
});

describe('아바타 DB 저장 가능 여부 (크기 가드)', () => {
  it('작은 data:image(JPEG/PNG/WebP) base64와 http(s) URL은 저장 가능하다', () => {
    expect(isPersistableAvatarUri('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(isPersistableAvatarUri('data:image/png;base64,AAAA')).toBe(true);
    expect(isPersistableAvatarUri('data:image/webp;base64,AAAA')).toBe(true);
    expect(isPersistableAvatarUri('https://example.com/a.png')).toBe(true);
    expect(isPersistableAvatarUri('http://example.com/a.png')).toBe(true);
  });

  it('저장 가드를 넘는 data URL·SVG·data URI가 아닌 로컬 URI·빈 값은 저장할 수 없다', () => {
    const huge = `data:image/jpeg;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_CHARS)}`;
    expect(isPersistableAvatarUri(huge)).toBe(false);
    expect(isPersistableAvatarUri('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(isPersistableAvatarUri('file:///gallery/photo.png')).toBe(false);
    expect(isPersistableAvatarUri('blob:https://example.com/123')).toBe(false);
    expect(isPersistableAvatarUri('')).toBe(false);
    expect(isPersistableAvatarUri(undefined)).toBe(false);
  });
});

describe('호스트 AI 게스트 꾸미기 i18n (4개 언어)', () => {
  it('4개 언어 모두 guestProfileTitle·hostGuestEditHint·profileSaveError가 있다', () => {
    for (const locale of LOCALES) {
      for (const key of ['guestProfileTitle', 'hostGuestEditHint', 'profileSaveError'] as const) {
        expect(DICTIONARIES[locale][key], `${locale}.${key}`).toBeTruthy();
      }
      expect(DICTIONARIES[locale].guestProfileTitle).toContain('{name}');
    }
  });
});
