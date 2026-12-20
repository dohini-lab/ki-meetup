// @vitest-environment happy-dom
/**
 * RoomContext 배경 저장·동기화 통합 검증 (라이브 연결을 가짜로 대체)
 *  - 호스트가 바꾼 배경(사진·폰트)이 update_room_background 로 DB에 저장되고
 *  - ↻ 새로고침(refreshSnapshot → HYDRATE_LIVE) 후에도 DB에서 복원되며
 *  - 방 안 다른 참여자에게는 Realtime onRoom 으로 전파되고(내 화면은 이전 행에 덮이지 않음)
 *  - 저장 실패 시 서버 배경으로 롤백, 참여자(비호스트)·글씨 크기 변경은 DB에 쓰지 않는다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

type FakeOpts = {
  code: string;
  callbacks: {
    onSnapshot: (snap: Record<string, unknown>) => void;
    onRoom: (row: Record<string, unknown>) => void;
  };
};

const mock = vi.hoisted(() => ({
  opts: null as null | FakeOpts,
  roomRow: {
    id: 'room-1111',
    owner_id: 'uid-owner',
    title: 'Ki-Meetup',
    room_created_at: '2026-12-20T07:00:00.000Z',
    plan: 'free',
    share_code: 'tmp-bg-test',
    room_language: 'auto',
    translate_enabled: false,
    background: { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 } as Record<string, unknown>,
  },
  members: [
    {
      id: 'm-owner',
      room_id: 'room-1111',
      user_id: 'uid-owner',
      role: 'human',
      display_name: '호스트',
      is_owner: true,
      external: false,
      joined_at: '2026-12-20T07:00:00.000Z',
    },
    {
      id: 'm-guest',
      room_id: 'room-1111',
      user_id: 'uid-guest',
      role: 'human',
      display_name: '참여자',
      is_owner: false,
      external: false,
      joined_at: '2026-12-20T07:01:00.000Z',
    },
  ],
  meUserId: 'uid-owner',
  meMemberId: 'm-owner',
  updateRoomBackgroundCalls: [] as Record<string, unknown>[],
  /** 'ok' = RPC 성공 · 'fail' = RPC 실패 · 'defer' = resolveBackground() 까지 지연 */
  mode: 'ok' as 'ok' | 'fail' | 'defer',
  release: null as null | (() => void),
}));

vi.mock('../../lib/liveRoom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/liveRoom')>();
  return {
    ...actual,
    connectLiveRoom: vi.fn(async (opts: FakeOpts) => {
      mock.opts = opts;
      opts.callbacks.onSnapshot({
        room: { ...mock.roomRow },
        members: mock.members,
        messages: [],
        meUserId: mock.meUserId,
        meMemberId: mock.meMemberId,
      });
      return {
        roomId: mock.roomRow.id,
        code: opts.code,
        meMemberId: mock.meMemberId,
        sendMessage: vi.fn(async () => true),
        updateDisplayName: vi.fn(async () => true),
        updateMemberProfile: vi.fn(async () => true),
        updateRoomTitle: vi.fn(async () => true),
        updateRoomBackground: vi.fn(async (background: Parameters<typeof actual.toPersistableBackground>[0]) => {
          const payload = actual.toPersistableBackground(background);
          mock.updateRoomBackgroundCalls.push({ background, payload });
          if (!payload) return false;
          if (mock.mode === 'fail') return false;
          if (mock.mode === 'defer') {
            await new Promise<void>((resolve) => {
              mock.release = resolve;
            });
          }
          mock.roomRow.background = payload as unknown as Record<string, unknown>;
          opts.callbacks.onRoom({ ...mock.roomRow });
          return true;
        }),
        kickMember: vi.fn(async () => true),
        refreshSnapshot: vi.fn(async () => {
          opts.callbacks.onSnapshot({
            room: { ...mock.roomRow },
            members: mock.members,
            messages: [],
            meUserId: mock.meUserId,
            meMemberId: mock.meMemberId,
          });
          return true;
        }),
        disconnect: vi.fn(),
      };
    }),
  };
});

import { I18nProvider } from '../../i18n';
import { RoomProvider, useRoom } from '../RoomContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;
let originalNodeEnv: string | undefined;

function Probe() {
  const { room, setBackground, refreshLive } = useRoom();
  return (
    <div>
      <span data-testid="bg_json">{JSON.stringify(room.background)}</span>
      <button data-testid="set_jua" onClick={() => setBackground({ fontId: 'jua' })}>
        jua
      </button>
      <button
        data-testid="set_photo"
        onClick={() =>
          setBackground({ source: 'custom', customUri: 'data:image/jpeg;base64,AAAA', fontId: 'jua' })
        }
      >
        photo
      </button>
      <button data-testid="set_size" onClick={() => setBackground({ fontSize: 'level4' })}>
        size
      </button>
      <button data-testid="refresh" onClick={() => void refreshLive()}>
        refresh
      </button>
    </div>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function bg(): Record<string, unknown> {
  return JSON.parse(document.querySelector('[data-testid="bg_json"]')!.textContent || '{}') as Record<string, unknown>;
}

function click(id: string): void {
  act(() => {
    document.querySelector(`[data-testid="${id}"]`)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function mountLive(user: 'owner' | 'guest' = 'owner'): Promise<void> {
  mock.roomRow.background = { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 };
  mock.meUserId = user === 'owner' ? 'uid-owner' : 'uid-guest';
  mock.meMemberId = user === 'owner' ? 'm-owner' : 'm-guest';
  mock.updateRoomBackgroundCalls.length = 0;
  mock.mode = 'ok';
  mock.release = null;
  originalNodeEnv = process.env.NODE_ENV;
  // detectLiveBoot 는 NODE_ENV==='test' 면 데모로 부팅하므로 이 테스트에서만 라이브 부팅으로 속인다
  process.env.NODE_ENV = 'production';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <I18nProvider initialLocale="ko">
        <RoomProvider>
          <Probe />
        </RoomProvider>
      </I18nProvider>,
    );
  });
  await settle();
  await settle();
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
  process.env.NODE_ENV = originalNodeEnv;
});

describe('배경화면 DB 저장·새로고침 복원·실시간 동기화 (RoomContext)', () => {
  it('호스트가 배경 사진·폰트를 바꾸면 RPC로 저장되고, ↻ 새로고침(HYDRATE_LIVE) 후에도 DB에서 복원된다', async () => {
    await mountLive('owner');
    expect(bg().source).toBe('default');

    click('set_photo');
    await settle();
    expect(mock.updateRoomBackgroundCalls).toHaveLength(1);
    expect(mock.updateRoomBackgroundCalls[0]!.payload).toEqual({
      source: 'custom',
      customUri: 'data:image/jpeg;base64,AAAA',
      brightness: 1,
      overlay: 0,
      fontId: 'jua',
    });
    expect(mock.roomRow.background).toMatchObject({ source: 'custom', customUri: 'data:image/jpeg;base64,AAAA' });
    expect(bg()).toMatchObject({ source: 'custom', customUri: 'data:image/jpeg;base64,AAAA', fontId: 'jua' });

    // ↻ 새로고침 — 페이지 reload 없이 DB 스냅샷을 다시 읽는다 (기존 버그: 여기서 기본 배경으로 초기화됐음)
    click('refresh');
    await settle();
    expect(bg().source).toBe('custom');
    expect(bg().customUri).toBe('data:image/jpeg;base64,AAAA');
    expect(bg().fontId).toBe('jua');
  });

  it('다른 참여자(호스트 아님)가 배경을 바꾸면 DB RPC를 부르지 않고 로컬 미리보기만 바꾼다', async () => {
    await mountLive('guest');
    click('set_jua');
    await settle();
    expect(mock.updateRoomBackgroundCalls).toHaveLength(0);
    expect(bg().fontId).toBe('jua'); // 로컬 미리보기는 반영
  });

  it('글씨 크기(fontSize)만 바꿀 때는 DB에 저장하지 않는다 (기기별 설정)', async () => {
    await mountLive('owner');
    click('set_size');
    await settle();
    expect(mock.updateRoomBackgroundCalls).toHaveLength(0);
    expect(bg().fontSize).toBe('level4');
  });

  it('저장이 끝나기 전에 도착한 이전 rooms 행(Realtime)이 최신 배경을 덮어쓰지 않는다', async () => {
    await mountLive('owner');
    mock.mode = 'defer';
    click('set_jua');
    await settle();
    expect(bg().fontId).toBe('jua'); // 낙관적 반영
    expect(mock.updateRoomBackgroundCalls).toHaveLength(1);

    // 저장이 끝나기 전에 이전 배경(noto)의 rooms UPDATE 가 도착해도 화면은 최신(jua) 유지
    act(() => {
      mock.opts!.callbacks.onRoom({
        ...mock.roomRow,
        background: { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 },
      });
    });
    await settle();
    expect(bg().fontId).toBe('jua');

    // 저장 요청이 성공하면 서버 행(jua)이 반영되고 pending 이 해제된다
    act(() => {
      mock.release?.();
    });
    await settle();
    expect(mock.roomRow.background).toMatchObject({ fontId: 'jua' });
    expect(bg().fontId).toBe('jua');

    // 이후 다른 참여자/다른 기기의 변경(Realtime onRoom)은 그대로 반영된다
    act(() => {
      mock.opts!.callbacks.onRoom({
        ...mock.roomRow,
        background: { source: 'default', fontId: 'montserrat', brightness: 1, overlay: 0 },
      });
    });
    await settle();
    expect(bg().fontId).toBe('montserrat');
  });

  it('RPC 저장이 실패하면 낙관적으로 바꿨던 배경을 마지막 DB 배경으로 롤백한다', async () => {
    await mountLive('owner');
    mock.mode = 'fail';
    click('set_photo');
    await settle();
    expect(mock.updateRoomBackgroundCalls).toHaveLength(1);
    expect(bg().source).toBe('default');
    expect(bg().fontId).toBe('noto');
    expect(bg().customUri).toBeUndefined();
  });
});
