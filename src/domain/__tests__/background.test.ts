import { describe, expect, it } from 'vitest';

import {
  BACKGROUND_OVERLAY_MAX,
  BACKGROUND_STORAGE_HEIGHT,
  BACKGROUND_STORAGE_WIDTH,
  MAX_BACKGROUND_DATA_URL_CHARS,
  clampBackgroundBrightness,
  clampBackgroundOverlay,
  isBackgroundPersistable,
  isPersistableBackgroundUri,
  parseBackgroundSettings,
  sameStoredBackground,
  toStoredBackground,
} from '../background';
import type { BackgroundSettings } from '../types';

const base: BackgroundSettings = {
  source: 'default',
  brightness: 1,
  overlay: 0,
  fontId: 'noto',
  fontSize: 'level2',
};

describe('배경 저장 규칙 (domain/background)', () => {
  it('저장 상한은 아바타와 같은 200,000자(약 150KB) · 16:9 기준 1280×720', () => {
    expect(MAX_BACKGROUND_DATA_URL_CHARS).toBe(200_000);
    expect(BACKGROUND_STORAGE_WIDTH).toBe(1280);
    expect(BACKGROUND_STORAGE_HEIGHT).toBe(720);
    expect(BACKGROUND_OVERLAY_MAX).toBe(0.7);
  });

  it('저장 가능 URI: 작은 data:image(png|jpeg|webp)와 http(s)만 허용, blob:·file:·초과 data URL·gif는 거부', () => {
    expect(isPersistableBackgroundUri('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(isPersistableBackgroundUri('data:image/png;base64,AAAA')).toBe(true);
    expect(isPersistableBackgroundUri('data:image/webp;base64,AAAA')).toBe(true);
    expect(isPersistableBackgroundUri('https://example.com/bg.jpg')).toBe(true);
    expect(isPersistableBackgroundUri('http://example.com/bg.jpg')).toBe(true);

    // 웹 이미지 선택기가 돌려주는 blob: URL은 새로고침하면 사라지므로 저장 불가
    expect(isPersistableBackgroundUri('blob:https://dohini-lab.github.io/abc')).toBe(false);
    expect(isPersistableBackgroundUri('file:///photo.jpg')).toBe(false);
    expect(isPersistableBackgroundUri('data:image/gif;base64,AAAA')).toBe(false);
    expect(isPersistableBackgroundUri('')).toBe(false);
    expect(isPersistableBackgroundUri(undefined)).toBe(false);

    const atLimit = `data:image/jpeg;base64,${'A'.repeat(MAX_BACKGROUND_DATA_URL_CHARS - 'data:image/jpeg;base64,'.length)}`;
    expect(atLimit.length).toBe(MAX_BACKGROUND_DATA_URL_CHARS);
    expect(isPersistableBackgroundUri(atLimit)).toBe(true);
    expect(isPersistableBackgroundUri(`${atLimit}A`)).toBe(false);
  });

  it('toStoredBackground: fontSize는 제외하고, default는 customUri를 버리며, 저장 불가 custom URI는 null', () => {
    expect(toStoredBackground(base)).toEqual({ source: 'default', brightness: 1, overlay: 0, fontId: 'noto' });

    const custom: BackgroundSettings = {
      ...base,
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      fontId: 'jua',
      brightness: 0.8,
      overlay: 0.25,
    };
    expect(toStoredBackground(custom)).toEqual({
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      brightness: 0.8,
      overlay: 0.25,
      fontId: 'jua',
    });
    // fontSize 는 DB에 넣지 않는다
    expect('fontSize' in (toStoredBackground(custom) ?? {})).toBe(false);

    // blob: · file: · 너무 큰 data URL 은 저장하지 않는다
    expect(toStoredBackground({ ...custom, customUri: 'blob:https://x/1' })).toBeNull();
    expect(toStoredBackground({ ...custom, customUri: 'file:///photo.jpg' })).toBeNull();
    expect(
      toStoredBackground({
        ...custom,
        customUri: `data:image/jpeg;base64,${'A'.repeat(MAX_BACKGROUND_DATA_URL_CHARS)}`,
      }),
    ).toBeNull();
    expect(isBackgroundPersistable({ ...custom, customUri: 'blob:https://x/1' })).toBe(false);
    expect(isBackgroundPersistable({ ...base, source: 'default' })).toBe(true);
  });

  it('밝기(0.5~1.3)·오버레이(0~0.7)는 허용 범위로 보정한다', () => {
    expect(clampBackgroundBrightness(0.1)).toBe(0.5);
    expect(clampBackgroundBrightness(2)).toBe(1.3);
    expect(clampBackgroundBrightness(Number.NaN)).toBe(0.5);
    expect(clampBackgroundOverlay(-1)).toBe(0);
    expect(clampBackgroundOverlay(5)).toBe(0.7);
    const stored = toStoredBackground({ ...base, brightness: 9, overlay: 9 });
    expect(stored).toMatchObject({ brightness: 1.3, overlay: 0.7 });
  });

  it('sameStoredBackground: 저장 필드가 같으면 true, 폰트·사진·소스가 다르면 false', () => {
    expect(sameStoredBackground(base, { ...base, fontSize: 'level4' })).toBe(true);
    expect(sameStoredBackground(base, { ...base, fontId: 'jua' })).toBe(false);
    const custom = { ...base, source: 'custom' as const, customUri: 'data:image/jpeg;base64,AAAA' };
    expect(sameStoredBackground(custom, { ...custom })).toBe(true);
    expect(sameStoredBackground(custom, { ...custom, customUri: 'data:image/jpeg;base64,BBBB' })).toBe(false);
    expect(sameStoredBackground(custom, base)).toBe(false);
  });

  it('parseBackgroundSettings: DB json을 해석하고, 글씨 크기는 DB에 없으면 fallback(로컬)을 유지한다', () => {
    const fallback = { ...base, fontSize: 'level3' as const };
    const parsed = parseBackgroundSettings(
      {
        source: 'custom',
        customUri: 'data:image/jpeg;base64,AAAA',
        brightness: 0.7,
        overlay: 0.3,
        fontId: 'jua',
      },
      fallback,
    );
    expect(parsed).toEqual({
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      brightness: 0.7,
      overlay: 0.3,
      fontId: 'jua',
      fontSize: 'level3',
    });

    // 잘못된 값은 fallback/보정값으로 안전하게
    const broken = parseBackgroundSettings(
      { source: 'video', customUri: '', brightness: 'x', overlay: 99, fontId: 'unknown', fontSize: 'level9' },
      fallback,
    );
    expect(broken.source).toBe('default');
    expect(broken.customUri).toBeUndefined();
    expect(broken.brightness).toBe(1);
    expect(broken.overlay).toBe(0.7);
    expect(broken.fontId).toBe('noto');
    expect(broken.fontSize).toBe('level3');

    expect(parseBackgroundSettings(null, fallback)).toBe(fallback);
  });
});
