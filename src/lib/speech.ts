/**
 * 브라우저 내장 Web Speech API(음성 → 텍스트) 래퍼 — 비용 0원, 외부 서비스 호출 없음.
 *  - Chrome·Safari·Edge 등은 `SpeechRecognition` 또는 `webkitSpeechRecognition`을 제공한다.
 *  - React Native(네이티브)·미지원 브라우저·테스트 환경에서는 `getSpeechRecognitionCtor()`가 null.
 */

import type { Locale } from '../domain/types';

export type SpeechLang = 'ko-KR' | 'en-US' | 'ja-JP' | 'es-ES';

/** 앱 언어 → 음성 인식 언어 */
export const SPEECH_LANG_BY_LOCALE: Record<Locale, SpeechLang> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
  es: 'es-ES',
};

export function speechLangForLocale(locale: Locale): SpeechLang {
  return SPEECH_LANG_BY_LOCALE[locale] ?? 'en-US';
}

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length?: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
  0?: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((event?: unknown) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((event?: unknown) => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(scope?: unknown): SpeechRecognitionCtor | null {
  const target = scope ?? (typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) return null;
  const bag = target as Record<string, unknown>;
  const ctor = bag.SpeechRecognition ?? bag.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : null;
}

export function isSpeechRecognitionSupported(scope?: unknown): boolean {
  return getSpeechRecognitionCtor(scope) !== null;
}

/** 결과 이벤트에서 인식된 문장을 합친다. finalOnly면 확정(isFinal) 문장만. */
export function extractSpeechTranscript(event: SpeechRecognitionEventLike, finalOnly = false): string {
  const parts: string[] = [];
  const results = event?.results;
  if (!results) return '';
  for (let i = 0; i < results.length; i += 1) {
    const result = results[i];
    if (!result) continue;
    if (finalOnly && !result.isFinal) continue;
    const alternative = result[0];
    const transcript = alternative?.transcript ?? '';
    if (transcript.trim().length > 0) parts.push(transcript.trim());
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** 기존 입력 텍스트 뒤에 음성 인식 문장을 자연스럽게 이어 붙인다. */
export function appendSpeechTranscript(base: string, transcript: string): string {
  const left = base.replace(/\s+$/, '');
  const right = transcript.trim();
  if (!right) return base;
  if (!left) return right;
  return `${left} ${right}`;
}

/** Web Speech API 오류 코드 → 앱 i18n 키 */
export type SpeechErrorKey =
  | 'composerMicDenied'
  | 'composerMicNoSpeech'
  | 'composerMicNetwork'
  | 'composerMicError';

export function speechErrorKey(error?: string): SpeechErrorKey {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'composerMicDenied';
    case 'no-speech':
      return 'composerMicNoSpeech';
    case 'network':
      return 'composerMicNetwork';
    default:
      return 'composerMicError';
  }
}
