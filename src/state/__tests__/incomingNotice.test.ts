/**
 * 상단 새 채팅 배너 알림(lastIncoming) 리듀서 테스트
 *  - 내가 아닌 다른 사람·AI 의 '새' 메시지(UPSERT_MESSAGE)에만 lastIncoming 이 갱신된다.
 *  - 내가 보낸 메시지 · 같은 id 중복/수정 · 초기 로딩·새로고침 HYDRATE_LIVE 에서는 갱신되지 않는다.
 *  - 데모 AI 응답(SEND_MESSAGE withDemoReplies)도 수신 알림으로 잡힌다.
 */
import { describe, expect, it } from 'vitest';

import { DICTIONARIES } from '../../i18n/locales';
import { initRoomState, incomingPreviewFor, roomReducer, type RoomState } from '../RoomContext';

const NOW = Date.parse('2026-12-20T10:00:00.000Z');

function liveBase(): RoomState {
  const base = initRoomState(NOW);
  return roomReducer(base, {
    type: 'HYDRATE_LIVE',
    room: { ...base.room, id: 'room-live' },
    members: [
      { id: 'me-1', kind: 'human', name: '나', color: '#2F8F83' },
      { id: 'other-1', kind: 'human', name: '키위', color: '#2F8F83' },
      { id: 'ai-1', kind: 'dialogue_ai', name: '피클', color: '#6F5FD0' },
    ],
    messages: [],
    meId: 'me-1',
  });
}

function incoming(id: string, memberId: string, body: string, createdAt = '2026-12-20T10:01:00.000Z') {
  return {
    id,
    roomId: 'room-live',
    memberId,
    body,
    originalLang: 'ko' as const,
    createdAt,
  };
}

describe('새 채팅 알림(lastIncoming) 리듀서', () => {
  it('HYDRATE_LIVE 직후에는 lastIncoming 이 없다 (초기 로딩 메시지로 배너를 띄우지 않는다)', () => {
    const base = initRoomState(NOW);
    const state = roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live' },
      members: [{ id: 'me-1', kind: 'human', name: '나', color: '#2F8F83' }],
      messages: [incoming('old-1', 'ai-1', '예전 메시지')],
      meId: 'me-1',
    });
    expect(state.messages).toHaveLength(1);
    expect(state.lastIncoming).toBeUndefined();
  });

  it('다른 사람·AI 의 새 메시지가 UPSERT_MESSAGE 로 오면 lastIncoming 이 갱신된다', () => {
    let state = liveBase();
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: incoming('m-1', 'other-1', '안녕하세요!   새 메시지입니다'),
    });
    expect(state.lastIncoming).toEqual({
      id: 'm-1',
      memberId: 'other-1',
      preview: '안녕하세요! 새 메시지입니다',
      createdAt: '2026-12-20T10:01:00.000Z',
    });

    // AI 게스트의 답장도 같은 방식으로 알림 대상
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: incoming('m-2', 'ai-1', '피클이 답했어요', '2026-12-20T10:01:05.000Z'),
    });
    expect(state.lastIncoming?.id).toBe('m-2');
    expect(state.lastIncoming?.memberId).toBe('ai-1');
  });

  it('내가 보낸 메시지(memberId === me)는 lastIncoming 을 만들지 않는다', () => {
    const state = roomReducer(liveBase(), {
      type: 'UPSERT_MESSAGE',
      message: incoming('mine-1', 'me-1', '내가 보낸 메시지'),
    });
    expect(state.messages).toHaveLength(1);
    expect(state.lastIncoming).toBeUndefined();
  });

  it('같은 id가 다시 오거나(Realtime 중복·수정) 내용이 바뀌어도 새 알림을 만들지 않는다', () => {
    let state = liveBase();
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: incoming('m-1', 'other-1', '첫 내용') });
    const first = state.lastIncoming;
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: incoming('m-1', 'other-1', '첫 내용') });
    expect(state.lastIncoming).toBe(first);
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: incoming('m-1', 'other-1', '수정된 내용') });
    expect(state.lastIncoming).toBe(first);
    expect(state.messages).toHaveLength(1);
  });

  it('HYDRATE_LIVE(새로고침 스냅샷)는 lastIncoming 을 지우고 새로 만들지 않는다', () => {
    let state = liveBase();
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: incoming('m-1', 'other-1', '새 메시지') });
    expect(state.lastIncoming?.id).toBe('m-1');
    const base = initRoomState(NOW);
    state = roomReducer(state, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live' },
      members: [{ id: 'me-1', kind: 'human', name: '나', color: '#2F8F83' }],
      messages: [incoming('m-1', 'other-1', '새 메시지'), incoming('m-2', 'ai-1', '놓친 메시지')],
      meId: 'me-1',
    });
    expect(state.lastIncoming).toBeUndefined();
  });

  it('첨부만 있는 메시지는 📎 첨부 이름을 미리보기로 쓰고, 본문은 공백 정리·길이 제한을 거친다', () => {
    expect(
      incomingPreviewFor({
        ...incoming('m-att', 'other-1', ''),
        attachments: [{ id: 'a-1', kind: 'file', name: '회의록.pdf', sizeBytes: 10 }],
      }),
    ).toBe('📎 회의록.pdf');
    expect(incomingPreviewFor(incoming('m-long', 'other-1', `a\n\nb   ${'가'.repeat(300)}`))).toBe(
      `a b ${'가'.repeat(300)}`.slice(0, 140),
    );
    expect(incomingPreviewFor(incoming('m-empty', 'other-1', '   '))).toBe('');
  });

  it('데모에서 내가 메시지를 보내면 AI 응답이 lastIncoming 으로 잡힌다', () => {
    const base = initRoomState(NOW, 51 * 3600 * 1000);
    const state = roomReducer(base, {
      type: 'SEND_MESSAGE',
      text: '@피클 안녕',
      locale: 'ko',
      now: NOW,
      withDemoReplies: true,
    });
    const aiReplies = state.messages.filter((m) => m.memberId.startsWith('ai_'));
    expect(aiReplies.length).toBeGreaterThan(0);
    const lastAi = aiReplies[aiReplies.length - 1]!;
    expect(state.lastIncoming?.id).toBe(lastAi.id);
    expect(state.lastIncoming?.memberId).toBe(lastAi.memberId);
    expect(state.lastIncoming?.preview).toBe(lastAi.body);
  });
});

describe('새 채팅 배너 · 배지 i18n 키 (4개 언어)', () => {
  it('배너 접근성 라벨·읽지 않은 메시지 라벨·보낸사람 fallback 이 4개 언어에 있다', () => {
    expect(DICTIONARIES.ko.newMessageBannerA11y).toContain('{name}');
    expect(DICTIONARIES.ko.newMessageBannerA11y).toContain('{message}');
    expect(DICTIONARIES.ko.unreadMessagesLabel).toContain('{n}');
    for (const locale of ['ko', 'en', 'ja', 'es'] as const) {
      expect(DICTIONARIES[locale].newMessageBannerA11y).toContain('{name}');
      expect(DICTIONARIES[locale].newMessageBannerA11y).toContain('{message}');
      expect(DICTIONARIES[locale].unreadMessagesLabel).toContain('{n}');
      expect(DICTIONARIES[locale].newMessageSenderFallback.length).toBeGreaterThan(0);
    }
    expect(DICTIONARIES.ko.newMessageSenderFallback).toBe('새 메시지');
  });
});
