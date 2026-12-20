/**
 * 무료 폰트 5종 (모두 SIL Open Font License 1.1)
 * 근거: work/collab-bg/font-license-evidence.md (2026-12-20 확인)
 *  - 원본 폰트 파일을 수정하지 않고 그대로 번들한다 (Reserved Font Name 규칙 준수)
 *  - 폰트 파일 자체는 판매하지 않는다
 *  - 설정 > 오픈소스 라이선스에 저작권·OFL 전문 고지
 */

import type { FontId, FontSizeOption, Locale } from './types';

export interface FontOption {
  id: FontId;
  label: string;
  /** useFonts에 넘기는 패밀리 이름 */
  family: string;
  /** 지원 언어 배지 (예: 한·영·일·스) */
  badge: string;
  supported: readonly Locale[];
  license: 'SIL OFL 1.1';
  copyright: string;
  source: string;
  /** 번들 안 라이선스 파일 경로 (assets/licenses/...) */
  licenseFile: string;
  recommended?: boolean;
  displayOnly?: boolean;
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    id: 'noto',
    label: 'Noto Sans KR',
    family: 'NotoSansKR',
    badge: '한·영·일·스',
    supported: ['ko', 'en', 'ja', 'es'],
    license: 'SIL OFL 1.1',
    copyright:
      "Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'",
    source: 'https://github.com/google/fonts/tree/main/ofl/notosanskr',
    licenseFile: 'assets/licenses/notosanskr-OFL.txt',
    recommended: true,
  },
  {
    id: 'pretendard',
    label: 'Pretendard',
    family: 'Pretendard',
    badge: '한·영·스',
    supported: ['ko', 'en', 'es'],
    license: 'SIL OFL 1.1',
    copyright:
      "Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard), with Reserved Font Name 'Pretendard'.",
    source: 'https://github.com/orioncactus/pretendard',
    licenseFile: 'assets/licenses/pretendard-LICENSE.txt',
  },
  {
    id: 'nanum',
    label: 'NanumSquareRound',
    family: 'NanumSquareRound',
    badge: '한·영',
    supported: ['ko', 'en'],
    license: 'SIL OFL 1.1',
    copyright:
      "Copyright NAVER Corp. (https://www.navercorp.com/), Reserved Font Name '나눔스퀘어라운드'",
    source: 'https://hangeul.naver.com/2017/nanum',
    licenseFile: 'assets/licenses/naver-nanum-license.html',
  },
  {
    id: 'jua',
    label: 'Jua',
    family: 'Jua',
    badge: '한(제목)',
    supported: ['ko'],
    license: 'SIL OFL 1.1',
    copyright: 'Copyright 2018 The Jua Project Authors',
    source: 'https://github.com/google/fonts/tree/main/ofl/jua',
    licenseFile: 'assets/licenses/jua-OFL.txt',
    displayOnly: true,
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    family: 'Montserrat',
    badge: '영·스',
    supported: ['en', 'es'],
    license: 'SIL OFL 1.1',
    copyright:
      'Copyright 2024 The Montserrat.Git Project Authors (https://github.com/JulietaUla/Montserrat.git)',
    source: 'https://github.com/google/fonts/tree/main/ofl/montserrat',
    licenseFile: 'assets/licenses/montserrat-OFL.txt',
  },
];

export const DEFAULT_FONT_ID: FontId = 'noto';

export function getFontOption(id: FontId): FontOption {
  return FONT_OPTIONS.find((f) => f.id === id) ?? FONT_OPTIONS[0]!;
}

export function getFontFamily(id: FontId): string {
  return getFontOption(id).family;
}

export function fontSupportsLocale(id: FontId, locale: Locale): boolean {
  return getFontOption(id).supported.includes(locale);
}

/** 선택한 폰트가 현재 앱 언어를 지원하지 않으면 대체 렌더 안내를 띄운다 */
export function getFontSupportWarning(id: FontId, locale: Locale): boolean {
  return !fontSupportsLocale(id, locale);
}

export const FONT_IDS: readonly FontId[] = FONT_OPTIONS.map((f) => f.id);

// ---------------------------------------------------------------------------
// 글씨 크기 4단계 — 1단계(현재 기본 14px, 1.0x)부터 4단계(20px, 1.43x)까지
//   1단계 1.00x → 말풍선 본문 14px
//   2단계 1.14x → 말풍선 본문 16px
//   3단계 1.29x → 말풍선 본문 18px
//   4단계 1.43x → 말풍선 본문 20px
// ---------------------------------------------------------------------------

export const FONT_SIZE_OPTIONS: readonly FontSizeOption[] = ['level1', 'level2', 'level3', 'level4'];

export const DEFAULT_FONT_SIZE: FontSizeOption = 'level1';

/** 단계별 글씨 배율 (기본 px 에 곱한다) */
export const FONT_SIZE_SCALES: Record<FontSizeOption, number> = {
  level1: 1.0,
  level2: 1.14,
  level3: 1.29,
  level4: 1.43,
};

export function isFontSizeOption(value: unknown): value is FontSizeOption {
  return value === 'level1' || value === 'level2' || value === 'level3' || value === 'level4';
}

/** 저장값·DB값이 알 수 없는 값이면 1단계(현재 기본 크기)로 안전하게 fallback */
export function normalizeFontSize(value: unknown): FontSizeOption {
  return isFontSizeOption(value) ? value : DEFAULT_FONT_SIZE;
}

export function getFontSizeScale(value: unknown): number {
  return FONT_SIZE_SCALES[normalizeFontSize(value)];
}

/** 기본 글씨 크기에 배율을 곱해 정수 px 로 반올림 (예: 14px × 1.43 → 20px) */
export function scaleFontSize(basePx: number, value: unknown): number {
  return Math.round(basePx * getFontSizeScale(value));
}
