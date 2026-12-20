import { describe, expect, it } from 'vitest';

import { canEditMember, initRoomState, roomReducer } from '../../state/RoomContext';
import {
  isRemoteMemberId,
  mapLiveMember,
  mapLiveMessage,
  mapLiveRoom,
  resolveJoinNickname,
  sortMessages,
  type LiveMemberRow,
  type LiveMessageRow,
  type LiveRoomRow,
} from '../liveRoom';
import {
  DEFAULT_LIVE_ROOM_CODE,
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabasePublicConfig,
  isDemoModeRequested,
  resolveAiInvite,
  resolveLiveRoomCode,
} from '../supabaseConfig';

describe('Supabase 공개 기본값과 라이브 방 코드', () => {
  it('환경변수가 없으면 공개 기본값(URL·anon 키)으로 연결 설정이 구성된다', () => {
    const config = getSupabasePublicConfig();
    expect(config.configured).toBe(true);
    expect(config.url).toBe(DEFAULT_SUPABASE_URL);
    expect(config.url).toBe('https://gjpkdhskhryvtmkncchc.supabase.co');
    expect(config.anonKey).toBe(DEFAULT_SUPABASE_ANON_KEY);
    expect(config.anonKey.length).toBeGreaterThan(100);
    // anon 키는 JWT 형식(공개 키)이며 관리 토큰이 아니다
    expect(config.anonKey.startsWith('eyJ')).toBe(true);
    expect(config.anonKey.startsWith('sb' + 'p_')).toBe(false);
  });

  it('?room= 코드를 정리하고, 없거나 잘못되면 공유 기본 라이브 방 코드로 들어간다', () => {
    expect(resolveLiveRoomCode('?room=My-Room!!')).toBe('my-room');
    expect(resolveLiveRoomCode('room=kiwi-live')).toBe('kiwi-live');
    expect(resolveLiveRoomCode('?room=abc/../x')).toBe('abcx');
    expect(resolveLiveRoomCode('')).toBe(DEFAULT_LIVE_ROOM_CODE);
    expect(resolveLiveRoomCode('?room=a')).toBe(DEFAULT_LIVE_ROOM_CODE);
    expect(resolveLiveRoomCode(undefined)).toBe('kiwi-live');
  });

  it('?demo=1 이면 로컬 데모 모드로 동작한다', () => {
    expect(isDemoModeRequested('?demo=1')).toBe(true);
    expect(isDemoModeRequested('?room=kiwi-live&demo=1')).toBe(true);
    expect(isDemoModeRequested('')).toBe(false);
    expect(isDemoModeRequested('?room=kiwi-live')).toBe(false);
  });
});

describe('로컬 전용 멤버 ID 판별 (kick_room_member RPC 건너뛰기)', () => {
  it('Supabase room_members UUID만 원격 멤버로 보고, 데모 샘플 ID(ai_pickle·ai_luna·tool_kling 등)는 로컬 전용으로 본다', () => {
    expect(isRemoteMemberId('9a518133-d176-4c09-9726-0709e71514a8')).toBe(true);
    expect(isRemoteMemberId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isRemoteMemberId('ai_pickle')).toBe(false);
    expect(isRemoteMemberId('ai_luna')).toBe(false);
    expect(isRemoteMemberId('ai_dialogue_external_luna')).toBe(false);
    expect(isRemoteMemberId('tool_kling')).toBe(false);
    expect(isRemoteMemberId('')).toBe(false);
    expect(isRemoteMemberId(null)).toBe(false);
  });
});

describe('외부 AI 초대 링크 (?as=ai&token=…) 판정', () => {
  it('as=ai 이고 token 이 유효한 형식(폐기 아님)이면 AI 게스트로 입장한다', () => {
    expect(
      resolveAiInvite('?room=kiwi-live&as=ai&token=ai_inv_9f3c2a71e8d4'),
    ).toEqual({ isAi: true, token: 'ai_inv_9f3c2a71e8d4' });
    expect(resolveAiInvite('room=kiwi-live&as=AI&token=ai_inv_9f3c2a71e8d4').isAi).toBe(true);
  });

  it('token 이 없거나 revoked, 형식이 틀리거나 as=ai 가 없으면 AI 로 입장하지 않는다(사람 참여자)', () => {
    expect(resolveAiInvite('?room=kiwi-live')).toEqual({ isAi: false, token: null });
    expect(resolveAiInvite('?room=kiwi-live&as=ai')).toEqual({ isAi: false, token: null });
    expect(resolveAiInvite('?room=kiwi-live&as=ai&token=revoked')).toEqual({ isAi: false, token: null });
    expect(resolveAiInvite('?room=kiwi-live&as=ai&token=bad token!')).toEqual({
      isAi: false,
      token: null,
    });
    expect(resolveAiInvite('?room=kiwi-live&token=ai_inv_9f3c2a71e8d4')).toEqual({
      isAi: false,
      token: null,
    });
    expect(resolveAiInvite(undefined)).toEqual({ isAi: false, token: null });
  });
});

describe('라이브 방 입장 닉네임 정리', () => {
  it('기본 닉네임(호스트·참여자/언어별 값)은 비워 RPC가 방장/게스트 역할에 맞게 정하고, 직접 수정한 이름만 보낸다', () => {
    expect(resolveJoinNickname('')).toBe('');
    expect(resolveJoinNickname('   ')).toBe('');
    expect(resolveJoinNickname('호스트')).toBe('');
    expect(resolveJoinNickname('참여자')).toBe('');
    expect(resolveJoinNickname('Guest')).toBe('');
    expect(resolveJoinNickname('Guest 2')).toBe('');
    expect(resolveJoinNickname('参加者')).toBe('');
    expect(resolveJoinNickname('Invitado')).toBe('');
    expect(resolveJoinNickname('김키위')).toBe('김키위');
    expect(resolveJoinNickname('  키위  ')).toBe('키위');
  });
});

describe('Supabase row → 앱 도메인 변환', () => {
  const memberRow: LiveMemberRow = {
    id: '11111111-1111-4111-8111-111111111111',
    room_id: '22222222-2222-4222-8222-222222222222',
    user_id: '33333333-3333-4333-8333-333333333333',
    role: 'human',
    display_name: '김키위',
    is_owner: true,
    external: false,
    joined_at: '2026-12-20T07:00:00.000Z',
  };

  const messageRow: LiveMessageRow = {
    id: '44444444-4444-4444-8444-444444444444',
    room_id: memberRow.room_id,
    member_id: memberRow.id,
    sender_kind: 'human',
    body: '안녕하세요 라이브 방!',
    original_lang: 'ko',
    translations: { en: 'Hello live room!' },
    emotion: 'happy',
    mentioned_member_ids: [memberRow.id],
    attachments: [
      { id: 'att1', kind: 'file', name: '메모.txt', mimeType: 'text/plain', sizeBytes: 12 },
    ],
    created_at: '2026-12-20T07:01:00.000Z',
  };

  it('멤버 행을 앱 Member로 바꾼다', () => {
    const member = mapLiveMember(memberRow);
    expect(member.id).toBe(memberRow.id);
    expect(member.kind).toBe('human');
    expect(member.name).toBe('김키위');
    expect(member.isOwner).toBe(true);
    expect(member.color).toMatch(/^#/);
  });

  it('외부 AI 초대 링크로 합류한 role=ai 행은 앱에서 대화 AI 게스트(dialogue_ai)로 매핑된다', () => {
    const aiRow: LiveMemberRow = {
      id: '55555555-5555-4555-8555-555555555555',
      room_id: memberRow.room_id,
      user_id: '66666666-6666-4666-8666-666666666666',
      role: 'ai',
      ai_kind: 'dialogue',
      display_name: 'AI 게스트',
      external: true,
      joined_at: '2026-12-20T08:00:00.000Z',
    };
    const member = mapLiveMember(aiRow);
    expect(member.kind).toBe('dialogue_ai');
    expect(member.name).toBe('AI 게스트');
    expect(member.external).toBe(true);
    expect(member.isOwner).toBe(false);
  });

  it('메시지 행을 앱 Message로 바꾼다 (원문·번역·감정·첨부 보존)', () => {
    const message = mapLiveMessage(messageRow);
    expect(message.id).toBe(messageRow.id);
    expect(message.memberId).toBe(memberRow.id);
    expect(message.body).toBe('안녕하세요 라이브 방!');
    expect(message.originalLang).toBe('ko');
    expect(message.translations).toEqual({ en: 'Hello live room!' });
    expect(message.emotion).toBe('happy');
    expect(message.mentionedIds).toEqual([memberRow.id]);
    expect(message.attachments?.[0]?.name).toBe('메모.txt');
    expect(message.createdAt).toBe(messageRow.created_at);
  });

  it('방 행을 앱 Room으로 바꾸고 배경 설정 JSON을 해석한다', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z')).room;
    const row: LiveRoomRow = {
      id: memberRow.room_id,
      owner_id: '33333333-3333-4333-8333-333333333333',
      title: '주말 키위 합방',
      room_created_at: '2026-12-20T06:00:00.000Z',
      room_language: 'ko',
      translate_enabled: true,
      background: { source: 'default', fontId: 'jua', brightness: 1, overlay: 0 },
    };
    const room = mapLiveRoom(row, base, 'kiwi-live', 'concise');
    expect(room.id).toBe(row.id);
    expect(room.title).toBe('주말 키위 합방');
    expect(room.ownerId).toBe(row.owner_id);
    expect(room.room_created_at).toBe(row.room_created_at);
    expect(room.inviteCode).toBe('KIWI-LIVE');
    expect(room.language).toBe('ko');
    expect(room.translateEnabled).toBe(true);
    expect(room.replyLength).toBe('concise');
    expect(room.background.fontId).toBe('jua');
  });

  it('메시지를 생성 시각 오름차순으로 정렬한다', () => {
    const a = mapLiveMessage({ ...messageRow, id: 'b', created_at: '2026-12-20T07:02:00.000Z' });
    const b = mapLiveMessage({ ...messageRow, id: 'a', created_at: '2026-12-20T07:01:00.000Z' });
    expect(sortMessages([a, b]).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('RoomContext 라이브 리듀서', () => {
  it('HYDRATE_LIVE 후 SEND_MESSAGE는 내 room_members.id(meId)로 메시지를 만든다', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z'));
    const meId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    let state = roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live-1', title: 'Ki-Meetup' },
      members: [
        { id: meId, kind: 'human', name: '김키위', color: '#2F8F83', isOwner: true },
      ],
      messages: [
        {
          id: 'm1',
          roomId: 'room-live-1',
          memberId: meId,
          body: '이전 메시지',
          originalLang: 'ko',
          createdAt: '2026-12-20T06:59:00.000Z',
        },
      ],
      meId,
    });
    expect(state.meId).toBe(meId);
    expect(state.members).toHaveLength(1);
    expect(state.artifacts).toEqual({});

    state = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '라이브 메시지',
      locale: 'ko',
      now: Date.parse('2026-12-20T07:00:30.000Z'),
      withDemoReplies: false,
    });
    expect(state.messages).toHaveLength(2);
    expect(state.messages[1]?.memberId).toBe(meId);
    expect(state.messages[1]?.body).toBe('라이브 메시지');
  });

  it('UPSERT_MESSAGE는 같은 id를 중복 추가하지 않고 최신 내용으로 바꾼다 (Realtime+insert 응답 중복 방지)', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z'));
    const msg = {
      id: 'db-1',
      roomId: 'room-live-1',
      memberId: 'member-1',
      body: '첫 메시지',
      originalLang: 'ko' as const,
      createdAt: '2026-12-20T07:05:00.000Z',
    };
    let state = roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live-1' },
      members: [{ id: 'member-1', kind: 'human', name: '김키위', color: '#2F8F83' }],
      messages: [],
      meId: 'member-1',
    });
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: msg });
    state = roomReducer(state, { type: 'UPSERT_MESSAGE', message: msg });
    expect(state.messages).toHaveLength(1);
    state = roomReducer(state, {
      type: 'UPSERT_MESSAGE',
      message: { ...msg, body: '첫 메시지 (수정)' },
    });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.body).toBe('첫 메시지 (수정)');
  });

  it('SYNC_MEMBERS는 DB의 이름·아바타·링을 기준으로 반영한다 (DB가 비우면 링도 지워지고, 로컬 감정만 유지)', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z'));
    let state = roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live-1' },
      members: [
        {
          id: 'member-1',
          kind: 'human',
          name: '김키위',
          color: '#2F8F83',
          avatarUri: 'data:image/jpeg;base64,AAAA',
          avatarRing: 'gold',
          emotion: 'happy',
        },
      ],
      messages: [],
      meId: 'member-1',
    });
    // 다른 기기/호스트가 DB의 링과 아바타를 바꾸면 실시간 반영된다
    state = roomReducer(state, {
      type: 'SYNC_MEMBERS',
      members: [
        {
          id: 'member-1',
          kind: 'human',
          name: '김키위',
          color: '#3F7FBF',
          avatarUri: 'data:image/jpeg;base64,BBBB',
          avatarRing: 'purple',
        },
        { id: 'member-2', kind: 'human', name: '김키위 2', color: '#5D9C6B' },
      ],
    });
    expect(state.members.map((m) => m.name)).toEqual(['김키위', '김키위 2']);
    expect(state.members[0]?.avatarUri).toBe('data:image/jpeg;base64,BBBB');
    expect(state.members[0]?.avatarRing).toBe('purple');
    expect(state.members[0]?.emotion).toBe('happy'); // DB에 없는 감정은 로컬 유지

    // DB에서 링·아바타를 비우면(기본 아바타 복원) 로컬에 남아 있지 않고 지워진다
    state = roomReducer(state, {
      type: 'SYNC_MEMBERS',
      members: [{ id: 'member-1', kind: 'human', name: '김키위', color: '#3F7FBF' }],
    });
    expect(state.members[0]?.avatarUri).toBeUndefined();
    expect(state.members[0]?.avatarRing).toBeUndefined();
  });
});

describe('멤버 프로필 저장 · 카드 편집 권한 (호스트의 AI 게스트 꾸미기)', () => {
  const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z'));
  function liveState() {
    return roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: { ...base.room, id: 'room-live-1' },
      members: [
        { id: 'u_host', kind: 'human', name: '호스트', color: '#2F8F83', isOwner: true },
        { id: 'u_guest', kind: 'human', name: '참여자', color: '#5D9C6B' },
        { id: 'ai_guest', kind: 'dialogue_ai', name: 'AI 게스트', color: '#3DBE9C', external: true },
      ],
      messages: [],
      meId: 'u_host',
    });
  }

  it('사람 카드는 본인만, AI 멤버 카드는 본인 또는 호스트만 편집할 수 있다', () => {
    const members = liveState().members;
    expect(canEditMember(members, 'u_host', 'u_host')).toBe(true);
    expect(canEditMember(members, 'u_host', 'u_guest')).toBe(false); // 다른 사람 카드 클릭 불가
    expect(canEditMember(members, 'u_host', 'ai_guest')).toBe(true); // 호스트는 AI 게스트를 꾸밀 수 있다
    expect(canEditMember(members, 'u_guest', 'ai_guest')).toBe(false); // 손님은 AI 게스트를 꾸밀 수 없다
    expect(canEditMember(members, 'ai_guest', 'ai_guest')).toBe(true); // AI 게스트 본인
    expect(canEditMember(members, 'u_host', '없는멤버')).toBe(false);
  });

  it('호스트는 AI 게스트의 이름(공백 포함)·아바타·링을 바꿀 수 있고, 다른 사람 행은 리듀서가 거부한다', () => {
    let state = liveState();
    state = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'ai_guest',
      patch: { name: '키클 AI', avatarUri: 'data:image/jpeg;base64,AAAA', avatarRing: 'coral' },
    });
    const ai = state.members.find((m) => m.id === 'ai_guest');
    expect(ai?.name).toBe('키클 AI');
    expect(ai?.avatarUri).toBe('data:image/jpeg;base64,AAAA');
    expect(ai?.avatarRing).toBe('coral');

    // 공백이 있는 기본 이름 'AI 게스트'도 그대로 저장 가능
    state = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'ai_guest',
      patch: { name: 'AI 게스트' },
    });
    expect(state.members.find((m) => m.id === 'ai_guest')?.name).toBe('AI 게스트');

    // 다른 사람(사람 참여자) 행은 호스트라도 리듀서가 거부
    state = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: 'u_guest',
      patch: { name: '멋대로' },
    });
    expect(state.members.find((m) => m.id === 'u_guest')?.name).toBe('참여자');
  });

  it('손님은 AI 게스트 행을 바꿀 수 없다 (호스트만 허용)', () => {
    const state = roomReducer(liveState(), {
      type: 'UPDATE_PROFILE',
      memberId: 'u_guest',
      patch: { name: '참여자' },
    });
    const asGuest = roomReducer(
      { ...state, meId: 'u_guest' },
      { type: 'UPDATE_PROFILE', memberId: 'ai_guest', patch: { name: '손님이 바꿈' } },
    );
    expect(asGuest.members.find((m) => m.id === 'ai_guest')?.name).toBe('AI 게스트');
  });

  it('mapLiveMember는 DB의 avatar_url·avatar_ring을 반영하고, 잘못된 링은 무시한다', () => {
    const row: LiveMemberRow = {
      id: '55555555-5555-4555-8555-555555555555',
      room_id: '22222222-2222-4222-8222-222222222222',
      user_id: '66666666-6666-4666-8666-666666666666',
      role: 'ai',
      ai_kind: 'dialogue',
      display_name: '키클',
      avatar_url: 'data:image/jpeg;base64,AAAA',
      avatar_ring: 'coral',
      external: true,
    };
    const member = mapLiveMember(row);
    expect(member.kind).toBe('dialogue_ai');
    expect(member.avatarUri).toBe('data:image/jpeg;base64,AAAA');
    expect(member.avatarRing).toBe('coral');
    expect(mapLiveMember({ ...row, avatar_ring: 'rainbow' }).avatarRing).toBeUndefined();
    expect(mapLiveMember({ ...row, avatar_url: null, avatar_ring: null }).avatarUri).toBeUndefined();
  });
});

describe('배경화면 DB 저장·복원 (rooms.background)', () => {
  const baseRow: LiveRoomRow = {
    id: 'room-bg-1',
    owner_id: 'owner-1',
    title: 'Ki-Meetup',
    room_created_at: '2026-12-20T06:00:00.000Z',
    share_code: 'kiwi-live',
    background: {
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      fontId: 'jua',
      brightness: 0.9,
      overlay: 0.2,
    },
  };

  it('mapLiveRoom 은 DB의 custom 배경 사진·폰트·밝기·오버레이를 복원한다', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z')).room;
    const room = mapLiveRoom(baseRow, base, 'kiwi-live', 'normal');
    expect(room.background.source).toBe('custom');
    expect(room.background.customUri).toBe('data:image/jpeg;base64,AAAA');
    expect(room.background.fontId).toBe('jua');
    expect(room.background.brightness).toBe(0.9);
    expect(room.background.overlay).toBe(0.2);
    // 글씨 크기는 DB에 없으므로 fallback(로컬) 유지
    expect(room.background.fontSize).toBe(base.background.fontSize);
  });

  it('HYDRATE_LIVE(새로고침)와 SYNC_ROOM_ROW(다른 기기 변경)로 배경 사진이 유지·동기화된다', () => {
    const base = initRoomState(Date.parse('2026-12-20T07:00:00.000Z'));
    const liveRoom = mapLiveRoom(baseRow, base.room, 'kiwi-live', base.room.replyLength);
    let state = roomReducer(base, {
      type: 'HYDRATE_LIVE',
      room: liveRoom,
      members: [],
      messages: [],
      meId: 'm1',
    });
    expect(state.room.background.source).toBe('custom');
    expect(state.room.background.customUri).toBe('data:image/jpeg;base64,AAAA');

    // ↻ 가벼운 새로고침(refreshSnapshot → HYDRATE_LIVE)을 다시 받아도 DB의 배경 사진이 그대로 복원된다
    state = roomReducer(state, {
      type: 'HYDRATE_LIVE',
      room: mapLiveRoom(baseRow, base.room, 'kiwi-live', base.room.replyLength),
      members: [],
      messages: [],
      meId: 'm1',
    });
    expect(state.room.background.source).toBe('custom');
    expect(state.room.background.customUri).toBe('data:image/jpeg;base64,AAAA');
    expect(state.room.background.fontId).toBe('jua');

    // 다른 참여자가 바꾸거나 기본 배경으로 되돌리면 SYNC_ROOM_ROW 가 그 행을 반영한다
    const defaultRow: LiveRoomRow = {
      ...baseRow,
      background: { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 },
    };
    state = roomReducer(state, { type: 'SYNC_ROOM_ROW', row: defaultRow, code: 'kiwi-live' });
    expect(state.room.background.source).toBe('default');
    expect(state.room.background.customUri).toBeUndefined();
    expect(state.room.background.fontId).toBe('noto');
  });
});
