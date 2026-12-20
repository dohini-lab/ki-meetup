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
import { MainScreen, type MainTab } from '../MainScreen';

const NOW = Date.now();

function renderMain(
  options: { locale?: 'ko' | 'en' | 'ja' | 'es'; state?: ReturnType<typeof initRoomState>; tab?: MainTab } = {},
) {
  const state = options.state ?? initRoomState(NOW, 51 * 3600 * 1000);
  return renderToStaticMarkup(
    <I18nProvider initialLocale={options.locale ?? 'ko'}>
      <RoomProvider initialState={state}>
        <MainScreen initialTab={options.tab ?? 'home'} />
      </RoomProvider>
    </I18nProvider>,
  );
}

describe('MainScreen 스모크 렌더 (react-native-web SSR) — 2탭 구조', () => {
  it('1번 홈 탭(기본): 방송 스테이지·요금 안내 링크·방 제목·번역·참여자 스트립만 렌더되고 채팅 말풍선/입력창은 없다', () => {
    const html = renderMain({ locale: 'ko' });
    // 상단 앱바 · 2탭 바
    expect(html).toContain('Ki-Meetup');
    // 로컬 데모(initialState)는 헤더 모드 배지가 LIVE가 아니라 DEMO로 표시된다
    expect(html).toContain('data-testid="mode_badge"');
    expect(html).toContain(`>${DICTIONARIES.ko.demo}<`);
    expect(html).not.toContain(`>${DICTIONARIES.ko.live}<`);
    expect(html).toContain(DICTIONARIES.ko.tabHome);
    expect(html).toContain(DICTIONARIES.ko.tabChat);
    expect(html).toContain('data-testid="tab_home"');
    expect(html).toContain('data-testid="tab_chat"');
    // 홈 탭 콘텐츠
    expect(html).toContain('data-testid="home_tab"');
    expect(html).toContain('data-testid="broadcast_stage"');
    expect(html).toContain(DICTIONARIES.ko.bgEdit);
    expect(html).toContain(DICTIONARIES.ko.fontLabelShort);
    // 요금 안내 — 남은 시간 카운트다운 카드·진행바는 없고, 제목 아래 상태 줄 옆 `요금 안내 보기 ›` 링크만 있다
    expect(html).toContain(DICTIONARIES.ko.freeTrial);
    expect(html).toContain(DICTIONARIES.ko.dialogueAiUsage.replace('{n}', '2'));
    expect(html).toContain(DICTIONARIES.ko.viewPlans);
    expect(html).toContain('data-testid="open_pricing_link"');
    expect(html).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(html).not.toContain(DICTIONARIES.ko.timerExpired);
    expect(html).not.toMatch(/시간 \d+분 \d+초 남음/);
    // 51시간 지난 방(72시간 중 21시간 남음)은 24시간 임박 경고 배너를 그대로 보여준다
    expect(html).toMatch(/무료 합방 시간이 2[01]시간 남았어요/);
    // 방 제목 · 초대
    expect(html).toContain('data-testid="room_title_text"');
    expect(html).toContain(DICTIONARIES.ko.invite);
    // 참여자: 호스트 1 + 게스트 1 + AI 게스트 2(무료 한도) + 도구 AI 2
    expect(html).toContain(
      DICTIONARIES.ko.participantSummary
        .replace('{human}', '2')
        .replace('{humanLimit}', '2')
        .replace('{n}', '2')
        .replace('{limit}', '2'),
    );
    for (const name of ['호스트', '민지', '피클', '키래', '클링', '힉스필드']) {
      expect(html).toContain(name);
    }
    expect(html).not.toContain('김키위');
    expect(html).toContain(DICTIONARIES.ko.roleHost);
    expect(html).toContain(DICTIONARIES.ko.roleGuest);
    expect(html).toContain(DICTIONARIES.ko.roleDialogueAi);
    expect(html).toContain(DICTIONARIES.ko.roleToolAi);
    // 번역 토글
    expect(html).toContain(DICTIONARIES.ko.translateToggle);
    expect(html).toContain('data-testid="translate_switch_main"');
    // 채팅 탭으로 이동 버튼
    expect(html).toContain('data-testid="home_go_chat"');
    // 홈 탭에는 채팅 말풍선·입력창·IT 결과물 창이 없어야 한다
    expect(html).not.toContain('data-testid="chat_tab"');
    expect(html).not.toContain('data-testid="composer"');
    expect(html).not.toContain('data-testid="composer_input"');
    expect(html).not.toContain('data-testid="artifact_window"');
    expect(html).not.toContain('20초 손세정 타이머');
    expect(html).not.toContain(DICTIONARIES.ko.runNow);
    expect(html).not.toContain(DICTIONARIES.ko.composerPlaceholder);
  });

  it('2번 Meetup(채팅) 탭: 상단 고정 IT 결과물 창(바로 실행) + 독립 채팅창(메시지·입력창)만 렌더되고 홈 요소는 없다', () => {
    const html = renderMain({ locale: 'ko', tab: 'chat' });
    expect(html).toContain('data-testid="chat_tab"');
    // 상단 IT 결과물 창
    expect(html).toContain('data-testid="artifact_window"');
    expect(html).toContain(DICTIONARIES.ko.artifactWindowTitle);
    expect(html).toContain('20초 손세정 타이머');
    expect(html).toContain('data-testid="artifact_window_run"');
    // 독립 채팅창: 메시지 리스트 · 말풍선 · 결과물 카드 · 입력창
    expect(html).toContain('data-testid="chat_message_list"');
    expect(html).toContain('data-testid="chat_composer_dock"');
    expect(html).toContain('data-testid="composer"');
    expect(html).toContain(DICTIONARIES.ko.runNow);
    expect(html).toContain(DICTIONARIES.ko.openFile);
    expect(html).toContain(DICTIONARIES.ko.requestChanges);
    expect(html).toContain('Great! I brought a tiny headline generator idea');
    // 컴팩트 글쓰기 박스: 입력칸·전송 + 하단 툴바(답변 길이·감정·멘션·사진·파일)가 한 박스 안에 있다
    expect(html).toContain('data-testid="composer_toolbar"');
    expect(html).toContain('data-testid="composer_reply_toggle"');
    expect(html).toContain(DICTIONARIES.ko.replyLengthNormalShort);
    expect(html).toContain('data-testid="composer_emotion_button"');
    expect(html).toContain('data-testid="composer_mention_button"');
    expect(html).toContain('data-testid="composer_photo_button"');
    expect(html).toContain('data-testid="composer_file_button"');
    for (const key of ['composerEmotionButton', 'composerMentionButton', 'composerPhotoButton', 'composerFileButton'] as const) {
      expect(html).toContain(DICTIONARIES.ko[key]);
    }
    // 감정 6종 팝오버는 닫힌 상태 (버튼을 누르면 열린다)
    expect(html).not.toContain('data-testid="composer_emotion_popover"');
    expect(html).toContain(DICTIONARIES.ko.composerPlaceholder);
    // 채팅 탭에는 방송 스테이지·배경/폰트·타이머·참여자 스트립이 없어야 한다
    expect(html).not.toContain('data-testid="home_tab"');
    expect(html).not.toContain('data-testid="broadcast_stage"');
    expect(html).not.toContain(DICTIONARIES.ko.bgEdit);
    expect(html).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(html).not.toContain(DICTIONARIES.ko.viewPlans);
    expect(html).not.toContain('data-testid="open_pricing_link"');
    expect(html).not.toContain(DICTIONARIES.ko.translateCaption);
    expect(html).not.toContain('data-testid="translate_switch_main"');
    expect(html).not.toContain(DICTIONARIES.ko.roleToolAi);
    expect(html).not.toContain('힉스필드');
  });

  it('번역 토글 OFF(기본)에서는 다른 언어 메시지의 번역 레이어가 보이지 않는다', () => {
    const html = renderMain({ locale: 'ko', tab: 'chat' });
    // msg_2(영어 원문)의 한국어 번역은 토글 OFF라 숨어 있어야 한다
    expect(html).toContain('Great! I brought a tiny headline generator idea');
    expect(html).not.toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
  });

  it('번역 토글 ON이면 원문과 번역을 함께 보여준다', () => {
    const base = initRoomState(NOW, 51 * 3600 * 1000);
    const state = roomReducer(base, { type: 'SET_TRANSLATE', enabled: true });
    const html = renderMain({ locale: 'ko', state, tab: 'chat' });
    expect(html).toContain('Great! I brought a tiny headline generator idea');
    expect(html).toContain('좋아! 주말 브런치 카페용 한 줄 문구 생성기');
    expect(html).toContain('私は日本語の自己紹介カードを提案します');
    expect(html).toContain('저는 일본어 자기소개 카드를 제안해요');
    expect(html).toContain(DICTIONARIES.ko.translateBadge);
  });

  it('72시간 만료 상태에서는 홈 탭에 읽기 전용 배너가 뜨고, 채팅 탭에는 입력창 대신 잠금 안내가 보인다', () => {
    const state = initRoomState(NOW, 73 * 3600 * 1000);
    const home = renderMain({ locale: 'ko', state });
    expect(home).toContain(DICTIONARIES.ko.readOnlyBanner);
    // 남은 시간 카운트다운 박스는 없앴다 (만료되어도 타이머 문구 없음)
    expect(home).not.toContain(DICTIONARIES.ko.timerLabel);
    expect(home).not.toContain(DICTIONARIES.ko.timerExpired);
    const chat = renderMain({ locale: 'ko', state, tab: 'chat' });
    expect(chat).toContain(DICTIONARIES.ko.readOnlyPlaceholder);
    expect(chat).toContain('data-testid="composer_readonly"');
    expect(chat).not.toContain('data-testid="composer"');
  });

  it('4개 언어로 UI 문자열이 즉시 바뀐다 (ko/en/ja/es) — 탭 라벨은 전 언어 공통 🏠 Home · 💬 Meetup', () => {
    for (const locale of ['ko', 'en', 'ja', 'es'] as const) {
      expect(DICTIONARIES[locale].tabHome).toBe('🏠 Home');
      expect(DICTIONARIES[locale].tabChat).toBe('💬 Meetup');
    }
    for (const locale of ['en', 'ja', 'es'] as const) {
      const home = renderMain({ locale });
      expect(home).toContain(DICTIONARIES[locale].tabHome);
      expect(home).toContain(DICTIONARIES[locale].tabChat);
      expect(home).toContain(DICTIONARIES[locale].viewPlans);
      expect(home).toContain(DICTIONARIES[locale].bgEdit);
      expect(home).toContain(DICTIONARIES[locale].roomTitle);
      const chat = renderMain({ locale, tab: 'chat' });
      expect(chat).toContain(DICTIONARIES[locale].runNow);
      expect(chat).toContain(DICTIONARIES[locale].artifactWindowTitle);
      expect(chat).toContain(DICTIONARIES[locale].roomTitle);
    }
  });
});
