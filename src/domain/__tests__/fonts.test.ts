import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FONT_ID,
  FONT_IDS,
  FONT_OPTIONS,
  fontSupportsLocale,
  getFontFamily,
  getFontOption,
  getFontSupportWarning,
} from '../fonts';
import type { FontId } from '../types';

describe('SIL OFL 1.1 무료 폰트 5종', () => {
  it('5종이 정해진 순서와 라벨로 들어 있다', () => {
    expect(FONT_IDS).toEqual(['noto', 'pretendard', 'nanum', 'jua', 'montserrat']);
    expect(FONT_OPTIONS.map((f) => f.label)).toEqual([
      'Noto Sans KR',
      'Pretendard',
      'NanumSquareRound',
      'Jua',
      'Montserrat',
    ]);
  });

  it('모든 폰트가 SIL OFL 1.1 · 저작권 · 출처 · 번들 라이선스 경로를 갖는다', () => {
    for (const font of FONT_OPTIONS) {
      expect(font.license).toBe('SIL OFL 1.1');
      expect(font.copyright.length).toBeGreaterThan(5);
      expect(font.source.startsWith('https://')).toBe(true);
      expect(font.licenseFile.startsWith('assets/licenses/')).toBe(true);
    }
  });

  it('언어 지원 배지와 실제 지원 범위가 일치한다', () => {
    expect(getFontOption('noto').badge).toBe('한·영·일·스');
    expect(getFontOption('pretendard').badge).toBe('한·영·스');
    expect(getFontOption('nanum').badge).toBe('한·영');
    expect(getFontOption('jua').badge).toBe('한(제목)');
    expect(getFontOption('montserrat').badge).toBe('영·스');

    expect(fontSupportsLocale('noto', 'ko')).toBe(true);
    expect(fontSupportsLocale('noto', 'ja')).toBe(true);
    expect(fontSupportsLocale('noto', 'es')).toBe(true);

    expect(fontSupportsLocale('pretendard', 'ja')).toBe(false);
    expect(fontSupportsLocale('pretendard', 'ko')).toBe(true);

    expect(fontSupportsLocale('nanum', 'es')).toBe(false);
    expect(fontSupportsLocale('nanum', 'en')).toBe(true);

    expect(fontSupportsLocale('jua', 'ko')).toBe(true);
    expect(fontSupportsLocale('jua', 'en')).toBe(false);

    expect(fontSupportsLocale('montserrat', 'es')).toBe(true);
    expect(fontSupportsLocale('montserrat', 'ko')).toBe(false);
  });

  it('지원하지 않는 언어 조합은 대체 글꼴 안내 경고를 띄운다', () => {
    expect(getFontSupportWarning('noto', 'ja')).toBe(false);
    expect(getFontSupportWarning('montserrat', 'ko')).toBe(true);
    expect(getFontSupportWarning('jua', 'es')).toBe(true);
    expect(getFontSupportWarning('nanum', 'ja')).toBe(true);
    expect(getFontSupportWarning('pretendard', 'es')).toBe(false);
  });

  it('기본값은 4개 언어를 모두 지원하는 Noto Sans KR', () => {
    expect(DEFAULT_FONT_ID).toBe('noto');
    expect(getFontOption(DEFAULT_FONT_ID).recommended).toBe(true);
    expect(getFontFamily('noto')).toBe('NotoSansKR');
    expect(getFontFamily('jua')).toBe('Jua');
    expect(getFontFamily('nanum')).toBe('NanumSquareRound');
  });

  it('알 수 없는 id는 기본 폰트로 안전하게 fallback', () => {
    expect(getFontOption('unknown' as FontId).id).toBe('noto');
  });
});
