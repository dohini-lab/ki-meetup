/**
 * 카톡식 낙관적 UI(Optimistic UI) 리듀서 테스트
 *  - 라이브 전송 즉시 임시 메시지(clientId·pending)가 말풍선 목록에 추가된다.
 *  - insert 응답이 오면 같은 clientId 의 임시 메시지가 실제 DB 행으로 교체된다.
 *  - Realtime INSERT 가 먼저 와도 실제 행은 1건만 남고 임시 행만 제거된다 (중복 0건).
 *  - 실패(FAIL_OPTIMISTIC_MESSAGE) 시 임시 메시지만 롤백되고 lastSendError 가 기록된다.
 */
import { describe, expect, it } from 'vitest';

import type { Message } from '../../domain/types';
import { initRoomState, roomReducer, type RoomState } from '../RoomContext';

const NOW = Date.parse('2026-12-20T11:00:00.000Z');

function liveBase(): RoomState {
  const base = initRoomState(NOW);
  return roomReducer(base, {
    type: 'HYDRATE_LIVE',
    room: { ...base.room, id: 'room-live' },
    members: [
      { id: 'me-1', kind: 'human', name: '나', color: '#2F8F83' },
      { id: 'other-1', kind: 'human', name: '키위', color: '#2F8F83' },
    ],
    messages: [],
    meId: 'me-1',
  });
}

function optimistic(clientId: string, body: string): Message {
  return {
    id: `pending_${clientId}`,
    roomId: 'room-live',
    memberId: 'me-1',
    body,
    originalLang: 'ko',
    createdAt: new Date(NOW + 5).toISOString(),
    clientId,
    pending: true,
  };
}

function realRow(id: string, body: string, createdAt = new Date(NOW + 1200).toISOString()): Message {
  return {
    id,
    roomId: 'room-live',
    memberId: 'me-1',
    body,
    originalLang: 'ko',
    createdAt,
  };
}

describe('낙관적 전송 (Optimistic UI) 리듀서', () => {
  it('ADD_OPTIMISTIC_MESSAGE 는 임시 메시지를 즉시 추가하고, 내 메시지라 상단 배너 알림(lastIncoming)은 만들지 않는다', () => {
    const state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '바로 보이는 말풍선'),
    });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.pending).toBe(true);
    expect(state.messages[0]?.clientId).toBe('c1');
    expect(state.messages[0]?.body).toBe('바로 보이는 말풍선');
    expect(state.lastIncoming).toBeUndefined();
    // 같은 clientId 를 다시 넣어도 중복 추가되지 않는다
    const again = roomReducer(state, {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '바로 보이는 말풍선'),
    });
    expect(again.messages).toHaveLength(1);
  });

  it('insert 응답(UPSERT_MESSAGE + clientId)이 오면 임시 메시지가 실제 DB 행으로 교체된다', () => {
    let state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '안녕'),
    });
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: realRow('db-1', '안녕'),
      clientId: 'c1',
    });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.id).toBe('db-1');
    expect(state.messages[0]?.pending).toBeUndefined();
    expect(state.messages[0]?.clientId).toBeUndefined();
    expect(state.lastIncoming).toBeUndefined();
  });

  it('Realtime INSERT 이 먼저 오고 insert 응답이 뒤에 와도 실제 행 1건만 남는다 (중복 0건)', () => {
    let state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '안녕'),
    });
    // 1) Realtime INSERT (clientId 없음) 이 먼저 도착
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: realRow('db-1', '안녕') });
    expect(state.messages).toHaveLength(2); // 임시 + 실제 (아직 insert 응답 전)
    // 2) insert 응답 (clientId 포함) 이 같은 실제 행으로 도착
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: realRow('db-1', '안녕'),
      clientId: 'c1',
    });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.id).toBe('db-1');
    expect(state.messages.some((m) => m.pending)).toBe(false);
    // 3) Realtime 중복 이벤트가 한 번 더 와도 그대로 1건
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: realRow('db-1', '안녕') });
    expect(state.messages).toHaveLength(1);
  });

  it('insert 응답이 먼저 오고 Realtime INSERT 이 뒤에 와도 1건이다', () => {
    let state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '안녕'),
    });
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: realRow('db-1', '안녕'),
      clientId: 'c1',
    });
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: realRow('db-1', '안녕') });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.id).toBe('db-1');
  });

  it('실패(FAIL_OPTIMISTIC_MESSAGE) 시 임시 메시지만 롤백되고 lastSendError 가 기록된다', () => {
    let state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '실패할 메시지'),
    });
    state = roomReducer(state, { type: 'FAIL_OPTIMISTIC_MESSAGE', clientId: 'c1', at: NOW + 5000 });
    expect(state.messages).toHaveLength(0);
    expect(state.lastSendError).toEqual({ clientId: 'c1', at: NOW + 5000 });
  });

  it('다른 사람의 메시지는 여전히 lastIncoming(상단 배너)으로 잡히고, 내 낙관적 메시지와 섞이지 않는다', () => {
    let state = roomReducer(liveBase(), {
      type: 'ADD_OPTIMISTIC_MESSAGE',
      message: optimistic('c1', '내 메시지'),
    });
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: { ...realRow('db-9', '상대 답장'), memberId: 'other-1', createdAt: new Date(NOW + 1500).toISOString() },
    });
    expect(state.messages).toHaveLength(2);
    expect(state.lastIncoming?.id).toBe('db-9');
    expect(state.lastIncoming?.memberId).toBe('other-1');
  });
});
