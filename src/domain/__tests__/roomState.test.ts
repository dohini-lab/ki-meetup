import { describe, expect, it } from 'vitest';

import { countDialogueAIs, getTrialStatus } from '../pricing';
import {
  canRemoveMember,
  filterOutKickedMembers,
  initRoomState,
  ROOM_TITLE_MAX,
  roomReducer,
  type RoomState,
} from '../../state/RoomContext';

const NOW = new Date('2026-12-20T05:00:00.000Z').getTime(); // 2026-12-20 14:00 KST

function fresh(ageMs?: number): RoomState {
  return initRoomState(NOW, ageMs ?? 51 * 3600 * 1000);
}

describe('방 상태 리듀서 — 정책이 실제 상태 변경에 적용된다', () => {
  it('데모 초기 상태: 대화 AI 2명(무료 한도 꽉 참 — 사람 1명 포함 총 3명) + 도구 AI 2명 + 21시간 남음', () => {
    const state = fresh();
    expect(countDialogueAIs(state.members)).toBe(2);
    expect(state.members.filter((m) => m.kind === 'tool_ai')).toHaveLength(2);
    const trial = getTrialStatus(state.room.room_created_at, NOW);
    expect(trial.expired).toBe(false);
    expect(trial.phase).toBe('warning_24h');
    expect(trial.remainingHours).toBe(21);
    expect(state.room.translateEnabled).toBe(false);
    expect(state.room.background.fontId).toBe('noto');
  });

  it('초기 방장 기본 닉네임은 언어별 호스트(Host/ホスト/Anfitrión)다', () => {
    expect(initRoomState(NOW, 0, 'ko').members.find((m) => m.id === 'u_kiwi')?.name).toBe('호스트');
    expect(initRoomState(NOW, 0, 'en').members.find((m) => m.id === 'u_kiwi')?.name).toBe('Host');
    expect(initRoomState(NOW, 0, 'ja').members.find((m) => m.id === 'u_kiwi')?.name).toBe('ホスト');
    expect(initRoomState(NOW, 0, 'es').members.find((m) => m.id === 'u_kiwi')?.name).toBe('Anfitrión');
  });

  it('메시지 전송: 멘션 규칙으로 응답 대상이 기록된다', () => {
    const state = fresh();
    const next = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@키래 손세정 타이머 버튼 색 바꿔줘',
      locale: 'ko',
      emotion: 'fire',
      now: NOW,
    });
    expect(next.messages).toHaveLength(state.messages.length + 1);
    const sent = next.messages[next.messages.length - 1]!;
    expect(sent.memberId).toBe('u_kiwi');
    expect(sent.originalLang).toBe('ko');
    expect(sent.emotion).toBe('fire');
    expect(sent.respondMode).toBe('targeted');
    expect(sent.responderIds).toEqual(['ai_kirae']);
    expect(sent.mentionedIds).toEqual(['ai_kirae']);

    const natural = roomReducer(next, { type: 'SEND_MESSAGE', text: '다음 단계 뭐 할까?', locale: 'ko', now: NOW });
    expect(natural.messages[natural.messages.length - 1]!.respondMode).toBe('natural');
    expect(natural.messages[natural.messages.length - 1]!.responderIds).toHaveLength(2);
  });

  it('빈 메시지는 추가되지 않는다', () => {
    const state = fresh();
    const next = roomReducer(state, { type: 'SEND_MESSAGE', text: '   ', locale: 'ko', now: NOW });
    expect(next).toBe(state);
  });

  it('72시간 만료 후에는 새 메시지가 차단된다 (읽기 전용)', () => {
    const state = fresh();
    const afterExpiry = NOW + 22 * 3600 * 1000; // 21시간 남았던 방이 1시간 지나 만료
    expect(getTrialStatus(state.room.room_created_at, afterExpiry).expired).toBe(true);
    const next = roomReducer(state, { type: 'SEND_MESSAGE', text: '계속 대화할래', locale: 'ko', now: afterExpiry });
    expect(next).toBe(state);
    expect(next.messages).toHaveLength(state.messages.length);
  });

  it('대화 AI는 2명이면 3명째 추가가 막히고, 한 명 내보내면 다시 추가된다', () => {
    const state = fresh();
    const luna = {
      id: 'ai_external_luna',
      kind: 'dialogue_ai' as const,
      name: '루나',
      color: '#8B6FD6',
      language: 'en' as const,
      external: true,
    };

    const blocked = roomReducer(state, { type: 'ADD_MEMBER', member: luna });
    expect(blocked).toBe(state);
    expect(countDialogueAIs(blocked.members)).toBe(2);

    const removed = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'ai_kirae' });
    expect(countDialogueAIs(removed.members)).toBe(1);
    const added = roomReducer(removed, { type: 'ADD_MEMBER', member: luna });
    expect(countDialogueAIs(added.members)).toBe(2);
    expect(added.members.some((m) => m.id === 'ai_external_luna')).toBe(true);
  });

  it('도구 AI는 대화 AI가 2명이어도 추가된다 (인원 제외)', () => {
    const state = fresh();
    const newTool = {
      id: 'tool_new',
      kind: 'tool_ai' as const,
      name: '새 도구',
      color: '#B9852B',
      creditsPerRun: 4,
    };
    const next = roomReducer(state, { type: 'ADD_MEMBER', member: newTool });
    expect(countDialogueAIs(next.members)).toBe(2);
    expect(next.members.some((m) => m.id === 'tool_new')).toBe(true);
  });

  it('호스트는 자기 자신을 제외한 사람 참여자를 내보낼 수 있고, 자기 자신은 내보낼 수 없다', () => {
    const state = fresh();
    // 방장(u_kiwi)은 다른 사람 참여자(민지)를 내보낼 수 있다
    expect(canRemoveMember(state.members, 'u_kiwi', 'u_minji')).toBe(true);
    const removed = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'u_minji' });
    expect(removed.members.some((m) => m.id === 'u_minji')).toBe(false);
    expect(removed.members.some((m) => m.id === 'u_kiwi')).toBe(true);

    // 방장 본인(owner 행)은 내보낼 수 없다
    expect(canRemoveMember(state.members, 'u_kiwi', 'u_kiwi')).toBe(false);
    const selfKick = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'u_kiwi' });
    expect(selfKick).toBe(state);

    // AI 게스트·도구 AI도 호스트가 내보낼 수 있다
    expect(canRemoveMember(state.members, 'u_kiwi', 'ai_pickle')).toBe(true);
    expect(canRemoveMember(state.members, 'u_kiwi', 'tool_kling')).toBe(true);
  });

  it('내보내기 낙관적 제거: 클릭 즉시 목록에서 빠지고, RPC 실패 롤백(RESTORE_MEMBER)은 원래 자리·순서 그대로 되돌린다', () => {
    const state = fresh();
    const before = state.members.map((m) => m.id);
    const index = before.indexOf('u_minji');
    const target = state.members[index]!;

    // 1) 낙관적 제거 — 비동기 RPC 응답을 기다리지 않고 즉시 목록에서 사라진다
    const optimistic = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'u_minji' });
    expect(optimistic.members.some((m) => m.id === 'u_minji')).toBe(false);
    expect(optimistic.members.map((m) => m.id)).toEqual(before.filter((id) => id !== 'u_minji'));

    // 2) 실패 롤백 — 원래 순서·자리 그대로 되돌아온다
    const rolledBack = roomReducer(optimistic, { type: 'RESTORE_MEMBER', member: target, index });
    expect(rolledBack.members.map((m) => m.id)).toEqual(before);

    // 이미 있는 멤버는 중복으로 되살리지 않는다
    expect(roomReducer(rolledBack, { type: 'RESTORE_MEMBER', member: target, index })).toBe(rolledBack);
  });

  it('내보내기 진행 중인 멤버는 늦게 도착한 서버 스냅샷·실시간 목록에서 걸러져 되살아나지 않는다', () => {
    const state = fresh();
    const kicking = new Set(['u_minji']);
    expect(filterOutKickedMembers(state.members, kicking).some((m) => m.id === 'u_minji')).toBe(false);
    expect(filterOutKickedMembers(state.members, kicking)).toHaveLength(state.members.length - 1);
    // 진행 중인 멤버가 없으면 그대로 돌려준다
    expect(filterOutKickedMembers(state.members, new Set()).map((m) => m.id)).toEqual(state.members.map((m) => m.id));
  });

  it('방장이 아닌 참여자는 다른 사람을 내보낼 수 없다', () => {
    const state = fresh();
    const guestView = {
      ...state,
      members: state.members.map((m) => (m.id === 'u_kiwi' ? { ...m, isOwner: false } : m)),
    };
    expect(canRemoveMember(guestView.members, 'u_minji', 'u_kiwi')).toBe(false);
    expect(canRemoveMember(guestView.members, 'u_kiwi', 'u_minji')).toBe(false);
    expect(roomReducer(guestView, { type: 'REMOVE_MEMBER', memberId: 'u_minji' })).toBe(guestView);
    // AI 멤버 제거는 기존처럼 허용
    expect(canRemoveMember(guestView.members, 'u_kiwi', 'ai_pickle')).toBe(true);
  });

  it('프로필 편집: 유효한 닉네임만 반영된다', () => {
    const state = fresh();
    const ok = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_kiwi',
      patch: { name: '키위오빠', avatarUri: 'file:///kiwi.png', avatarRing: 'coral', emotion: 'fire' },
    });
    const me = ok.members.find((m) => m.id === 'u_kiwi')!;
    expect(me.name).toBe('키위오빠');
    expect(me.avatarUri).toBe('file:///kiwi.png');
    expect(me.avatarRing).toBe('coral');
    expect(me.emotion).toBe('fire');

    const tooLong = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_kiwi',
      patch: { name: '가나다라마바사아자차카' }, // 22pt
    });
    expect(tooLong).toBe(state);

    const banned = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_kiwi',
      patch: { name: 'admin' },
    });
    expect(banned).toBe(state);
  });

  it('방 제목 수정: 앞뒤 공백을 정리해 반영하고, 빈 제목·80자 초과는 차단한다', () => {
    const state = fresh();
    expect(state.room.title).toBe('Ki-Meetup');

    const renamed = roomReducer(state, { type: 'SET_ROOM_TITLE', title: '  주말 키위 합방  ' });
    expect(renamed.room.title).toBe('주말 키위 합방');
    expect(renamed.members).toBe(state.members); // 대화·멤버는 그대로
    expect(renamed.messages).toBe(state.messages);

    expect(roomReducer(state, { type: 'SET_ROOM_TITLE', title: '   ' })).toBe(state);
    expect(roomReducer(state, { type: 'SET_ROOM_TITLE', title: '가'.repeat(ROOM_TITLE_MAX + 1) })).toBe(state);
    expect(roomReducer(state, { type: 'SET_ROOM_TITLE', title: '가'.repeat(ROOM_TITLE_MAX) }).room.title).toHaveLength(
      ROOM_TITLE_MAX,
    );
    // 같은 제목이면 상태를 그대로 둔다
    expect(roomReducer(state, { type: 'SET_ROOM_TITLE', title: 'Ki-Meetup' })).toBe(state);
  });

  it('배경·폰트·번역 토글·초대 토큰·결과물 상태가 갱신된다', () => {
    let state = fresh();

    state = roomReducer(state, { type: 'SET_BACKGROUND', patch: { fontId: 'jua', brightness: 0.8, overlay: 0.25 } });
    expect(state.room.background.fontId).toBe('jua');
    expect(state.room.background.brightness).toBe(0.8);
    expect(state.room.background.overlay).toBe(0.25);
    expect(state.room.background.source).toBe('default');

    state = roomReducer(state, { type: 'SET_BACKGROUND', patch: { source: 'custom', customUri: 'file://photo.jpg' } });
    expect(state.room.background.customUri).toBe('file://photo.jpg');
    expect(state.room.background.fontId).toBe('jua'); // 기존 값 유지

    state = roomReducer(state, { type: 'SET_TRANSLATE', enabled: true });
    expect(state.room.translateEnabled).toBe(true);
    state = roomReducer(state, { type: 'TOGGLE_TRANSLATE' });
    expect(state.room.translateEnabled).toBe(false);

    state = roomReducer(state, { type: 'REVOKE_AI_TOKEN' });
    expect(state.room.aiInviteTokenRevoked).toBe(true);
    state = roomReducer(state, { type: 'REGENERATE_AI_TOKEN', token: 'ai_inv_new' });
    expect(state.room.aiInviteToken).toBe('ai_inv_new');
    expect(state.room.aiInviteTokenRevoked).toBe(false);
    expect(state.room.aiInviteTokenUses).toBe(0);

    state = roomReducer(state, { type: 'CONSUME_AI_TOKEN' });
    expect(state.room.aiInviteTokenUses).toBe(1);

    state = roomReducer(state, { type: 'MARK_ARTIFACT_RUN', artifactId: 'art_wash_timer' });
    expect(state.artifacts.art_wash_timer!.runCount).toBe(1);
    state = roomReducer(state, { type: 'SAVE_ARTIFACT', artifactId: 'art_wash_timer', resultJson: '{"ok":true}' });
    expect(state.artifacts.art_wash_timer!.saved).toBe(true);
    expect(state.artifacts.art_wash_timer!.savedResult).toBe('{"ok":true}');
  });

  it('데모 시간 시뮬레이션: 방금 개설 / 23시간 남음 / 만료', () => {
    let state = fresh();
    state = roomReducer(state, { type: 'SET_ROOM_CREATED_AT', iso: new Date(NOW).toISOString() });
    expect(getTrialStatus(state.room.room_created_at, NOW).phase).toBe('active');
    expect(getTrialStatus(state.room.room_created_at, NOW).remainingHours).toBe(72);

    state = roomReducer(state, { type: 'SET_ROOM_CREATED_AT', iso: new Date(NOW - 49 * 3600 * 1000).toISOString() });
    expect(getTrialStatus(state.room.room_created_at, NOW).phase).toBe('warning_24h');
    expect(getTrialStatus(state.room.room_created_at, NOW).remainingHours).toBe(23);

    state = roomReducer(state, { type: 'SET_ROOM_CREATED_AT', iso: new Date(NOW - 73 * 3600 * 1000).toISOString() });
    expect(getTrialStatus(state.room.room_created_at, NOW).expired).toBe(true);
  });

  it('메시지 첨부: 사진·파일만으로도 전송되고, 본문·첨부가 모두 비면 전송되지 않는다', () => {
    const state = fresh();
    const before = state.messages.length;

    // 빈 본문 + 첨부 없음 → 무시
    const ignored = roomReducer(state, { type: 'SEND_MESSAGE', text: '   ', locale: 'ko', now: NOW });
    expect(ignored.messages).toHaveLength(before);

    // 첨부만으로 전송 (사진 + 파일)
    const attachments = [
      { id: 'att_1', kind: 'image' as const, name: 'cat.png', mimeType: 'image/png', sizeBytes: 2048, uri: 'data:image/png;base64,AAAA' },
      { id: 'att_2', kind: 'file' as const, name: '기획서.pdf', mimeType: 'application/pdf', sizeBytes: 15360 },
    ];
    const next = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '',
      locale: 'ko',
      attachments,
      now: NOW,
      withDemoReplies: false,
    });
    expect(next.messages).toHaveLength(before + 1);
    const sent = next.messages[next.messages.length - 1]!;
    expect(sent.body).toBe('');
    expect(sent.attachments).toEqual(attachments);
  });

  it('데모 초기화: 대화·멤버는 되돌리고 배경·번역·방 제목 설정은 유지', () => {
    let state = fresh();
    state = roomReducer(state, { type: 'SET_BACKGROUND', patch: { fontId: 'montserrat' } });
    state = roomReducer(state, { type: 'SET_TRANSLATE', enabled: true });
    state = roomReducer(state, { type: 'SET_ROOM_TITLE', title: '키위 합방' });
    state = roomReducer(state, { type: 'SEND_MESSAGE', text: '추가 메시지', locale: 'ko', now: NOW });
    expect(state.messages).toHaveLength(6);

    const reset = roomReducer(state, { type: 'RESET_DEMO', now: NOW });
    expect(reset.messages).toHaveLength(5);
    expect(reset.members).toHaveLength(6);
    expect(reset.room.title).toBe('키위 합방');
    expect(reset.room.background.fontId).toBe('montserrat');
    expect(reset.room.translateEnabled).toBe(true);
    expect(getTrialStatus(reset.room.room_created_at, NOW).remainingHours).toBe(21);
  });
});
