/**
 * 실시간 번역 토글 (2차 기능의 로컬 데모 구현)
 *  - 기본 OFF
 *  - 발신 언어 ≠ 수신 언어일 때만 번역 레이어를 표시 (원문 + 번역 동시 표시)
 *  - 메시지ID + 대상언어 캐시로 중복 호출 방지
 *  - 번역은 부가 레이어: 없거나 실패하면 원문만 표시 (원문은 절대 지우지 않음)
 *  - 실제 유료 번역 API 호출 없음 (초기비용 0원)
 */

import type { Locale, Message } from './types';

export interface TranslationView {
  /** 항상 true — 원문은 언제나 보존된다 */
  showOriginal: true;
  translateEnabled: boolean;
  requested: boolean;
  sourceLang: Locale;
  targetLang: Locale;
  /** 번역 텍스트 (없으면 원문만 표시) */
  translation: string | null;
  translated: boolean;
  unavailable: boolean;
}

const translationCache = new Map<string, string>();

export function translationCacheKey(messageId: string, targetLang: Locale): string {
  return `${messageId}:${targetLang}`;
}

export function getCachedTranslation(messageId: string, targetLang: Locale): string | undefined {
  return translationCache.get(translationCacheKey(messageId, targetLang));
}

export function clearTranslationCache(): void {
  translationCache.clear();
}

export function getMessageTranslation(
  message: Pick<Message, 'id' | 'originalLang' | 'translations'>,
  viewerLang: Locale,
  translateEnabled: boolean,
): TranslationView {
  const base: TranslationView = {
    showOriginal: true,
    translateEnabled,
    requested: false,
    sourceLang: message.originalLang,
    targetLang: viewerLang,
    translation: null,
    translated: false,
    unavailable: false,
  };

  if (!translateEnabled) return base;
  // 발신 언어와 수신 언어가 같으면 번역하지 않는다
  if (message.originalLang === viewerLang) return base;

  const key = translationCacheKey(message.id, viewerLang);
  const cached = translationCache.get(key) ?? message.translations?.[viewerLang];
  if (typeof cached === 'string' && cached.length > 0) {
    translationCache.set(key, cached);
    return { ...base, requested: true, translation: cached, translated: true };
  }
  // 번역 레이어가 없으면 원문만 그대로 표시
  return { ...base, requested: true, translation: null, translated: false, unavailable: true };
}
