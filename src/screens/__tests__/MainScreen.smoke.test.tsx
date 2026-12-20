import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// 네이티브 전용 모듈은 스모크 테스트에서 대체한다
vi.mock('../../domain/fontAssets', () => ({
  FONT_LOAD_MAP: {},
  FONT_ASSETS: { noto: 1, pretendard: 1, nanum: 1, jua: 1, montserrat: 1 },
  BACKGROUND_BASE: { uri: 'data:image/png;base64,iVBORw0KGgo=' },
}));
vi.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: vi.fn(async () => ({ canceled: true })),
}));
vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn(async () => true),
}));

import { I18nProvider } from '../../i18n';
import { DICTIONARIES } from '../../i18n/locales';
import { initRoomState, roomReducer, RoomProvider } from '../../state/RoomContext';
import { MainScreen } from '../MainScreen';

const NOW = Date.now();

function renderMain(options: { locale?: 'ko' | 'en' | 'ja' | 'es'; state?: ReturnType<typeof initRoomState> } = {}) {
  const state = options.state ?? initRoomState(NOW, 51 * 3600 * 1000);
  return renderToStaticMarkup(
    <I18nProvider initialLocale={options.locale ?? 'ko'}>
      <RoomProvider initialState={state}>
        <MainScreen />
      </RoomProvider>
    </I18nProvider>,
  );
}

describe('MainScreen 스모크 렌더 (react-native-web SSR)', () => {
  it('한국어 기본 화면: B 시안·요금 타이머·참여자·메시지·결과물 카드·입력창이 모두 렌더된다', () => {
    const html = renderMain({ locale: 'ko' });
    // 상단 앱바 · B 시안 표기
    expect(html).toContain('Ki-Meetup');
    expect(html).toContain('LIVE');
    // 요금·72시간 카운팅
    expect(html).toContain(DICTIONARIES.ko.timerLabel);
    expect(html).toMatch(/2[01]시간 \d+분 \d+초 남음/);
    expect(html).toContain(DICTIONARIES.ko.dialogueAiUsage.replace('{n}', '3'));
    expect(html).toMatch(/무료 합방 시간이 2[01]시간 남았어요/);
    // 참여자: 사람 2 + 대화 AI 3 + 도구 AI 2
    for (const name of ['김키위', '민지', '피클', '뮤즈', '키래', '클링', '힉스필드']) {
      expect(html).toContain(name);
    }
    expect(html).toContain(DICTIONARIES.ko.roleHuman);
    expect(html).toContain(DICTIONARIES.ko.roleDialogueAi);
    expect(html).toContain(DICTIONARIES.ko.roleToolAi);
    // 메시지 · 결과물 카드(바로 실행)
    expect(html).toContain('20초 손세정 타이머');
    expect(html).toContain(DICTIONARIES.ko.runNow);
    expect(html).toContain(DICTIONARIES.ko.openFile);
    expect(html).toContain(DICTIONARIES.ko.requestChanges);
    // 입력창 · 감정 칩 6종 · 번역 토글
    expect(html).toContain(DICTIONARIES.ko.translateToggle);
    for (const key of ['emotion_happy', 'emotion_thinking', 'emotion_fire', 'emotion_laugh', 'emotion_touched', 'emotion_sleepy'] as const) {
      expect(html).toContain(DICTIONARIES.ko[key]);
    }
    expect(html).toContain(DICTIONARIES.ko.composerPlaceholder);
  });

  it('번역 토글 OFF(기본)에서는 다른 언어 메시지의 번역 레이어가 보이지 않는다', () => {
    const html = renderMain({ locale: 'ko' });
    // msg_2(영어 원문)의 한국어 번역은 토글 OFF라 숨어 있어야 한다
    expect(html).toContain('Great! I brought a tiny headline generator idea');
    expect(html).not.toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
  });

  it('번역 토글 ON이면 원문과 번역을 함께 보여준다', () => {
    const base = initRoomState(NOW, 51 * 3600 * 1000);
    const state = roomReducer(base, { type: 'SET_TRANSLATE', enabled: true });
    const html = renderMain({ locale: 'ko', state });
    expect(html).toContain('Great! I brought a tiny headline generator idea');
    expect(html).toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
    expect(html).toContain('私は日本語の自己紹介カードを提案します');
    expect(html).toContain('저는 일본어 자기소개 카드를 제안해요');
    expect(html).toContain(DICTIONARIES.ko.translateBadge);
  });

  it('72시간 만료 상태에서는 읽기 전용 배너가 뜨고 입력창 대신 잠금 안내가 보인다', () => {
    const state = initRoomState(NOW, 73 * 3600 * 1000);
    const html = renderMain({ locale: 'ko', state });
    expect(html).toContain(DICTIONARIES.ko.timerExpired);
    expect(html).toContain(DICTIONARIES.ko.readOnlyPlaceholder);
    expect(html).toContain('data-testid="composer_readonly"');
    expect(html).not.toContain('data-testid="composer"');
  });

  it('4개 언어로 UI 문자열이 즉시 바뀐다 (ko/en/ja/es)', () => {
    for (const locale of ['en', 'ja', 'es'] as const) {
      const html = renderMain({ locale });
      expect(html).toContain(DICTIONARIES[locale].timerLabel);
      expect(html).toContain(DICTIONARIES[locale].bgEdit);
      expect(html).toContain(DICTIONARIES[locale].runNow);
      expect(html).toContain(DICTIONARIES[locale].roomTitle);
    }
  });
});
