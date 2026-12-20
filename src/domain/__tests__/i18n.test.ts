import { describe, expect, it } from 'vitest';

import {
  DICTIONARIES,
  ko,
  LOCALES,
  LOCALE_NAMES,
  defaultNicknameFor,
  isDefaultNickname,
  localizedDefaultNickname,
} from '../../i18n/locales';
import { normalizeLocale, interpolate } from '../../i18n';

describe('4개 언어 i18n (ko · en · ja · es)', () => {
  it('지원 언어는 4개이며 이름이 있다', () => {
    expect(LOCALES).toEqual(['ko', 'en', 'ja', 'es']);
    for (const locale of LOCALES) {
      expect(LOCALE_NAMES[locale].length).toBeGreaterThan(0);
    }
  });

  it('모든 언어가 한국어와 같은 키를 빠짐없이, 빈 문자열 없이 갖고 있다', () => {
    const baseKeys = Object.keys(ko).sort();
    for (const locale of LOCALES) {
      const dict = DICTIONARIES[locale];
      expect(Object.keys(dict).sort()).toEqual(baseKeys);
      for (const key of baseKeys) {
        expect(String(dict[key as keyof typeof ko]).trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('B 시안 하단 자막은 4개 언어 확정 문안과 일치한다', () => {
    expect(ko.subtitle).toBe('사람과 AI가 한 방에서 바로 대화하고 실행합니다');
    expect(DICTIONARIES.en.subtitle).toBe('Humans and AIs chat, create, and run results in one room');
    expect(DICTIONARIES.ja.subtitle).toBe('人とAIがひとつの部屋で会話してそのまま実行します');
    expect(DICTIONARIES.es.subtitle).toBe('Personas e IAs conversan y ejecutan ideas en una misma sala');
  });

  it('감정 6종 라벨 키가 4개 언어 모두 존재한다', () => {
    const emotionKeys = [
      'emotion_happy',
      'emotion_thinking',
      'emotion_fire',
      'emotion_laugh',
      'emotion_touched',
      'emotion_sleepy',
    ] as const;
    for (const locale of LOCALES) {
      for (const key of emotionKeys) {
        expect(DICTIONARIES[locale][key].length).toBeGreaterThan(0);
      }
    }
  });

  it('기기 언어 정규화: 미지원 언어는 영어로 fallback', () => {
    expect(normalizeLocale('ko-KR')).toBe('ko');
    expect(normalizeLocale('ja_JP')).toBe('ja');
    expect(normalizeLocale('es-419')).toBe('es');
    expect(normalizeLocale('en-US')).toBe('en');
    expect(normalizeLocale('fr-FR')).toBe('en');
    expect(normalizeLocale('zh-CN')).toBe('en');
    expect(normalizeLocale(null)).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
  });

  it('문자열 보간: {name} 치환, 없는 값은 그대로', () => {
    expect(interpolate('{h}시간 {m}분 남음', { h: 21, m: 5 })).toBe('21시간 5분 남음');
    expect(interpolate('{a} + {b}', { a: 1 })).toBe('1 + {b}');
    expect(interpolate('그대로')).toBe('그대로');
  });

  it('역할별 기본 닉네임: 호스트와 참여자가 4개 언어에서 자연스럽게 구분된다', () => {
    expect(defaultNicknameFor('ko', true)).toBe('호스트');
    expect(defaultNicknameFor('en', true)).toBe('Host');
    expect(defaultNicknameFor('ja', true)).toBe('ホスト');
    expect(defaultNicknameFor('es', true)).toBe('Anfitrión');
    expect(defaultNicknameFor('ko')).toBe('참여자');
    expect(defaultNicknameFor('en')).toBe('Guest');
    expect(defaultNicknameFor('ja')).toBe('参加者');
    expect(defaultNicknameFor('es')).toBe('Invitado');
    expect(
      ko.participantSummary
        .replace('{human}', '1')
        .replace('{humanLimit}', '2')
        .replace('{n}', '0')
        .replace('{limit}', '2'),
    ).toBe('사람 (1/2) · AI 게스트 (0/2)');
    expect(
      DICTIONARIES.en.participantSummary
        .replace('{human}', '1')
        .replace('{humanLimit}', '2')
        .replace('{n}', '0')
        .replace('{limit}', '2'),
    ).toBe('People (1/2) · AI Guests (0/2)');
    expect(
      DICTIONARIES.ja.participantSummary
        .replace('{human}', '1')
        .replace('{humanLimit}', '2')
        .replace('{n}', '0')
        .replace('{limit}', '2'),
    ).toBe('人 (1/2) · AIゲスト (0/2)');
    expect(
      DICTIONARIES.es.participantSummary
        .replace('{human}', '1')
        .replace('{humanLimit}', '2')
        .replace('{n}', '0')
        .replace('{limit}', '2'),
    ).toBe('Personas (1/2) · IA invitadas (0/2)');
    // 당겨서 새로고침 인디케이터 문구 (4개 언어)
    expect(ko.pullToRefresh).toBe('↻ 새로고침…');
    expect(DICTIONARIES.en.pullToRefresh).toBe('↻ Refreshing…');
    expect(DICTIONARIES.ja.pullToRefresh).toBe('↻ 更新中…');
    expect(DICTIONARIES.es.pullToRefresh).toBe('↻ Recargando…');
  });

  it('기본 닉네임만 언어 전환 시 바뀌고, 직접 수정한 닉네임은 유지한다', () => {
    expect(localizedDefaultNickname('호스트', 'en', true)).toBe('Host');
    expect(localizedDefaultNickname('참여자', 'en')).toBe('Guest');
    expect(localizedDefaultNickname('Guest 2', 'ja')).toBe('参加者 2');
    expect(localizedDefaultNickname('김키위', 'en', true)).toBeNull();
    expect(isDefaultNickname('Invitado')).toBe(true);
    expect(isDefaultNickname('김키위')).toBe(false);
  });

  it('참여자 내보내기 버튼 라벨이 4개 언어 확정 문안과 일치한다', () => {
    expect(ko.remove).toBe('내보내기');
    expect(DICTIONARIES.en.remove).toBe('Remove');
    expect(DICTIONARIES.ja.remove).toBe('削除');
    expect(DICTIONARIES.es.remove).toBe('Quitar');
  });

  it('확정 문안 키 확인: 요금·72시간·닉네임 안내', () => {
    expect(ko.specFreeBody).toContain('72시간');
    expect(ko.specFreeBody).toContain('AI 게스트 2명');
    expect(ko.specFreeBody).toContain('3명');
    expect(ko.bannerAiLimit).toContain('3명째');
    expect(ko.dialogueAiUsage).toContain('2명');
    expect(ko.bannerToolCredit).toContain('크레딧');
    expect(ko.paymentNotConnected).toContain('초기비용 0원');
    expect(ko.revenueNote).toContain('0원');
    expect(ko.nicknameRule).toContain('20포인트');
  });

  it('홈의 번역 스위치 라벨은 4개 언어 모두 "채팅 번역" (UI 언어 전환과 혼동하지 않게)', () => {
    expect(ko.translateToggle).toBe('채팅 번역');
    expect(DICTIONARIES.en.translateToggle).toBe('Chat Translation');
    expect(DICTIONARIES.ja.translateToggle).toBe('チャット翻訳');
    expect(DICTIONARIES.es.translateToggle).toBe('Traducción de chat');
    for (const locale of LOCALES) {
      expect(DICTIONARIES[locale].translateToggle).not.toContain('실시간');
    }
  });
});
