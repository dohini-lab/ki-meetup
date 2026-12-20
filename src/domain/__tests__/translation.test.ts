import { describe, expect, it, beforeEach } from 'vitest';

import {
  clearTranslationCache,
  getCachedTranslation,
  getMessageTranslation,
  translationCacheKey,
} from '../translation';
import type { Message } from '../types';

const message: Pick<Message, 'id' | 'originalLang' | 'translations'> = {
  id: 'msg_test',
  originalLang: 'en',
  translations: {
    ko: '안녕! 좋은 아침이야.',
    ja: 'こんにちは！おはよう。',
    es: '¡Hola! Buenos días.',
  },
};

describe('실시간 번역 토글 (원문 + 번역 동시 표시 · 캐시 · 실패 시 원문)', () => {
  beforeEach(() => {
    clearTranslationCache();
  });

  it('토글이 OFF면 번역하지 않고 원문만 표시', () => {
    const view = getMessageTranslation(message, 'ko', false);
    expect(view.showOriginal).toBe(true);
    expect(view.requested).toBe(false);
    expect(view.translated).toBe(false);
    expect(view.translation).toBeNull();
    expect(getCachedTranslation('msg_test', 'ko')).toBeUndefined();
  });

  it('발신 언어와 보는 언어가 같으면 번역을 요청하지 않는다', () => {
    const view = getMessageTranslation(message, 'en', true);
    expect(view.requested).toBe(false);
    expect(view.translated).toBe(false);
    expect(view.translation).toBeNull();
    expect(view.showOriginal).toBe(true);
  });

  it('토글 ON + 다른 언어면 원문을 유지한 채 번역 레이어를 함께 돌려준다', () => {
    const view = getMessageTranslation(message, 'ko', true);
    expect(view.showOriginal).toBe(true);
    expect(view.requested).toBe(true);
    expect(view.translated).toBe(true);
    expect(view.unavailable).toBe(false);
    expect(view.translation).toBe('안녕! 좋은 아침이야.');
    expect(view.sourceLang).toBe('en');
    expect(view.targetLang).toBe('ko');
  });

  it('번역 결과는 메시지ID+대상언어 키로 캐시된다', () => {
    expect(getCachedTranslation('msg_test', 'ja')).toBeUndefined();
    getMessageTranslation(message, 'ja', true);
    expect(getCachedTranslation('msg_test', 'ja')).toBe('こんにちは！おはよう。');
    expect(translationCacheKey('msg_test', 'ja')).toBe('msg_test:ja');

    // 두 번째 호출은 원본 translations가 바뀌어도 캐시 값을 재사용한다 (중복 호출 방지)
    const mutated = { ...message, translations: { ja: '바뀐 번역' } };
    const second = getMessageTranslation(mutated, 'ja', true);
    expect(second.translation).toBe('こんにちは！おはよう。');

    clearTranslationCache();
    expect(getCachedTranslation('msg_test', 'ja')).toBeUndefined();
  });

  it('번역 레이어가 없으면 원문만 표시하고 unavailable=true', () => {
    const noTranslation = { ...message, translations: {} };
    const view = getMessageTranslation(noTranslation, 'ko', true);
    expect(view.showOriginal).toBe(true);
    expect(view.requested).toBe(true);
    expect(view.translated).toBe(false);
    expect(view.unavailable).toBe(true);
    expect(view.translation).toBeNull();
  });
});
