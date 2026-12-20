// @vitest-environment happy-dom
/**
 * RoomContext 동영상·파일 업로드 통합 검증 (라이브 연결을 가짜로 대체)
 *  - 동영상 첨부(localFile + blob: 미리보기)를 보내면 낙관적 말풍선이 바로 뜨고(로컬 미리보기),
 *  - Supabase Storage room-files 업로드(room_id/{uuid}/{filename}) 후 서명 URL·storagePath 로 메시지를 저장하며,
 *  - 업로드 실패·메시지 저장 실패 시 고아 객체를 정리하고 낙관적 말풍선을 롤백한다.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

type FakeOpts = {
  code: string;
  callbacks: {
    onSnapshot: (snap: Record<string, unknown>) => void;
    onMessage: (row: Record<string, unknown>, clientId?: string) => void;
  };
};

const mock = vi.hoisted(() => ({
  opts: null as null | FakeOpts,
  roomRow: {
    id: 'room-live-1',
    owner_id: 'uid-owner',
    title: 'Ki-Meetup',
    room_created_at: '2026-12-20T07:00:00.000Z',
    plan: 'free',
    share_code: 'tmp-attach-test',
    room_language: 'auto',
    translate_enabled: false,
    background: { source: 'default', fontId: 'noto', brightness: 1, overlay: 0 } as Record<string, unknown>,
  },
  members: [
    {
      id: 'm-owner',
      room_id: 'room-live-1',
      user_id: 'uid-owner',
      role: 'human',
      display_name: '호스트',
      is_owner: true,
      external: false,
      joined_at: '2026-12-20T07:00:00.000Z',
    },
  ],
  meUserId: 'uid-owner',
  meMemberId: 'm-owner',
  uploadCalls: [] as { fileName: string; mimeType?: string; size?: number }[],
  sendCalls: [] as Record<string, unknown>[],
  deleteCalls: [] as string[],
  resolveCalls: [] as string[],
  /** 'ok' | 'uploadFail' | 'sendFail' */
  mode: 'ok' as 'ok' | 'uploadFail' | 'sendFail',
  seq: 0,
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
        uploadRoomFile: vi.fn(
          async (input: { data: Blob; fileName: string; mimeType?: string }) => {
            mock.uploadCalls.push({
              fileName: input.fileName,
              mimeType: input.mimeType,
              size: input.data?.size,
            });
            if (mock.mode === 'uploadFail') return null;
            mock.seq += 1;
            const storagePath = `room-live-1/uuid-${mock.seq}/${input.fileName}`;
            return {
              storagePath,
              signedUrl: `https://example.supabase.co/storage/v1/object/sign/room-files/${storagePath}?token=sig`,
            };
          },
        ),
        resolveAttachmentUrl: vi.fn(async (storagePath: string) => {
          mock.resolveCalls.push(storagePath);
          return `https://example.supabase.co/storage/v1/object/sign/room-files/${storagePath}?token=fresh`;
        }),
        deleteRoomFile: vi.fn(async (storagePath: string) => {
          mock.deleteCalls.push(storagePath);
          return true;
        }),
        sendMessage: vi.fn(async (input: Record<string, unknown>) => {
          mock.sendCalls.push(input);
          if (mock.mode === 'sendFail') return false;
          // 실제 liveRoom 처럼 insert 응답 행을 clientId 와 함께 onMessage 로 돌려준다
          opts.callbacks.onMessage(
            {
              id: `db-msg-${mock.sendCalls.length}`,
              room_id: mock.roomRow.id,
              member_id: mock.meMemberId,
              sender_kind: 'human',
              body: input.body,
              original_lang: input.locale,
              emotion: input.emotion ?? null,
              mentioned_member_ids: input.mentionedMemberIds ?? [],
              attachments: input.attachments ?? [],
              created_at: '2026-12-20T08:10:00.000Z',
            },
            input.clientId as string | undefined,
          );
          return true;
        }),
        updateDisplayName: vi.fn(async () => true),
        updateMemberProfile: vi.fn(async () => true),
        updateRoomTitle: vi.fn(async () => true),
        updateRoomBackground: vi.fn(async () => true),
        kickMember: vi.fn(async () => true),
        refreshSnapshot: vi.fn(async () => true),
        disconnect: vi.fn(),
      };
    }),
  };
});

import { I18nProvider } from '../../i18n';
import { RoomProvider, useRoom } from '../RoomContext';
import type { MessageAttachment } from '../../domain/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;
let originalNodeEnv: string | undefined;

function Probe() {
  const { messages, lastSendError, sendMessage, resolveAttachmentUrl, isLiveMode } = useRoom();
  return (
    <div>
      <span data-testid="live_mode">{String(isLiveMode)}</span>
      <span data-testid="messages_json">{JSON.stringify(messages)}</span>
      <span data-testid="send_error">{lastSendError ? lastSendError.clientId : ''}</span>
      <button
        data-testid="send_video"
        onClick={() => {
          const file = new File([new Uint8Array([1, 2, 3, 4, 5])], 'clip.mp4', { type: 'video/mp4' });
          const att: MessageAttachment = {
            id: 'att_v1',
            kind: 'video',
            name: 'clip.mp4',
            mimeType: 'video/mp4',
            sizeBytes: 5,
            uri: 'blob:http://localhost/clip',
            localFile: file,
          };
          sendMessage('', 'ko', undefined, [att]);
        }}
      >
        video
      </button>
      <button
        data-testid="send_file"
        onClick={() => {
          const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
          sendMessage('', 'ko', undefined, [
            {
              id: 'att_f1',
              kind: 'file',
              name: 'notes.txt',
              mimeType: 'text/plain',
              sizeBytes: 5,
              uri: 'blob:http://localhost/notes',
              localFile: file,
            },
          ]);
        }}
      >
        file
      </button>
      <button
        data-testid="send_inline_image"
        onClick={() =>
          sendMessage('', 'ko', undefined, [
            {
              id: 'att_i1',
              kind: 'image',
              name: 'cat.png',
              mimeType: 'image/png',
              sizeBytes: 4,
              uri: 'data:image/png;base64,AAAA',
            },
          ])
        }
      >
        image
      </button>
      <button data-testid="resolve" onClick={() => void resolveAttachmentUrl('room-live-1/uuid-1/clip.mp4')}>
        resolve
      </button>
    </div>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function click(id: string): void {
  act(() => {
    document.querySelector(`[data-testid="${id}"]`)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function state(): { text: string; messages: Record<string, unknown>[]; error: string } {
  return {
    text: document.querySelector('[data-testid="live_mode"]')!.textContent ?? '',
    messages: JSON.parse(document.querySelector('[data-testid="messages_json"]')!.textContent || '[]') as Record<
      string,
      unknown
    >[],
    error: document.querySelector('[data-testid="send_error"]')!.textContent ?? '',
  };
}

async function mountLive(): Promise<void> {
  mock.uploadCalls.length = 0;
  mock.sendCalls.length = 0;
  mock.deleteCalls.length = 0;
  mock.resolveCalls.length = 0;
  mock.mode = 'ok';
  mock.seq = 0;
  originalNodeEnv = process.env.NODE_ENV;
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

describe('RoomContext 동영상·파일 업로드 (room-files) 통합', () => {
  it('동영상을 보내면 Storage 업로드 후 서명 URL·storagePath로 메시지를 저장하고, 낙관적 말풍선은 실제 행으로 교체된다', async () => {
    await mountLive();
    expect(state().text).toBe('true');

    click('send_video');
    // 낙관적 말풍선은 즉시(동기적으로) 추가된다 — 업로드·DB 왕복을 기다리지 않는다
    const optimistic = state().messages;
    expect(optimistic).toHaveLength(1);
    expect(optimistic[0]!.pending).toBe(true);
    expect((optimistic[0]!.attachments as Record<string, unknown>[])[0]).toMatchObject({
      id: 'att_v1',
      kind: 'video',
      name: 'clip.mp4',
      uri: 'blob:http://localhost/clip',
    });
    // localFile 은 상태에 남기지 않는다
    expect(JSON.stringify(optimistic[0]!.attachments)).not.toContain('localFile');

    await settle();
    await settle();

    // 1) 업로드가 먼저, 그 다음 insert
    expect(mock.uploadCalls).toEqual([{ fileName: 'clip.mp4', mimeType: 'video/mp4', size: 5 }]);
    expect(mock.sendCalls).toHaveLength(1);
    expect(mock.sendCalls[0]).toMatchObject({
      body: '🎬 clip.mp4',
      locale: 'ko',
      attachments: [
        {
          id: 'att_v1',
          kind: 'video',
          name: 'clip.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 5,
          storagePath: 'room-live-1/uuid-1/clip.mp4',
          uri: 'https://example.supabase.co/storage/v1/object/sign/room-files/room-live-1/uuid-1/clip.mp4?token=sig',
        },
      ],
    });
    // blob: URI·localFile 은 DB로 보내는 첨부에 없다
    expect(JSON.stringify(mock.sendCalls[0]!.attachments)).not.toContain('blob:');
    expect(JSON.stringify(mock.sendCalls[0]!.attachments)).not.toContain('localFile');
    expect(typeof mock.sendCalls[0]!.clientId).toBe('string');

    // 2) 실제 행으로 교체 — 서명 URL·storagePath 가 말풍선 상태에 남는다
    const finalMessages = state().messages;
    expect(finalMessages).toHaveLength(1);
    expect(finalMessages[0]!.pending).toBeUndefined();
    expect(finalMessages[0]!.body).toBe('🎬 clip.mp4');
    const saved = (finalMessages[0]!.attachments as Record<string, unknown>[])[0]!;
    expect(saved.storagePath).toBe('room-live-1/uuid-1/clip.mp4');
    expect(String(saved.uri)).toContain('/sign/room-files/room-live-1/uuid-1/clip.mp4?token=sig');
    expect(state().error).toBe('');
  });

  it('일반 파일도 room-files에 업로드되어 첨부 파일명이 📎로 저장된다', async () => {
    await mountLive();
    click('send_file');
    await settle();
    await settle();
    expect(mock.uploadCalls).toEqual([{ fileName: 'notes.txt', mimeType: 'text/plain', size: 5 }]);
    expect(mock.sendCalls[0]).toMatchObject({
      body: '📎 notes.txt',
      attachments: [
        {
          id: 'att_f1',
          kind: 'file',
          name: 'notes.txt',
          storagePath: 'room-live-1/uuid-1/notes.txt',
        },
      ],
    });
    expect(state().messages).toHaveLength(1);
    expect(state().messages[0]!.pending).toBeUndefined();
  });

  it('업로드에 실패하면 insert 하지 않고 낙관적 말풍선을 롤백하며 전송 실패를 알린다', async () => {
    await mountLive();
    mock.mode = 'uploadFail';
    click('send_video');
    expect(state().messages).toHaveLength(1);
    await settle();
    await settle();
    expect(mock.uploadCalls).toHaveLength(1);
    expect(mock.sendCalls).toHaveLength(0);
    expect(state().messages).toHaveLength(0);
    expect(state().error).not.toBe('');
    // 업로드 자체가 실패했으므로 지울 객체도 없다
    expect(mock.deleteCalls).toHaveLength(0);
  });

  it('업로드 후 메시지 저장이 실패하면 방금 올린 고아 객체를 지우고 말풍선을 롤백한다', async () => {
    await mountLive();
    mock.mode = 'sendFail';
    click('send_video');
    await settle();
    await settle();
    expect(mock.uploadCalls).toHaveLength(1);
    expect(mock.sendCalls).toHaveLength(1);
    expect(mock.deleteCalls).toEqual(['room-live-1/uuid-1/clip.mp4']);
    expect(state().messages).toHaveLength(0);
    expect(state().error).not.toBe('');
  });

  it('로컬 원본이 없는 인라인 data URI 사진은 업로드하지 않고 기존처럼 그대로 저장한다', async () => {
    await mountLive();
    click('send_inline_image');
    await settle();
    await settle();
    expect(mock.uploadCalls).toHaveLength(0);
    expect(mock.sendCalls[0]).toMatchObject({
      attachments: [
        {
          id: 'att_i1',
          kind: 'image',
          name: 'cat.png',
          mimeType: 'image/png',
          sizeBytes: 4,
          uri: 'data:image/png;base64,AAAA',
        },
      ],
    });
    expect(state().messages).toHaveLength(1);
  });

  it('resolveAttachmentUrl 은 현재 라이브 연결로 storagePath 서명 URL을 다시 발급받는다', async () => {
    await mountLive();
    click('resolve');
    await settle();
    expect(mock.resolveCalls).toEqual(['room-live-1/uuid-1/clip.mp4']);
  });
});
