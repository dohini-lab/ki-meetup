/**
 * Ki-Meetup 실시간 라이브 방 (Supabase)
 *
 *  - 브라우저마다 익명 로그인(JWT)으로 세션을 만들고, 공유 방 코드(?room=)로 입장한다.
 *    (RPC join_shared_room 이 프로필 upsert · 방 생성/합류를 처리)
 *  - messages / room_members / rooms 를 postgres_changes 로 구독해 다른 기기·브라우저의
 *    메시지와 참여자를 실시간으로 반영한다. 새로고침해도 DB에서 다시 읽어 대화가 유지된다.
 *  - 여기서는 공개 anon 키만 사용한다. 서버 전용 키는 Edge Function에만 있다.
 */

import type { EmotionId, Locale, Member, Message, MessageAttachment, MessageTranslations, MemberRole, ReplyLength, Room, BackgroundSettings } from '../domain/types';
import { buildRoomFilePath, ROOM_FILES_BUCKET } from '../domain/attachments';
import { isAvatarRingId, type AvatarRingId } from '../domain/avatar';
import { parseBackgroundSettings, toStoredBackground, type StoredBackgroundPayload } from '../domain/background';
import { isDefaultNickname } from '../i18n/locales';

export interface LiveRoomRow {
  id: string;
  owner_id: string;
  title: string;
  room_created_at: string;
  plan?: string;
  share_code?: string | null;
  room_language?: string | null;
  translate_enabled?: boolean | null;
  background?: unknown;
  created_at?: string;
}

export interface LiveMemberRow {
  id: string;
  room_id: string;
  user_id: string | null;
  role: MemberRole | 'ai';
  display_name: string;
  avatar_url?: string | null;
  /** 아바타 테두리 컬러 링 (mint·teal·purple·coral·gold·pink) */
  avatar_ring?: string | null;
  ai_provider?: string | null;
  ai_model?: string | null;
  /** role='ai' 일 때 'dialogue' = 대화 AI 게스트 (외부 AI 초대 링크로 합류) */
  ai_kind?: string | null;
  credits_per_run?: number | null;
  is_owner?: boolean | null;
  external?: boolean | null;
  joined_at?: string;
}

export interface LiveMessageRow {
  id: string;
  room_id: string;
  member_id: string;
  sender_kind?: MemberRole;
  body: string;
  original_lang: Locale;
  translations?: MessageTranslations | null;
  emotion?: EmotionId | null;
  mentioned_member_ids?: string[] | null;
  attachments?: MessageAttachment[] | null;
  artifact_id?: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// DB row → 앱 도메인 타입 변환 (순수 함수)
// ---------------------------------------------------------------------------

const HUMAN_COLORS = ['#2F8F83', '#5D9C6B', '#3F7FBF', '#C4457E', '#B9852B', '#7C6FD6', '#E0895A'];
const DIALOGUE_AI_COLORS = ['#3DBE9C', '#7C6FD6', '#E0895A', '#5D9C6B'];
const TOOL_AI_COLORS = ['#C4457E', '#B9852B', '#7C6FD6'];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function memberColorFor(row: Pick<LiveMemberRow, 'id' | 'role'>): string {
  if (row.role === 'ai' || row.role === 'dialogue_ai') return DIALOGUE_AI_COLORS[hashString(row.id) % DIALOGUE_AI_COLORS.length]!;
  if (row.role === 'tool_ai') return TOOL_AI_COLORS[hashString(row.id) % TOOL_AI_COLORS.length]!;
  return HUMAN_COLORS[hashString(row.id) % HUMAN_COLORS.length]!;
}

/**
 * DB row → 앱 도메인 Member
 *  - 외부 AI 초대 링크로 합류한 AI 게스트는 DB에 role='ai', ai_kind='dialogue' 로 저장되며,
 *    앱 도메인에서는 대화 AI 게스트(kind='dialogue_ai')로 표현한다.
 */
export function mapLiveMember(row: LiveMemberRow): Member {
  const kind: MemberRole = row.role === 'ai' ? 'dialogue_ai' : row.role;
  const member: Member = {
    id: row.id,
    kind,
    name: row.display_name,
    color: memberColorFor(row),
    isOwner: Boolean(row.is_owner),
    external: row.role === 'ai' ? true : Boolean(row.external),
  };
  if (row.avatar_url) member.avatarUri = row.avatar_url;
  if (isAvatarRingId(row.avatar_ring)) member.avatarRing = row.avatar_ring as AvatarRingId;
  if (row.role === 'tool_ai' && typeof row.credits_per_run === 'number') {
    member.creditsPerRun = row.credits_per_run;
  }
  if (row.role === 'human') member.language = 'ko';
  return member;
}

export function mapLiveMessage(row: LiveMessageRow): Message {
  const message: Message = {
    id: row.id,
    roomId: row.room_id,
    memberId: row.member_id,
    body: row.body,
    originalLang: row.original_lang,
    createdAt: row.created_at,
  };
  if (row.translations && Object.keys(row.translations).length > 0) message.translations = row.translations;
  if (row.emotion) message.emotion = row.emotion;
  if (row.mentioned_member_ids && row.mentioned_member_ids.length > 0) {
    message.mentionedIds = row.mentioned_member_ids;
  }
  if (row.attachments && row.attachments.length > 0) message.attachments = row.attachments;
  if (row.artifact_id) message.artifactId = row.artifact_id;
  return message;
}

function parseBackground(raw: unknown, fallback: BackgroundSettings): BackgroundSettings {
  return parseBackgroundSettings(raw, fallback);
}

/** rooms.background jsonb 값만 배경 설정으로 해석한다 (없거나 잘못된 값이면 null) */
export function parseStoredBackground(raw: unknown): BackgroundSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  return parseBackgroundSettings(raw, {
    source: 'default',
    brightness: 1,
    overlay: 0,
    fontId: 'noto',
    fontSize: 'level1',
  });
}

/** BackgroundSettings → update_room_background RPC 인자 (fontSize 제외 · 저장 불가 URI면 null) */
export function toPersistableBackground(background: BackgroundSettings): StoredBackgroundPayload | null {
  return toStoredBackground(background);
}

function parseLanguage(raw: unknown): Locale | 'auto' {
  return raw === 'ko' || raw === 'en' || raw === 'ja' || raw === 'es' ? raw : 'auto';
}

export function mapLiveRoom(
  row: LiveRoomRow,
  fallback: Room,
  code: string,
  replyLength: ReplyLength,
): Room {
  return {
    id: row.id,
    title: row.title || fallback.title,
    ownerId: row.owner_id,
    room_created_at: row.room_created_at,
    inviteCode: code.toUpperCase(),
    aiInviteToken: fallback.aiInviteToken,
    aiInviteTokenRevoked: fallback.aiInviteTokenRevoked,
    aiInviteTokenUses: fallback.aiInviteTokenUses,
    plan: row.plan === 'pro' ? 'pro' : 'free',
    language: parseLanguage(row.room_language),
    translateEnabled: Boolean(row.translate_enabled),
    replyLength,
    background: parseBackground(row.background, fallback.background),
  };
}

export function sortMessages(messages: readonly Message[]): Message[] {
  return [...messages].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

// ---------------------------------------------------------------------------
// 실시간 연결
// ---------------------------------------------------------------------------

export type LiveStatus = 'connecting' | 'connected' | 'disconnected';

export interface LiveSnapshot {
  room: LiveRoomRow;
  members: LiveMemberRow[];
  messages: LiveMessageRow[];
  meUserId: string;
  meMemberId: string;
}

/** Supabase room_members.id (UUID v4 형식)인지 — false 면 로컬 데모 전용 멤버(예: 루나·코코·모모·도구 AI 샘플)라 RPC 로 내보낼 수 없다 */
export const REMOTE_MEMBER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRemoteMemberId(id: string | null | undefined): boolean {
  return Boolean(id && REMOTE_MEMBER_ID_PATTERN.test(id));
}

export interface LiveCallbacks {
  onSnapshot: (snapshot: LiveSnapshot) => void;
  /** 새 메시지 행 — insert 응답이면 해당 낙관적 메시지의 clientId 가 함께 온다 (Realtime INSERT 엔 없다) */
  onMessage: (row: LiveMessageRow, clientId?: string) => void;
  onMembers: (rows: LiveMemberRow[]) => void;
  onRoom: (row: LiveRoomRow) => void;
  onStatus: (status: LiveStatus) => void;
  /** 입장 RPC 가 거부했을 때의 오류 코드 (예: 'AI_LIMIT_REACHED' = 무료 방 AI 게스트 2명 초과) */
  onJoinError?: (code: string) => void;
}

export interface LiveSendInput {
  body: string;
  locale: Locale;
  emotion?: EmotionId;
  mentionedMemberIds?: string[];
  attachments?: MessageAttachment[];
  /** 낙관적 UI 임시 메시지와 DB 실제 행을 잇는 클라이언트 id */
  clientId?: string;
}

export interface LiveMemberProfileInput {
  /** 새 표시 이름 (trim 후 1~40자) */
  displayName?: string;
  /** null 이면 기본 아바타로 되돌림(avatar_url = null), undefined 면 변경하지 않음 */
  avatarUrl?: string | null;
  /** null 이면 테두리 링 제거, undefined 면 변경하지 않음 */
  avatarRing?: AvatarRingId | null;
}

export interface LiveRoomConnection {
  roomId: string;
  code: string;
  meMemberId: string;
  sendMessage: (input: LiveSendInput) => Promise<boolean>;
  updateDisplayName: (name: string) => Promise<boolean>;
  /**
   * 멤버 프로필(이름·아바타·테두리 링)을 DB(update_member_profile RPC)에 저장한다.
   *  - 자기 자신의 행 또는 호스트(is_owner)가 AI 멤버 행을 꾸밀 수 있다 (서버 RPC가 동일 규칙으로 검증).
   */
  updateMemberProfile: (memberId: string, input: LiveMemberProfileInput) => Promise<boolean>;
  updateRoomTitle: (title: string) => Promise<boolean>;
  /**
   * 호스트(방장)가 합방 배경(사진·폰트·밝기·오버레이)을 DB(rooms.background)에 저장한다.
   *  - update_room_background RPC(SECURITY DEFINER · 호스트만) → 갱신된 rooms 행을 onRoom 으로 돌려준다.
   *  - 저장 불가 URI(blob:·file://·200,000자 초과 data URL)는 RPC 없이 false.
   */
  updateRoomBackground: (background: BackgroundSettings) => Promise<boolean>;
  /** 호스트(방장)가 자기 자신을 제외한 참여자/AI 멤버를 내보낸다 (kick_room_member RPC). */
  kickMember: (memberId: string) => Promise<boolean>;
  /**
   * 동영상·파일을 Supabase Storage `room-files` 버킷({room_id}/{uuid}/{filename})에 업로드하고
   * 저장 경로(storagePath)와 재생/다운로드용 서명 URL을 돌려준다. 실패(용량·권한·네트워크) 시 null.
   */
  uploadRoomFile: (input: {
    data: Blob;
    fileName: string;
    mimeType?: string;
  }) => Promise<{ storagePath: string; signedUrl: string } | null>;
  /** 저장된 room-files 객체의 새 서명 URL 발급 (서명 URL 만료 시 재생성에 사용) */
  resolveAttachmentUrl: (storagePath: string) => Promise<string | null>;
  /** 업로드 후 메시지 저장 실패 시 고아 객체 정리 (room-files 삭제) */
  deleteRoomFile: (storagePath: string) => Promise<boolean>;
  /**
   * 가벼운 인앱 새로고침 — 페이지 전체를 reload 하지 않고 rooms·room_members·messages 의
   * 최신 스냅샷만 Supabase에서 바로 다시 읽어 onSnapshot 으로 반영한다(보통 0.2초 내외).
   * 실패(타임아웃·오류) 시 false.
   */
  refreshSnapshot: () => Promise<boolean>;
  disconnect: () => void;
}

const CONNECT_TIMEOUT_MS = 12_000;
/** 가벼운 새로고침(refreshSnapshot)의 스냅샷 재조회 제한 시간 */
const REFRESH_TIMEOUT_MS = 8_000;
const SUBSCRIBE_TIMEOUT_MS = 10_000;
const MESSAGE_LIMIT = 500;
/** 첨부 JSON이 너무 크면 이미지 data URI를 DB에 넣지 않는다 (메시지 행 비대화 방지) */
const MAX_ATTACHMENTS_JSON = 180_000;
/** room-files 서명 URL 유효 기간 — 1년 (만료돼도 MessageBubble 이 storagePath 로 재발급) */
export const ROOM_FILE_SIGNED_URL_TTL_SEC = 60 * 60 * 24 * 365;

/** Storage 경로용 짧은 UUID — crypto.randomUUID 가 없으면 대체 ID */
export function randomStorageId(): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch {
    // ignore
  }
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout:${label}`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function sanitizeAttachments(list: MessageAttachment[] | undefined): MessageAttachment[] {
  if (!list || list.length === 0) return [];
  // localFile(브라우저 File/Blob)은 절대 DB로 보내지 않고, blob:/file: URI는 다른 기기에서 열 수 없으므로 제거한다.
  const plain = list.map((att) => {
    const uri =
      att.uri && !att.uri.startsWith('blob:') && !att.uri.startsWith('file:')
        ? att.uri
        : undefined;
    return {
      id: att.id,
      kind: att.kind,
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      uri,
      ...(att.storagePath ? { storagePath: att.storagePath } : {}),
    };
  });
  try {
    if (JSON.stringify(plain).length <= MAX_ATTACHMENTS_JSON) return plain;
  } catch {
    // 직렬화 실패 시 메타만 저장
  }
  return plain.map((att) =>
    att.kind === 'image' && !att.storagePath ? { ...att, uri: undefined } : att,
  );
}

interface JoinSharedRoomRpcResult {
  data: string | null;
  error: { message?: string } | null;
}

/**
 * 입장 닉네임 정리 — 비어 있거나 아직 기본 닉네임(호스트·참여자/언어별 값)이면 빈 값을 보내
 * RPC가 새 방이면 '호스트', 기존 방이면 '참여자'로 정하게 한다. 직접 바꾼 닉네임만 그대로 전달한다.
 */
export function resolveJoinNickname(nickname: string | null | undefined): string {
  const trimmed = (nickname ?? '').trim();
  if (!trimmed || isDefaultNickname(trimmed)) return '';
  return trimmed.slice(0, 30);
}

export async function connectLiveRoom(opts: {
  url: string;
  anonKey: string;
  code: string;
  nickname: string;
  /** URL 에 as=ai&token=… 가 있으면 AI 게스트(role='ai', ai_kind='dialogue')로 합류한다 */
  aiInvite?: { isAi: boolean; token: string | null } | null;
  callbacks: LiveCallbacks;
}): Promise<LiveRoomConnection | null> {
  const { url, anonKey, code, nickname, callbacks } = opts;
  const isAiGuest = Boolean(opts.aiInvite?.isAi);
  callbacks.onStatus('connecting');

  // 동적 import: 로컬 데모/테스트 환경에서는 supabase-js를 로드하지 않는다.
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  // 1) 익명 로그인 세션 (브라우저 localStorage에 유지 → 새로고침해도 같은 사용자)
  let session = (await withTimeout(client.auth.getSession(), CONNECT_TIMEOUT_MS, 'getSession')).data.session;
  if (!session) {
    const signIn = await withTimeout(client.auth.signInAnonymously(), CONNECT_TIMEOUT_MS, 'signInAnonymously');
    if (signIn.error || !signIn.data.session) {
      callbacks.onStatus('disconnected');
      return null;
    }
    session = signIn.data.session;
  }
  const accessToken = session.access_token;
  const meUserId = session.user.id;

  // 2) 공유 방 입장 (없으면 생성). display_name 충돌 시 서버가 번호를 붙인다.
  //    외부 AI 초대 링크(&as=ai&token=…)면 p_role='ai', p_ai_kind='dialogue' 로 AI 게스트로 합류한다.
  const joinNickname = resolveJoinNickname(nickname);
  const rpcBuilder = client.rpc('join_shared_room', {
    p_code: code,
    p_nickname: joinNickname,
    p_role: isAiGuest ? 'ai' : 'human',
    p_ai_kind: isAiGuest ? 'dialogue' : null,
  });
  const rpc = await withTimeout(
    Promise.resolve(rpcBuilder) as unknown as Promise<JoinSharedRoomRpcResult>,
    CONNECT_TIMEOUT_MS,
    'join_shared_room',
  );
  if (rpc.error || typeof rpc.data !== 'string') {
    const message = rpc.error?.message ?? '';
    const known = ['AI_LIMIT_REACHED', 'ROOM_NOT_FOUND', 'INVALID_ROLE', 'INVALID_AI_KIND'] as const;
    const codeHit = known.find((c) => message.includes(c));
    if (codeHit) callbacks.onJoinError?.(codeHit);
    else if (message) callbacks.onJoinError?.(message);
    callbacks.onStatus('disconnected');
    return null;
  }
  const roomId = rpc.data;

  // 3) 스냅샷 조회 — 초기 연결과 refreshSnapshot(가벼운 새로고침)이 같은 경로를 쓴다.
  interface RawSnapshot {
    room: LiveRoomRow;
    members: LiveMemberRow[];
    messages: LiveMessageRow[];
  }
  const fetchRawSnapshot = async (timeoutMs: number): Promise<RawSnapshot | null> => {
    try {
      const [roomRes, membersRes, messagesRes] = await withTimeout(
        Promise.all([
          client.from('rooms').select('*').eq('id', roomId).single(),
          client.from('room_members').select('*').eq('room_id', roomId).order('joined_at', { ascending: true }),
          client
            .from('messages')
            .select('*')
            .eq('room_id', roomId)
            .order('created_at', { ascending: true })
            .limit(MESSAGE_LIMIT),
        ]),
        timeoutMs,
        'snapshot',
      );
      if (roomRes.error || membersRes.error || messagesRes.error || !roomRes.data) return null;
      return {
        room: roomRes.data as LiveRoomRow,
        members: (membersRes.data ?? []) as LiveMemberRow[],
        messages: (messagesRes.data ?? []) as LiveMessageRow[],
      };
    } catch {
      return null;
    }
  };

  // 초기 스냅샷 (새로고침해도 DB에서 대화를 다시 읽는다)
  const initial = await fetchRawSnapshot(CONNECT_TIMEOUT_MS);
  if (!initial) {
    callbacks.onStatus('disconnected');
    return null;
  }
  const { room: roomRow, members, messages: messageRows } = initial;
  // 내 멤버 행 — 사람은 role='human', 외부 AI 초대 링크로 들어온 AI 게스트는 role='ai'.
  const meRow =
    members.find((m) => m.user_id === meUserId && m.role === 'human') ??
    (isAiGuest ? members.find((m) => m.user_id === meUserId && m.role === 'ai') : undefined);
  if (!meRow) {
    callbacks.onStatus('disconnected');
    return null;
  }
  const meMemberId = meRow.id;
  const meIsAiGuest = meRow.role === 'ai';
  // AI 게스트의 메시지는 대화 AI 메시지(sender_kind='dialogue_ai')로 기록한다.
  const meSenderKind: MemberRole = meIsAiGuest ? 'dialogue_ai' : 'human';

  // 4) Realtime 인증 → 구독 (setAuth를 구독 전에 호출해야 RLS가 적용된 변경이 들어온다)
  try {
    await withTimeout(
      Promise.resolve(client.realtime.setAuth(accessToken)),
      CONNECT_TIMEOUT_MS,
      'realtime.setAuth',
    );
  } catch {
    // 실시간 인증 실패해도 insert/select 기반 동작은 유지한다
  }

  const channel = client.channel(`room:${roomId}`, { config: { private: false } });
  channel.on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` },
    (payload) => {
      const row = payload.new as LiveMessageRow;
      if (row && row.id) callbacks.onMessage(row);
    },
  );
  channel.on(
    'postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
    (payload) => {
      const row = payload.new as LiveRoomRow;
      if (row && row.id) callbacks.onRoom(row);
    },
  );
  let membersRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  const refreshMembers = () => {
    if (membersRefreshTimer) clearTimeout(membersRefreshTimer);
    membersRefreshTimer = setTimeout(async () => {
      try {
        const res = await client
          .from('room_members')
          .select('*')
          .eq('room_id', roomId)
          .order('joined_at', { ascending: true });
        if (!res.error && res.data) callbacks.onMembers(res.data as LiveMemberRow[]);
      } catch {
        // 일시적 오류는 다음 변경 때 다시 시도
      }
    }, 120);
  };
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
    () => refreshMembers(),
  );

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, SUBSCRIBE_TIMEOUT_MS);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') done();
    });
  });

  callbacks.onSnapshot({
    room: roomRow,
    members,
    messages: messageRows,
    meUserId,
    meMemberId,
  });
  callbacks.onStatus('connected');

  const connection: LiveRoomConnection = {
    roomId,
    code,
    meMemberId,
    async sendMessage(input: LiveSendInput): Promise<boolean> {
      try {
        const res = await client
          .from('messages')
          .insert({
            room_id: roomId,
            member_id: meMemberId,
            sender_kind: meSenderKind,
            body: input.body.slice(0, 4000),
            original_lang: input.locale,
            emotion: input.emotion ?? null,
            mentioned_member_ids: input.mentionedMemberIds ?? [],
            attachments: sanitizeAttachments(input.attachments),
          })
          .select('*')
          .single();
        if (res.error || !res.data) return false;
        // Realtime 이벤트와 중복될 수 있으므로 리듀서에서 id·clientId 기준으로 합친다.
        // insert 응답에는 낙관적 임시 메시지를 실제 행으로 바꿀 수 있게 clientId 를 함께 넘긴다.
        callbacks.onMessage(res.data as LiveMessageRow, input.clientId);
        return true;
      } catch {
        return false;
      }
    },
    async updateDisplayName(name: string): Promise<boolean> {
      return connection.updateMemberProfile(meMemberId, { displayName: name });
    },
    async updateMemberProfile(memberId: string, input: LiveMemberProfileInput): Promise<boolean> {
      try {
        if (!memberId || !isRemoteMemberId(memberId)) return false;
        const patch: Record<string, unknown> = {};
        if (input.displayName !== undefined) {
          const name = input.displayName.trim();
          if (!name) return false;
          patch.display_name = name;
        }
        if (input.avatarUrl !== undefined) patch.avatar_url = input.avatarUrl;
        if (input.avatarRing !== undefined) patch.avatar_ring = input.avatarRing;
        if (Object.keys(patch).length === 0) return true;

        const rpc = await client.rpc('update_member_profile', {
          p_room_id: roomId,
          p_member_id: memberId,
          p_patch: patch,
        });
        if (rpc.error || rpc.data !== true) return false;
        // 로컬 상태는 호출한 쪽에서 바로 반영하고, 여기서는 최신 멤버 목록을 다시 읽어 다른 기기와 맞춘다.
        const res = await client
          .from('room_members')
          .select('*')
          .eq('room_id', roomId)
          .order('joined_at', { ascending: true });
        if (!res.error && res.data) callbacks.onMembers(res.data as LiveMemberRow[]);
        return true;
      } catch {
        return false;
      }
    },
    async updateRoomTitle(title: string): Promise<boolean> {
      try {
        const res = await client.from('rooms').update({ title }).eq('id', roomId).select('*').single();
        if (res.error || !res.data) return false;
        callbacks.onRoom(res.data as LiveRoomRow);
        return true;
      } catch {
        return false;
      }
    },
    async updateRoomBackground(background: BackgroundSettings): Promise<boolean> {
      try {
        // fontSize 는 기기별 설정이라 저장하지 않고, custom 사진은 저장 가능한 작은 data URL/http URL만 보낸다
        const payload = toPersistableBackground(background);
        if (!payload) return false;
        const res = await client.rpc('update_room_background', {
          p_room_id: roomId,
          p_background: payload,
        });
        if (res.error || !res.data) return false;
        const row = res.data as LiveRoomRow;
        if (row && row.id) callbacks.onRoom(row);
        return true;
      } catch {
        return false;
      }
    },
    async uploadRoomFile(input: {
      data: Blob;
      fileName: string;
      mimeType?: string;
    }): Promise<{ storagePath: string; signedUrl: string } | null> {
      try {
        // 경로: room-files/{room_id}/{uuid}/{filename} — Storage RLS 가 첫 폴더(room_id)로 방 멤버를 검증한다
        const storagePath = buildRoomFilePath(roomId, input.fileName, randomStorageId());
        const bucket = client.storage.from(ROOM_FILES_BUCKET);
        const upload = await bucket.upload(storagePath, input.data, {
          contentType: input.mimeType || 'application/octet-stream',
          upsert: false,
          cacheControl: '3600',
        });
        if (upload.error) return null;
        let signedUrl = '';
        try {
          const signed = await bucket.createSignedUrl(storagePath, ROOM_FILE_SIGNED_URL_TTL_SEC);
          if (!signed.error && signed.data?.signedUrl) signedUrl = signed.data.signedUrl;
        } catch {
          // 서명 URL 발급 실패는 storagePath 로 나중에 다시 발급받을 수 있다 (MessageBubble 재시도)
        }
        return { storagePath, signedUrl };
      } catch {
        return null;
      }
    },
    async resolveAttachmentUrl(storagePath: string): Promise<string | null> {
      try {
        if (!storagePath) return null;
        const signed = await client.storage
          .from(ROOM_FILES_BUCKET)
          .createSignedUrl(storagePath, ROOM_FILE_SIGNED_URL_TTL_SEC);
        if (signed.error || !signed.data?.signedUrl) return null;
        return signed.data.signedUrl;
      } catch {
        return null;
      }
    },
    async deleteRoomFile(storagePath: string): Promise<boolean> {
      try {
        if (!storagePath) return false;
        const res = await client.storage.from(ROOM_FILES_BUCKET).remove([storagePath]);
        return !res.error;
      } catch {
        return false;
      }
    },
    async refreshSnapshot(): Promise<boolean> {
      try {
        // rooms · room_members · messages 최신 스냅샷만 병렬로 바로 다시 읽는다
        const snap = await fetchRawSnapshot(REFRESH_TIMEOUT_MS);
        if (!snap) return false;
        callbacks.onSnapshot({
          room: snap.room,
          members: snap.members,
          messages: snap.messages,
          meUserId,
          meMemberId,
        });
        return true;
      } catch {
        return false;
      }
    },
    async kickMember(memberId: string): Promise<boolean> {
      try {
        // 방장 본인은 내보낼 수 없다 (서버 RPC도 동일 규칙으로 차단한다)
        if (!memberId || memberId === meMemberId) return false;
        const rpc = await client.rpc('kick_room_member', {
          p_room_id: roomId,
          p_member_id: memberId,
        });
        if (rpc.error || rpc.data !== true) return false;
        // RPC 성공 직후 바로 true 를 돌려준다 — 예전처럼 멤버 목록 재조회를 await 하면
        // 그 조회가 늦거나 실패할 때 호출한 쪽의 즉시 제거가 그만큼(또는 영영) 미뤄진다.
        // 최신 멤버 목록은 백그라운드로 다시 읽어 다른 기기·서버 상태와 맞춘다.
        void Promise.resolve(
          client
            .from('room_members')
            .select('*')
            .eq('room_id', roomId)
            .order('joined_at', { ascending: true }),
        )
          .then((res) => {
            if (!res.error && res.data) callbacks.onMembers(res.data as LiveMemberRow[]);
          })
          .catch(() => {
            // 백그라운드 재조회 실패는 무시 — 이미 성공한 내보내기에는 영향 없다
          });
        return true;
      } catch {
        return false;
      }
    },
    disconnect(): void {
      if (membersRefreshTimer) clearTimeout(membersRefreshTimer);
      try {
        void client.removeChannel(channel);
      } catch {
        // 이미 종료된 경우 무시
      }
      callbacks.onStatus('disconnected');
    },
  };

  return connection;
}
