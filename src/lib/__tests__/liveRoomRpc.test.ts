/**
 * 라이브 연결(connectLiveRoom) — 멤버 프로필 DB 저장 경로 검증
 *  - supabase-js를 가짜 클라이언트로 바꿔 update_member_profile RPC 호출·재조회·거부 케이스를 확인한다.
 *  - 아바타·테두리 링·이름이 RPC jsonb 패치(display_name · avatar_url · avatar_ring)로 전달되는지 검증
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => {
  const state = {
    rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
    memberRows: [] as Record<string, unknown>[],
    messageRows: [] as Record<string, unknown>[],
    insertCalls: [] as Record<string, unknown>[],
    failInsert: false,
    failSnapshot: false,
    /** 내보내기(kick) 테스트 — RPC 실패 모드 */
    failKick: false,
    /** true 면 room_members 재조회를 releaseMembers() 가 불릴 때까지 붙잡아 둔다(백그라운드 재조회 검증) */
    deferMembers: false,
    /** 배경 저장 RPC(update_room_background) 실패 모드 */
    failBackground: false,
    /** room-files Storage mock 기록 */
    storageUploads: [] as { bucket: string; path: string; contentType?: string; size?: number }[],
    storageSigned: [] as { bucket: string; path: string; expiresIn: number }[],
    storageRemoved: [] as string[][],
    failStorageUpload: false,
    releaseMembers: null as null | (() => void),
  };

  type QueryResult = { data: unknown; error: { message?: string } | null };
  function makeQuery(resolver: () => QueryResult | Promise<QueryResult>) {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.order = () => q;
    q.limit = () => q;
    q.single = () => Promise.resolve(resolver());
    q.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(resolver()).then(onFulfilled, onRejected);
    return q;
  }

  function membersResult(): QueryResult {
    return { data: state.memberRows.map((r) => ({ ...r })), error: null };
  }

  /** 내보내기 후 백그라운드 멤버 재조회를 일부러 지연시킨다 */
  const deferredMembersResult = (): Promise<QueryResult> =>
    new Promise<QueryResult>((resolve) => {
      state.releaseMembers = () => {
        state.deferMembers = false;
        state.releaseMembers = null;
        resolve(membersResult());
      };
    });

  const roomRow = {
    id: 'room-uuid-1',
    owner_id: 'uid-1',
    title: 'Ki-Meetup',
    room_created_at: '2026-12-20T07:00:00.000Z',
    share_code: 'test-room',
    background: { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 } as Record<string, unknown>,
  };

  const client = {
    auth: {
      getSession: () =>
        Promise.resolve({
          data: {
            session: {
              access_token: 'anon-token',
              user: { id: 'uid-1' },
            },
          },
        }),
    },
    rpc: (name: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ name, args });
      if (name === 'join_shared_room') return Promise.resolve({ data: roomRow.id, error: null });
      if (name === 'update_member_profile') {
        const p = (args.p_patch ?? {}) as Record<string, unknown>;
        const row = state.memberRows.find((r) => r.id === args.p_member_id);
        if (row) {
          if ('display_name' in p) row.display_name = p.display_name;
          if ('avatar_url' in p) row.avatar_url = p.avatar_url;
          if ('avatar_ring' in p) row.avatar_ring = p.avatar_ring;
        }
        return Promise.resolve({ data: true, error: null });
      }
      if (name === 'kick_room_member') {
        if (state.failKick) return Promise.resolve({ data: null, error: { message: 'NOT_ROOM_OWNER' } });
        state.memberRows = state.memberRows.filter((r) => r.id !== args.p_member_id);
        return Promise.resolve({ data: true, error: null });
      }
      if (name === 'update_room_background') {
        if (state.failBackground) return Promise.resolve({ data: null, error: { message: 'NOT_ROOM_OWNER' } });
        roomRow.background = args.p_background as Record<string, unknown>;
        return Promise.resolve({ data: { ...roomRow }, error: null });
      }
      return Promise.resolve({ data: null, error: { message: 'unexpected rpc' } });
    },
    from: (table: string) => {
      if (state.failSnapshot) {
        return makeQuery(() => ({ data: null, error: { message: 'snapshot failed' } }));
      }
      if (table === 'rooms') return makeQuery(() => ({ data: roomRow, error: null }));
      if (table === 'room_members') {
        return makeQuery(() => (state.deferMembers ? deferredMembersResult() : membersResult()));
      }
      if (table === 'messages') {
        const q = makeQuery(() => ({ data: state.messageRows.map((r) => ({ ...r })), error: null }));
        q.insert = (payload: Record<string, unknown>) => {
          state.insertCalls.push(payload);
          const row = {
            id: 'm-inserted-1',
            room_id: payload.room_id,
            member_id: payload.member_id,
            sender_kind: payload.sender_kind,
            body: payload.body,
            original_lang: payload.original_lang,
            emotion: payload.emotion ?? null,
            mentioned_member_ids: payload.mentioned_member_ids ?? [],
            attachments: payload.attachments ?? [],
            created_at: '2026-12-20T08:10:00.000Z',
          };
          return makeQuery(() =>
            state.failInsert ? { data: null, error: { message: 'insert failed' } } : { data: row, error: null },
          );
        };
        return q;
      }
      return makeQuery(() => ({ data: null, error: null }));
    },
    storage: {
      from: (bucket: string) => ({
        upload: (path: string, data: unknown, opts?: { contentType?: string }) => {
          state.storageUploads.push({
            bucket,
            path,
            contentType: opts?.contentType,
            size: (data as { size?: number } | null)?.size,
          });
          return Promise.resolve(
            state.failStorageUpload
              ? { data: null, error: { message: 'Payload too large' } }
              : { data: { path }, error: null },
          );
        },
        createSignedUrl: (path: string, expiresIn: number) => {
          state.storageSigned.push({ bucket, path, expiresIn });
          return Promise.resolve({
            data: {
              signedUrl: `https://example.supabase.co/storage/v1/object/sign/room-files/${path}?token=sig`,
            },
            error: null,
          });
        },
        remove: (paths: string[]) => {
          state.storageRemoved.push([...paths]);
          return Promise.resolve({ data: [], error: null });
        },
      }),
    },
    realtime: { setAuth: () => Promise.resolve() },
    channel: () => {
      const ch: Record<string, unknown> = {};
      ch.on = () => ch;
      ch.subscribe = (cb: (status: string) => void) => {
        cb('SUBSCRIBED');
        return ch;
      };
      return ch;
    },
    removeChannel: () => Promise.resolve(),
  };

  return { state, client };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mock.client),
}));

import {
  ROOM_FILE_SIGNED_URL_TTL_SEC,
  connectLiveRoom,
  type LiveMemberRow,
  type LiveMessageRow,
  type LiveRoomConnection,
  type LiveRoomRow,
  type LiveSnapshot,
} from '../liveRoom';
import { canEditMember } from '../../state/RoomContext';
import { mapLiveMember } from '../liveRoom';

let conn: LiveRoomConnection | null = null;

afterEach(() => {
  conn?.disconnect();
  conn = null;
  mock.state.rpcCalls.length = 0;
  mock.state.messageRows = [];
  mock.state.insertCalls.length = 0;
  mock.state.failInsert = false;
  mock.state.failSnapshot = false;
  mock.state.failKick = false;
  mock.state.failBackground = false;
  mock.state.deferMembers = false;
  mock.state.releaseMembers = null;
  mock.state.storageUploads.length = 0;
  mock.state.storageSigned.length = 0;
  mock.state.storageRemoved.length = 0;
  mock.state.failStorageUpload = false;
});

async function connectWith(
  onMembers: (rows: LiveMemberRow[]) => void,
  onSnapshot?: (snapshot: LiveSnapshot) => void,
  onMessage?: (row: LiveMessageRow, clientId?: string) => void,
  onRoom?: (row: LiveRoomRow) => void,
) {
  mock.state.memberRows = [
    {
      id: 'a1000000-0000-4000-8000-000000000001',
      room_id: 'room-uuid-1',
      user_id: 'uid-1',
      role: 'human',
      display_name: '호스트',
      avatar_url: null,
      avatar_ring: null,
      is_owner: true,
      external: false,
      joined_at: '2026-12-20T07:00:00.000Z',
    },
    {
      id: 'a1000000-0000-4000-8000-000000000002',
      room_id: 'room-uuid-1',
      user_id: 'ai-user',
      role: 'ai',
      ai_kind: 'dialogue',
      display_name: 'AI 게스트',
      avatar_url: null,
      avatar_ring: null,
      is_owner: false,
      external: true,
      joined_at: '2026-12-20T07:01:00.000Z',
    },
  ];
  const c = await connectLiveRoom({
    url: 'https://example.supabase.co',
    anonKey: 'anon-key',
    code: 'test-room',
    nickname: '',
    callbacks: {
      onSnapshot: onSnapshot ?? (() => undefined),
      onMessage: onMessage ?? (() => undefined),
      onMembers,
      onRoom: onRoom ?? (() => undefined),
      onStatus: () => undefined,
    },
  });
  conn = c;
  return c;
}

describe('라이브 멤버 프로필 저장 RPC (update_member_profile)', () => {
  it('호스트가 AI 게스트의 이름·아바타 data URL·링을 저장하면 jsonb 패치로 전달되고 최신 행이 onMembers로 돌아온다', async () => {
    const onMembers = vi.fn();
    const c = await connectWith(onMembers);
    expect(c).not.toBeNull();

    const ok = await c!.updateMemberProfile('a1000000-0000-4000-8000-000000000002', {
      displayName: '  키클 AI  ',
      avatarUrl: 'data:image/jpeg;base64,AAAA',
      avatarRing: 'coral',
    });
    expect(ok).toBe(true);

    const call = mock.state.rpcCalls.find((x) => x.name === 'update_member_profile');
    expect(call?.args).toEqual({
      p_room_id: 'room-uuid-1',
      p_member_id: 'a1000000-0000-4000-8000-000000000002',
      p_patch: {
        display_name: '키클 AI',
        avatar_url: 'data:image/jpeg;base64,AAAA',
        avatar_ring: 'coral',
      },
    });
    expect(onMembers).toHaveBeenCalledTimes(1);
    const rows = onMembers.mock.calls[0]![0] as LiveMemberRow[];
    const ai = rows.find((r) => r.id === 'a1000000-0000-4000-8000-000000000002')!;
    expect(ai.display_name).toBe('키클 AI');
    expect(ai.avatar_url).toBe('data:image/jpeg;base64,AAAA');
    expect(ai.avatar_ring).toBe('coral');
    // DB 행 → 앱 Member 매핑에도 반영
    const mapped = rows.map(mapLiveMember).find((m) => m.id === ai.id)!;
    expect(mapped.name).toBe('키클 AI');
    expect(mapped.avatarUri).toBe('data:image/jpeg;base64,AAAA');
    expect(mapped.avatarRing).toBe('coral');
  });

  it('아바타·링을 null로 보내면 기본 아바타 복원·링 제거가 DB에 반영된다', async () => {
    const onMembers = vi.fn();
    const c = await connectWith(onMembers);
    await c!.updateMemberProfile('a1000000-0000-4000-8000-000000000002', {
      avatarUrl: 'data:image/jpeg;base64,AAAA',
      avatarRing: 'gold',
    });
    onMembers.mockClear();
    mock.state.rpcCalls.length = 0;

    const ok = await c!.updateMemberProfile('a1000000-0000-4000-8000-000000000002', {
      avatarUrl: null,
      avatarRing: null,
    });
    expect(ok).toBe(true);
    expect(mock.state.rpcCalls[0]?.args.p_patch).toEqual({ avatar_url: null, avatar_ring: null });
    const rows = onMembers.mock.calls[0]![0] as LiveMemberRow[];
    const ai = rows.find((r) => r.id === 'a1000000-0000-4000-8000-000000000002')!;
    expect(ai.avatar_url).toBeNull();
    expect(ai.avatar_ring).toBeNull();
  });

  it('updateDisplayName도 같은 RPC로 내 행의 display_name을 저장한다', async () => {
    const onMembers = vi.fn();
    const c = await connectWith(onMembers);
    const ok = await c!.updateDisplayName('새 호스트 이름');
    expect(ok).toBe(true);
    expect(mock.state.rpcCalls.find((x) => x.name === 'update_member_profile')).toEqual({
      name: 'update_member_profile',
      args: {
        p_room_id: 'room-uuid-1',
        p_member_id: 'a1000000-0000-4000-8000-000000000001',
        p_patch: { display_name: '새 호스트 이름' },
      },
    });
  });

  it('DB에 없는 로컬 데모 멤버 id나 빈 이름은 RPC 없이 거부한다', async () => {
    const c = await connectWith(vi.fn());
    expect(await c!.updateMemberProfile('ai_pickle', { displayName: '루나' })).toBe(false);
    expect(await c!.updateMemberProfile('a1000000-0000-4000-8000-000000000002', { displayName: '   ' })).toBe(false);
    expect(mock.state.rpcCalls.filter((x) => x.name === 'update_member_profile')).toHaveLength(0);
  });
});

describe('호스트 참여자 내보내기 (kick_room_member) — 즉시 반영', () => {
  it('RPC 성공 직후 멤버 재조회를 기다리지 않고 true 를 돌려주고, 최신 목록은 백그라운드로 onMembers 에 반영된다', async () => {
    const onMembers = vi.fn();
    const c = await connectWith(onMembers);
    expect(c).not.toBeNull();

    // 멤버 재조회를 일부러 붙잡아 두고도 kickMember 가 즉시 성공을 돌려주는지 확인
    mock.state.deferMembers = true;
    const t0 = Date.now();
    const ok = await c!.kickMember('a1000000-0000-4000-8000-000000000002');
    expect(ok).toBe(true);
    expect(Date.now() - t0).toBeLessThan(500); // 재조회 완료를 기다리지 않는다
    expect(onMembers).not.toHaveBeenCalled(); // 아직 백그라운드 재조회는 진행 중
    expect(mock.state.rpcCalls.find((x) => x.name === 'kick_room_member')?.args).toEqual({
      p_room_id: 'room-uuid-1',
      p_member_id: 'a1000000-0000-4000-8000-000000000002',
    });

    // 재조회가 끝나면 내보낸 멤버가 빠진 최신 목록이 onMembers 로 온다
    mock.state.releaseMembers?.();
    await vi.waitFor(() => expect(onMembers).toHaveBeenCalledTimes(1));
    const rows = onMembers.mock.calls[0]![0] as LiveMemberRow[];
    expect(rows.some((r) => r.id === 'a1000000-0000-4000-8000-000000000002')).toBe(false);
    expect(rows.some((r) => r.id === 'a1000000-0000-4000-8000-000000000001')).toBe(true);
  });

  it('방장 본인은 내보낼 수 없고, RPC 실패 시 false 를 돌려준다 (호출자가 낙관적 제거를 롤백)', async () => {
    const c = await connectWith(vi.fn());
    expect(await c!.kickMember('a1000000-0000-4000-8000-000000000001')).toBe(false); // 자기 자신(방장)
    expect(mock.state.rpcCalls.filter((x) => x.name === 'kick_room_member')).toHaveLength(0);

    mock.state.failKick = true;
    expect(await c!.kickMember('a1000000-0000-4000-8000-000000000002')).toBe(false);
    // 실패 시에는 DB 목록이 그대로다
    expect(mock.state.memberRows).toHaveLength(2);
  });
});

describe('편집 권한 판정은 라이브 멤버 매핑과도 일치한다', () => {
  it('호스트는 사람 참여자 다른 카드·AI 게스트 카드를 구분한다', () => {
    const rows: LiveMemberRow[] = [
      { id: 'a0000000-0000-4000-8000-000000000001', room_id: 'r', user_id: 'u1', role: 'human', display_name: '호스트', is_owner: true },
      { id: 'a0000000-0000-4000-8000-000000000002', room_id: 'r', user_id: 'u2', role: 'human', display_name: '참여자', is_owner: false },
      { id: 'a0000000-0000-4000-8000-000000000003', room_id: 'r', user_id: 'u3', role: 'ai', ai_kind: 'dialogue', display_name: 'AI 게스트', external: true },
    ];
    const members = rows.map(mapLiveMember);
    const hostId = rows[0]!.id;
    expect(canEditMember(members, hostId, rows[0]!.id)).toBe(true);
    expect(canEditMember(members, hostId, rows[1]!.id)).toBe(false);
    expect(canEditMember(members, hostId, rows[2]!.id)).toBe(true);
    expect(canEditMember(members, rows[1]!.id, rows[2]!.id)).toBe(false);
  });
});

describe('낙관적 전송 — sendMessage insert 응답에 clientId 전달', () => {
  it('insert 성공 시 실제 DB 행과 함께 clientId 를 onMessage 로 돌려준다', async () => {
    const onMessage = vi.fn();
    const c = await connectWith(vi.fn(), undefined, onMessage);
    expect(c).not.toBeNull();
    const ok = await c!.sendMessage({
      body: '바로 뜨는 말풍선',
      locale: 'ko',
      mentionedMemberIds: [],
      clientId: 'client_abc',
    });
    expect(ok).toBe(true);
    expect(mock.state.insertCalls[0]).toMatchObject({
      room_id: 'room-uuid-1',
      member_id: 'a1000000-0000-4000-8000-000000000001',
      sender_kind: 'human',
      body: '바로 뜨는 말풍선',
      original_lang: 'ko',
    });
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm-inserted-1', body: '바로 뜨는 말풍선' }),
      'client_abc',
    );
  });

  it('insert 실패 시 false 를 반환하고 onMessage 를 부르지 않는다 (호출자는 낙관적 메시지를 롤백)', async () => {
    const onMessage = vi.fn();
    const c = await connectWith(vi.fn(), undefined, onMessage);
    mock.state.failInsert = true;
    const ok = await c!.sendMessage({ body: '실패할 메시지', locale: 'ko', clientId: 'client_fail' });
    expect(ok).toBe(false);
    expect(onMessage).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 동영상·파일 업로드 — room-files Storage 버킷
// ---------------------------------------------------------------------------

describe('동영상·파일 업로드 (room-files Storage)', () => {
  it('uploadRoomFile 은 room-files/{room_id}/{uuid}/{filename} 로 업로드하고 서명 URL을 돌려준다', async () => {
    const c = await connectWith(vi.fn());
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' });
    const res = await c!.uploadRoomFile({ data: blob, fileName: 'my video.mp4', mimeType: 'video/mp4' });
    expect(res).not.toBeNull();

    const parts = res!.storagePath.split('/');
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe('room-uuid-1');
    expect(parts[1]).toMatch(/^[0-9a-f-]{8,}$/i);
    expect(parts[2]).toBe('my_video.mp4');

    expect(mock.state.storageUploads).toHaveLength(1);
    expect(mock.state.storageUploads[0]).toMatchObject({
      bucket: 'room-files',
      path: res!.storagePath,
      contentType: 'video/mp4',
      size: 4,
    });
    expect(mock.state.storageSigned).toHaveLength(1);
    expect(mock.state.storageSigned[0]).toMatchObject({
      bucket: 'room-files',
      path: res!.storagePath,
      expiresIn: ROOM_FILE_SIGNED_URL_TTL_SEC,
    });
    expect(res!.signedUrl).toContain(`/sign/room-files/${res!.storagePath}?token=sig`);
  });

  it('한글 파일명은 Storage 키가 ASCII 로 바뀌어 업로드된다 (Invalid key 방지 — 원본 이름은 attachment.name 에 유지)', async () => {
    const c = await connectWith(vi.fn());
    const res = await c!.uploadRoomFile({
      data: new Blob([new Uint8Array([1])], { type: 'text/plain' }),
      fileName: '회의 메모.txt',
      mimeType: 'text/plain',
    });
    expect(res).not.toBeNull();
    expect(res!.storagePath).toMatch(/^room-uuid-1\/[0-9a-f-]{8,}\/file\.txt$/i);
  });

  it('업로드가 실패(413 등)하면 null 을 돌려주고 서명 URL을 발급하지 않는다', async () => {
    const c = await connectWith(vi.fn());
    mock.state.failStorageUpload = true;
    const res = await c!.uploadRoomFile({
      data: new Blob(['x'], { type: 'application/octet-stream' }),
      fileName: 'big.zip',
      mimeType: 'application/zip',
    });
    expect(res).toBeNull();
    expect(mock.state.storageSigned).toHaveLength(0);
  });

  it('resolveAttachmentUrl 은 저장 경로로 새 서명 URL을 발급하고, 빈 경로는 null 이다', async () => {
    const c = await connectWith(vi.fn());
    const url = await c!.resolveAttachmentUrl('room-uuid-1/uuid-1/clip.webm');
    expect(url).toBe(
      'https://example.supabase.co/storage/v1/object/sign/room-files/room-uuid-1/uuid-1/clip.webm?token=sig',
    );
    expect(mock.state.storageSigned[0]).toMatchObject({
      bucket: 'room-files',
      path: 'room-uuid-1/uuid-1/clip.webm',
      expiresIn: ROOM_FILE_SIGNED_URL_TTL_SEC,
    });
    expect(await c!.resolveAttachmentUrl('')).toBeNull();
  });

  it('deleteRoomFile 은 room-files 에서 객체를 지운다 (메시지 저장 실패 시 고아 객체 정리)', async () => {
    const c = await connectWith(vi.fn());
    expect(await c!.deleteRoomFile('room-uuid-1/uuid-1/clip.mp4')).toBe(true);
    expect(mock.state.storageRemoved).toEqual([['room-uuid-1/uuid-1/clip.mp4']]);
  });

  it('sendMessage 첨부 저장은 blob: URI·localFile 을 제거하고 storagePath 와 서명 URL만 DB에 넣는다', async () => {
    const c = await connectWith(vi.fn());
    const ok = await c!.sendMessage({
      body: '🎬 clip.mp4',
      locale: 'ko',
      clientId: 'client_v1',
      attachments: [
        {
          id: 'att_1',
          kind: 'video',
          name: 'clip.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 2048,
          uri: 'blob:http://localhost/abc',
          storagePath: 'room-uuid-1/uuid-1/clip.mp4',
          localFile: new Blob(['x'], { type: 'video/mp4' }),
        },
      ],
    });
    expect(ok).toBe(true);
    const saved = mock.state.insertCalls[0]!.attachments as Record<string, unknown>[];
    expect(saved).toEqual([
      {
        id: 'att_1',
        kind: 'video',
        name: 'clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 2048,
        storagePath: 'room-uuid-1/uuid-1/clip.mp4',
      },
    ]);
    // blob: URI · localFile 은 DB JSON 에 절대 들어가지 않는다
    expect(JSON.stringify(saved)).not.toContain('blob:');
    expect(JSON.stringify(saved)).not.toContain('localFile');
  });

  it('업로드된 첨부의 서명 URL과 storagePath 는 그대로 DB에 저장된다', async () => {
    const c = await connectWith(vi.fn());
    const signed = 'https://example.supabase.co/storage/v1/object/sign/room-files/room-uuid-1/uuid-1/clip.mp4?token=sig';
    await c!.sendMessage({
      body: '🎬 clip.mp4',
      locale: 'ko',
      attachments: [
        {
          id: 'att_2',
          kind: 'video',
          name: 'clip.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 2048,
          uri: signed,
          storagePath: 'room-uuid-1/uuid-1/clip.mp4',
        },
      ],
    });
    expect(mock.state.insertCalls[0]!.attachments).toEqual([
      {
        id: 'att_2',
        kind: 'video',
        name: 'clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 2048,
        uri: signed,
        storagePath: 'room-uuid-1/uuid-1/clip.mp4',
      },
    ]);
  });
});

// ---------------------------------------------------------------------------
// 가벼운 인앱 새로고침 — refreshSnapshot (페이지 reload 없이 스냅샷만 재조회)
// ---------------------------------------------------------------------------

describe('가벼운 인앱 새로고침 (refreshSnapshot)', () => {
  it('rooms · room_members · messages 최신 스냅샷을 다시 읽어 onSnapshot으로 반영하고 true를 반환한다', async () => {
    const onSnapshot = vi.fn();
    const c = await connectWith(vi.fn(), onSnapshot);
    expect(c).not.toBeNull();
    expect(onSnapshot).toHaveBeenCalledTimes(1); // 초기 연결 스냅샷

    // 다른 기기에서 생긴 변경: 새 메시지 · AI 이름 변경 · 새 참여자 합류
    mock.state.messageRows = [
      {
        id: 'm-new-1',
        room_id: 'room-uuid-1',
        member_id: 'a1000000-0000-4000-8000-000000000002',
        sender_kind: 'dialogue_ai',
        body: '다른 기기에서 보낸 새 메시지',
        original_lang: 'ko',
        created_at: '2026-12-20T08:00:00.000Z',
      },
      {
        id: 'm-new-2',
        room_id: 'room-uuid-1',
        member_id: 'a1000000-0000-4000-8000-000000000001',
        sender_kind: 'human',
        body: '두 번째 새 메시지',
        original_lang: 'ko',
        created_at: '2026-12-20T08:01:00.000Z',
      },
    ];
    mock.state.memberRows[1]!.display_name = '이름 바뀐 AI';
    mock.state.memberRows.push({
      id: 'a1000000-0000-4000-8000-000000000003',
      room_id: 'room-uuid-1',
      user_id: 'uid-2',
      role: 'human',
      display_name: '새 참여자',
      is_owner: false,
      joined_at: '2026-12-20T08:02:00.000Z',
    });

    const t0 = Date.now();
    const ok = await c!.refreshSnapshot();
    const elapsed = Date.now() - t0;
    expect(ok).toBe(true);
    expect(elapsed).toBeLessThan(1000); // 로컬 목이지만 reload 없이 즉시 완료
    expect(onSnapshot).toHaveBeenCalledTimes(2);

    const fresh = onSnapshot.mock.calls[1]![0] as LiveSnapshot;
    expect(fresh.meMemberId).toBe('a1000000-0000-4000-8000-000000000001');
    expect(fresh.meUserId).toBe('uid-1');
    expect(fresh.room.id).toBe('room-uuid-1');
    expect(fresh.messages.map((m) => m.body)).toEqual([
      '다른 기기에서 보낸 새 메시지',
      '두 번째 새 메시지',
    ]);
    expect(fresh.members).toHaveLength(3);
    expect(fresh.members.find((m) => m.id === 'a1000000-0000-4000-8000-000000000002')?.display_name).toBe(
      '이름 바뀐 AI',
    );
    expect(fresh.members.some((m) => m.display_name === '새 참여자')).toBe(true);
  });

  it('스냅샷 재조회가 실패하면 false를 반환하고 onSnapshot을 호출하지 않는다', async () => {
    const onSnapshot = vi.fn();
    const c = await connectWith(vi.fn(), onSnapshot);
    expect(onSnapshot).toHaveBeenCalledTimes(1);

    mock.state.failSnapshot = true;
    expect(await c!.refreshSnapshot()).toBe(false);
    expect(onSnapshot).toHaveBeenCalledTimes(1);

    // 실패는 일시적 — 다음 조회가 성공하면 다시 반영된다
    mock.state.failSnapshot = false;
    expect(await c!.refreshSnapshot()).toBe(true);
    expect(onSnapshot).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// 배경화면 DB 저장 — update_room_background RPC
// ---------------------------------------------------------------------------

describe('합방 배경화면 저장 (update_room_background)', () => {
  it('배경 사진·폰트·밝기·오버레이를 RPC로 저장하고, fontSize 는 보내지 않으며, 갱신된 rooms 행을 onRoom으로 반환한다', async () => {
    const onRoom = vi.fn();
    const c = await connectWith(vi.fn(), undefined, undefined, onRoom);
    expect(c).not.toBeNull();

    const ok = await c!.updateRoomBackground({
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      brightness: 0.9,
      overlay: 0.2,
      fontId: 'jua',
      fontSize: 'level3',
    });
    expect(ok).toBe(true);

    const call = mock.state.rpcCalls.find((x) => x.name === 'update_room_background');
    expect(call?.args).toEqual({
      p_room_id: 'room-uuid-1',
      p_background: {
        source: 'custom',
        customUri: 'data:image/jpeg;base64,AAAA',
        brightness: 0.9,
        overlay: 0.2,
        fontId: 'jua',
      },
    });
    // fontSize 는 기기별 설정이라 DB로 보내지 않는다
    expect('fontSize' in (call?.args.p_background as Record<string, unknown>)).toBe(false);
    expect(onRoom).toHaveBeenCalledTimes(1);
    const row = onRoom.mock.calls[0]![0] as LiveRoomRow;
    expect(row.id).toBe('room-uuid-1');
    expect(row.background).toMatchObject({ source: 'custom', customUri: 'data:image/jpeg;base64,AAAA', fontId: 'jua' });
  });

  it('기본 배경으로 복원하면 customUri 없이 default·폰트만 저장한다', async () => {
    const onRoom = vi.fn();
    const c = await connectWith(vi.fn(), undefined, undefined, onRoom);
    const ok = await c!.updateRoomBackground({
      source: 'default',
      customUri: undefined,
      brightness: 1,
      overlay: 0,
      fontId: 'noto',
      fontSize: 'level2',
    });
    expect(ok).toBe(true);
    expect(mock.state.rpcCalls.find((x) => x.name === 'update_room_background')?.args.p_background).toEqual({
      source: 'default',
      brightness: 1,
      overlay: 0,
      fontId: 'noto',
    });
    const row = onRoom.mock.calls[0]![0] as LiveRoomRow;
    expect(row.background).toEqual({ source: 'default', brightness: 1, overlay: 0, fontId: 'noto' });
  });

  it('저장 불가 URI(blob:·file://·200,000자 초과 data URL)는 RPC 없이 false 를 돌려준다', async () => {
    const c = await connectWith(vi.fn());
    const baseBg = { source: 'custom' as const, brightness: 1, overlay: 0, fontId: 'noto' as const, fontSize: 'level1' as const };
    expect(await c!.updateRoomBackground({ ...baseBg, customUri: 'blob:https://dohini-lab.github.io/abc' })).toBe(false);
    expect(await c!.updateRoomBackground({ ...baseBg, customUri: 'file:///photo.jpg' })).toBe(false);
    expect(
      await c!.updateRoomBackground({
        ...baseBg,
        customUri: `data:image/jpeg;base64,${'A'.repeat(210_000)}`,
      }),
    ).toBe(false);
    expect(mock.state.rpcCalls.filter((x) => x.name === 'update_room_background')).toHaveLength(0);
  });

  it('RPC가 거부(호스트 아님·오류)하면 false 를 돌려주고 onRoom 을 부르지 않는다 (호출자가 롤백)', async () => {
    const onRoom = vi.fn();
    const c = await connectWith(vi.fn(), undefined, undefined, onRoom);
    mock.state.failBackground = true;
    const ok = await c!.updateRoomBackground({
      source: 'default',
      brightness: 1,
      overlay: 0,
      fontId: 'jua',
      fontSize: 'level1',
    });
    expect(ok).toBe(false);
    expect(onRoom).not.toHaveBeenCalled();
  });
});
