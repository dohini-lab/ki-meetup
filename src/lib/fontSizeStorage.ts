/**
 * 글씨 크기 설정 localStorage 저장 (웹)
 *  - 브라우저 새로고침 후에도 선택한 글씨 크기(작게·보통·크게·아주 크게)를 유지한다.
 *  - SSR · 네이티브(AsyncStorage 미사용) · 저장소 차단 환경에서는 조용히 기본값(medium)으로 동작한다.
 */

import { DEFAULT_FONT_SIZE, normalizeFontSize } from '../domain/fonts';
import type { FontSizeOption } from '../domain/types';

export const FONT_SIZE_STORAGE_KEY = 'kimeetup.fontSize';

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadStoredFontSize(): FontSizeOption {
  const storage = getStorage();
  if (!storage) return DEFAULT_FONT_SIZE;
  try {
    return normalizeFontSize(storage.getItem(FONT_SIZE_STORAGE_KEY));
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function saveStoredFontSize(value: FontSizeOption): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(FONT_SIZE_STORAGE_KEY, normalizeFontSize(value));
  } catch {
    // 저장 실패(사설 모드·용량 초과 등)해도 화면의 즉시 반영은 그대로 유지한다.
  }
}
