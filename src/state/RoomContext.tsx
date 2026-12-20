import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { getTrialStatus, canAddDialogueAI, type TrialStatus } from '../domain/pricing';
import { isBlobUri, revokeObjectUrl } from '../domain/attachments';
import { isPersistableAvatarUri } from '../domain/avatar';
import { isBackgroundPersistable, sameStoredBackground } from '../domain/background';
import { MAX_AI_AUTO_TURNS, parseMentions, resolveResponders } from '../domain/mentions';
import { validateGuestName, validateNickname } from '../domain/nickname';
import { generateDemoReply, normalizeReplyLength } from '../domain/replyLength';
import { useNow } from '../hooks/useNow';
import { useI18n } from '../i18n';
import { defaultNicknameFor, isDefaultNickname, localizedDefaultNickname } from '../i18n/locales';
import {
  createDemoState,
  createLiveLoadingState,
  DEFAULT_ROOM_AGE_MS,
  DEMO_ROOM_ID,
  ME_ID,
  type DemoState,
} from '../domain/mockData';
import {
  connectLiveRoom,
  isRemoteMemberId,
  mapLiveMember,
  mapLiveMessage,
  mapLiveRoom,
  parseStoredBackground,
  sortMessages,
  type LiveMemberProfileInput,
  type LiveMemberRow,
  type LiveMessageRow,
  type LiveRoomConnection,
  type LiveRoomRow,
} from '../lib/liveRoom';
import { getSupabasePublicConfig, isDemoModeRequested, resolveAiInvite, resolveLiveRoomCode } from '../lib/supabaseConfig';
import { loadStoredFontSize, saveStoredFontSize } from '../lib/fontSizeStorage';
import type {
  Artifact,
  BackgroundSettings,
  EmotionId,
  Locale,
  Member,
  Message,
  MessageAttachment,
  ReplyLength,
  Room,
} from '../domain/types';

export interface RoomState extends DemoState {
  /**
   * 로컬 리듀서 ID 카운터 */
  seq: number;
  /** 라이브(실시간 DB) 방에서 현재 사용자의 room_members.id. 없으면 로컬 데모 ME_ID */
  meId?: string;
  /** 라이브 방 스냅샷(HYDRATE_LIVE)을 기다리는 중 — 데모 멤버·메시지를 품지 않은 빈 상태 */
  isLoadingLive?: boolean;
  /** 마지막 낙관적 전송 실패(롤백) — 전송 실패 안내를 띄우기 위한 기록 */
  lastSendError?: { clientId: string; at: number };
  /**
   * 상단 새 채팅 배너용 마지막 수신 알림 — 내가 아닌 다른 사람·AI 의 **새** 메시지가
   * UPSERT_MESSAGE(또는 데모 응답 생성)로 추가될 때만 갱신된다.
   * 초기 로딩·가벼운 새로고침의 HYDRATE_LIVE 에서는 절대 설정되지 않는다.
   */
  lastIncoming?: IncomingMessageNotice;
}

/** 상단 새 채팅 배너에 쓰는 수신 메시지 요약 */
export interface IncomingMessageNotice {
  /** 메시지 고유 id — 같은 메시지로 배너·배지를 중복 처리하지 않기 위한 키 */
  id: string;
  /** 보낸 사람 room_members.id */
  memberId: string;
  /** 배너에 보여 줄 미리보기 본문 (첨부만 있는 메시지는 첨부 이름) */
  preview: string;
  /** 메시지 생성 시각(ISO) */
  createdAt: string;
}

/**
 * 새 채팅 배너 미리보기 문자열 만들기
 *  - 본문이 있으면 공백을 한 줄로 정리해 앞부분만 남기고,
 *  - 본문이 비어 있고 첨부만 있으면 `📎 {첨부 이름}` 을 보여 준다.
 */
/** 첨부에서 클라이언트 전용 localFile(브라우저 File/Blob)만 떼어낸 사본 — 상태·DB에는 이 값만 남긴다 */
export function stripLocalAttachment(att: MessageAttachment): MessageAttachment {
  const copy: MessageAttachment = { id: att.id, kind: att.kind, name: att.name, sizeBytes: att.sizeBytes };
  if (att.mimeType !== undefined) copy.mimeType = att.mimeType;
  if (att.uri !== undefined) copy.uri = att.uri;
  if (att.storagePath !== undefined) copy.storagePath = att.storagePath;
  return copy;
}

export const INCOMING_PREVIEW_MAX_CHARS = 140;
export function incomingPreviewFor(message: Message): string {
  const body = (message.body ?? '').replace(/\s+/g, ' ').trim();
  if (body) return body.slice(0, INCOMING_PREVIEW_MAX_CHARS);
  const attachment = message.attachments?.[0];
  if (attachment?.name) return `📎 ${attachment.name}`;
  return '';
}

function currentMeId(state: RoomState): string {
  return state.meId ?? ME_ID;
}

/**
 * 참여자 내보내기 가능 여부 (리듀서·컨텍스트 공용)
 *  - 방장 본인(owner 행)과 자기 자신은 내보낼 수 없다.
 *  - 사람 참여자는 방장(호스트)만 내보낼 수 있고, AI 게스트·도구 AI는 기존처럼 제거할 수 있다.
 */
export function canRemoveMember(
  members: readonly Member[],
  meId: string,
  targetId: string,
): boolean {
  const target = members.find((m) => m.id === targetId);
  if (!target) return false;
  if (targetId === meId || target.isOwner) return false;
  const me = members.find((m) => m.id === meId);
  if (target.kind === 'human' && !me?.isOwner) return false;
  return true;
}

/**
 * 내보내기(킥) 진행 중인 멤버 id 를 서버 목록에서 걸러 낸다.
 *  - 낙관적으로 지운 순간부터 서버 삭제가 반영된 스냅샷이 돌아오기 전까지,
 *    늦게 도착한 스냅샷·실시간 갱신이 방금 내보낸 멤버를 되살리지 못하게 한다.
 */
export function filterOutKickedMembers<T extends { id: string }>(
  rows: readonly T[],
  kickingIds: ReadonlySet<string>,
): T[] {
  if (kickingIds.size === 0) return [...rows];
  return rows.filter((row) => !kickingIds.has(row.id));
}

/**
 * 카드 편집 권한
 *  - 사람 참여자 카드: 본인(me)만 편집할 수 있다 (다른 사람 카드는 클릭 불가).
 *  - AI 멤버(대화 AI 게스트·도구 AI) 카드: 본인(AI 게스트로 입장한 경우) 또는 방장(호스트)이 꾸밀 수 있다.
 */
export function canEditMember(
  members: readonly Member[],
  meId: string,
  targetId: string,
): boolean {
  const target = members.find((m) => m.id === targetId);
  if (!target) return false;
  if (targetId === meId) return true;
  const me = members.find((m) => m.id === meId);
  return Boolean(me?.isOwner && target.kind !== 'human');
}

/** 프로필(이름·아바타·링·감정) 패치 — 한 멤버 id에 적용할 부분 변경 */
export type ProfilePatch = Partial<
  Pick<Member, 'name' | 'avatarUri' | 'avatarRing' | 'color' | 'emotion'>
>;

/** 라이브 연결 중(멤버 0명)에만 쓰이는 빈 내 프로필 — 데모 이름을 노출하지 않는다 */
const EMPTY_ME: Member = { id: '', kind: 'human', name: '', color: '#2F8F83' };

/** 방 제목 최대 길이 (supabase schema: rooms.title 1~80자와 동일) */
export const ROOM_TITLE_MAX = 80;

export type RoomAction =
  | {
      type: 'SEND_MESSAGE';
      text: string;
      locale: Locale;
      emotion?: EmotionId;
      /** 사진 · 파일 첨부 (본문이 비어 있어도 첨부만으로 전송 가능) */
      attachments?: MessageAttachment[];
      now: number;
      /** true면 응답 대상 대화 AI들의 로컬 데모 응답을 같은 턴에 함께 생성한다 */
      withDemoReplies?: boolean;
    }
  | { type: 'SET_EMOTION'; memberId: string; emotion: EmotionId }
  | { type: 'ADD_MEMBER'; member: Member }
  | { type: 'REMOVE_MEMBER'; memberId: string }
  /**
   * 낙관적 내보내기 롤백 — DB RPC(kick_room_member) 실패 시 방금 지운 멤버를
   * 원래 자리(index) 그대로 되돌린다.
   */
  | { type: 'RESTORE_MEMBER'; member: Member; index: number }
  | {
      type: 'UPDATE_PROFILE';
      memberId: string;
      patch: ProfilePatch;
    }
  | { type: 'SET_BACKGROUND'; patch: Partial<BackgroundSettings> }
  | { type: 'SET_TRANSLATE'; enabled: boolean }
  | { type: 'TOGGLE_TRANSLATE' }
  | { type: 'SET_REPLY_LENGTH'; length: ReplyLength }
  | { type: 'TOGGLE_REPLY_LENGTH' }
  | { type: 'SET_ROOM_TITLE'; title: string }
  | { type: 'SET_ROOM_CREATED_AT'; iso: string }
  | { type: 'REVOKE_AI_TOKEN' }
  | { type: 'REGENERATE_AI_TOKEN'; token: string }
  | { type: 'CONSUME_AI_TOKEN' }
  | { type: 'MARK_ARTIFACT_RUN'; artifactId: string }
  | { type: 'SAVE_ARTIFACT'; artifactId: string; resultJson?: string }
  | { type: 'RESET_DEMO'; now: number; roomAgeMs?: number; locale?: Locale }
  // ---- 라이브(실시간 DB) 동기화 ----
  | { type: 'HYDRATE_LIVE'; room: Room; members: Member[]; messages: Message[]; meId: string }
  /** 라이브 연결 실패(오프라인 등) 시 기존 로컬 데모 상태로 안전하게 전환 */
  | { type: 'FALLBACK_DEMO'; now: number; locale?: Locale }
  | { type: 'UPSERT_MESSAGE'; message: Message; clientId?: string }
  /** 낙관적 UI: 전송 직후 DB insert 를 기다리지 않고 임시 메시지를 바로 추가한다 */
  | { type: 'ADD_OPTIMISTIC_MESSAGE'; message: Message }
  /** 낙관적 UI 실패: 임시 메시지를 롤백하고 전송 실패 안내를 남긴다 */
  | { type: 'FAIL_OPTIMISTIC_MESSAGE'; clientId: string; at: number }
  | { type: 'SYNC_MEMBERS'; members: Member[] }
  | { type: 'SYNC_ROOM_ROW'; row: LiveRoomRow; code: string };

export function initRoomState(
  nowMs: number = Date.now(),
  roomAgeMs: number = DEFAULT_ROOM_AGE_MS,
  locale: Locale = 'ko',
): RoomState {
  const base = createDemoState(nowMs, roomAgeMs, locale);
  // 데모 메시지(msg_1…)와 새 메시지 id가 겹치지 않도록 기존 최대 번호에서 seq를 시작한다
  const maxExistingSeq = base.messages.reduce((max, message) => {
    const match = /^msg_(\d+)$/.exec(message.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return { ...base, seq: maxExistingSeq };
}

/**
 * 라이브(실시간 DB) 모드 초기 상태: 멤버·메시지가 비어 있고 isLoadingLive=true.
 * 데모 멤버(민지·피클·키래)가 새로고침 직후 깜빡이는 문제를 막는다.
 */
export function initLiveLoadingState(
  nowMs: number = Date.now(),
  locale: Locale = 'ko',
): RoomState {
  return { ...createLiveLoadingState(nowMs, locale), seq: 0, isLoadingLive: true };
}

/**
 * 앱 시작 시 라이브(실시간 DB) 모드로 부팅할지 판정한다.
 *  - initialState 주입(테스트·프리셋) · 테스트 런타임 · SSR · Supabase 미설정 · ?demo=1 이면 로컬 데모.
 *  - 그 외 실제 Supabase 라이브 모드에서는 빈 연결 중 상태로 시작해 HYDRATE_LIVE 후 실제 방을 보여준다.
 */
export function isLiveBootRequested(params: {
  hasInitialState: boolean;
  isTestRuntime: boolean;
  hasWindow: boolean;
  search: string;
  configured: boolean;
}): boolean {
  if (params.hasInitialState) return false;
  if (params.isTestRuntime) return false;
  if (!params.hasWindow) return false;
  if (!params.configured) return false;
  if (isDemoModeRequested(params.search)) return false;
  return true;
}

function detectLiveBoot(hasInitialState: boolean): boolean {
  const config = getSupabasePublicConfig();
  return isLiveBootRequested({
    hasInitialState,
    isTestRuntime: typeof process !== 'undefined' && process.env?.NODE_ENV === 'test',
    hasWindow: typeof window !== 'undefined',
    search: typeof window !== 'undefined' ? window.location.search : '',
    configured: config.configured,
  });
}

function nextId(seq: number, prefix: string): { id: string; seq: number } {
  const next = seq + 1;
  return { id: `${prefix}_${next}`, seq: next };
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'SEND_MESSAGE': {
      const text = action.text.trim();
      const attachments = action.attachments && action.attachments.length > 0 ? action.attachments : undefined;
      if (!text && !attachments) return state;
      const trial = getTrialStatus(state.room.room_created_at, action.now);
      if (trial.expired) return state; // 72시간 만료 후 읽기 전용

      const parsed = parseMentions(text, state.members);
      const result = resolveResponders(text, state.members, action.locale);
      const { id, seq } = nextId(state.seq, 'msg');
      const message: Message = {
        id,
        roomId: state.room.id,
        memberId: currentMeId(state),
        body: text,
        originalLang: action.locale,
        emotion: action.emotion,
        attachments,
        mentionedIds: parsed.memberIds,
        responderIds: result.responderIds,
        respondMode: result.mode,
        createdAt: new Date(action.now).toISOString(),
      };
      const messages: Message[] = [...state.messages, message];
      let nextSeq = seq;
      let lastIncoming: IncomingMessageNotice | undefined = state.lastIncoming;

      // 로컬 데모 응답 생성: 응답 대상 대화 AI마다 현재 답변 길이 설정(절약형/일반형)으로 1건씩
      if (action.withDemoReplies) {
        const responders = result.responderIds.slice(0, MAX_AI_AUTO_TURNS);
        responders.forEach((responderId, index) => {
          const responder = state.members.find((m) => m.id === responderId);
          if (!responder || responder.kind !== 'dialogue_ai') return;
          const reply = nextId(nextSeq, 'msg');
          nextSeq = reply.seq;
          const replyMessage: Message = {
            id: reply.id,
            roomId: state.room.id,
            memberId: responderId,
            body: generateDemoReply({
              prompt: text || attachments?.[0]?.name || '',
              locale: action.locale,
              length: state.room.replyLength,
              turn: index,
            }),
            originalLang: action.locale,
            createdAt: new Date(action.now + (index + 1) * 1000).toISOString(),
          };
          messages.push(replyMessage);
          // 데모에서도 AI 응답은 '다른 사람이 보낸 새 메시지'로 알림 대상이다 (채팅 탭을 보고 있으면 화면에서 무시)
          if (replyMessage.memberId !== currentMeId(state)) {
            lastIncoming = {
              id: replyMessage.id,
              memberId: replyMessage.memberId,
              preview: incomingPreviewFor(replyMessage),
              createdAt: replyMessage.createdAt,
            };
          }
        });
      }

      return { ...state, seq: nextSeq, messages, ...(lastIncoming ? { lastIncoming } : {}) };
    }

    case 'SET_EMOTION': {
      return {
        ...state,
        members: state.members.map((m) =>
          m.id === action.memberId ? { ...m, emotion: action.emotion } : m,
        ),
      };
    }

    case 'ADD_MEMBER': {
      if (state.members.some((m) => m.id === action.member.id)) return state;
      if (action.member.kind === 'dialogue_ai') {
        const decision = canAddDialogueAI(state.members);
        if (!decision.allowed) return state; // 3명째부터는 유료 플랜 (결제 미연결)
      }
      return { ...state, members: [...state.members, action.member] };
    }

    case 'REMOVE_MEMBER': {
      if (!canRemoveMember(state.members, currentMeId(state), action.memberId)) return state;
      return { ...state, members: state.members.filter((m) => m.id !== action.memberId) };
    }

    case 'RESTORE_MEMBER': {
      // 롤백 전용 — 이미 있는 멤버는 중복 추가하지 않는다
      if (state.members.some((m) => m.id === action.member.id)) return state;
      const next = [...state.members];
      next.splice(Math.min(Math.max(action.index, 0), next.length), 0, action.member);
      return { ...state, members: next };
    }

    case 'UPDATE_PROFILE': {
      const target = state.members.find((m) => m.id === action.memberId);
      if (!target || !canEditMember(state.members, currentMeId(state), action.memberId)) return state;
      if (action.patch.name !== undefined) {
        const name = action.patch.name;
        const valid =
          target.kind !== 'human'
            ? validateGuestName(name).valid
            : isDefaultNickname(name) || validateNickname(name).valid;
        if (!valid) return state; // 기본 닉네임(언어별 호스트·참여자) 외에는 UI·리듀서 이중 검증
      }
      return {
        ...state,
        members: state.members.map((m) =>
          m.id === action.memberId ? { ...m, ...action.patch } : m,
        ),
      };
    }

    case 'SET_BACKGROUND': {
      return { ...state, room: { ...state.room, background: { ...state.room.background, ...action.patch } } };
    }

    case 'SET_TRANSLATE': {
      return { ...state, room: { ...state.room, translateEnabled: action.enabled } };
    }

    case 'TOGGLE_TRANSLATE': {
      return { ...state, room: { ...state.room, translateEnabled: !state.room.translateEnabled } };
    }

    case 'SET_REPLY_LENGTH': {
      return { ...state, room: { ...state.room, replyLength: normalizeReplyLength(action.length) } };
    }

    case 'TOGGLE_REPLY_LENGTH': {
      return {
        ...state,
        room: {
          ...state.room,
          replyLength: state.room.replyLength === 'concise' ? 'normal' : 'concise',
        },
      };
    }

    case 'SET_ROOM_TITLE': {
      const title = action.title.trim();
      if (!title || title.length > ROOM_TITLE_MAX) return state; // 빈 제목·80자 초과 차단
      if (title === state.room.title) return state;
      return { ...state, room: { ...state.room, title } };
    }

    case 'SET_ROOM_CREATED_AT': {
      return { ...state, room: { ...state.room, room_created_at: action.iso } };
    }

    case 'REVOKE_AI_TOKEN': {
      return { ...state, room: { ...state.room, aiInviteTokenRevoked: true } };
    }

    case 'REGENERATE_AI_TOKEN': {
      return {
        ...state,
        room: { ...state.room, aiInviteToken: action.token, aiInviteTokenRevoked: false, aiInviteTokenUses: 0 },
      };
    }

    case 'CONSUME_AI_TOKEN': {
      if (state.room.aiInviteTokenRevoked) return state;
      return {
        ...state,
        room: { ...state.room, aiInviteTokenUses: state.room.aiInviteTokenUses + 1 },
      };
    }

    case 'MARK_ARTIFACT_RUN': {
      const art = state.artifacts[action.artifactId];
      if (!art) return state;
      return {
        ...state,
        artifacts: { ...state.artifacts, [action.artifactId]: { ...art, runCount: art.runCount + 1 } },
      };
    }

    case 'SAVE_ARTIFACT': {
      const art = state.artifacts[action.artifactId];
      if (!art) return state;
      const next: Artifact = { ...art, saved: true, savedResult: action.resultJson ?? art.savedResult };
      return { ...state, artifacts: { ...state.artifacts, [action.artifactId]: next } };
    }

    case 'RESET_DEMO': {
      const fresh = initRoomState(action.now, action.roomAgeMs ?? DEFAULT_ROOM_AGE_MS, action.locale);
      // 데모 중 바꾼 배경/폰트/번역/답변 길이/방 제목 설정은 유지
      return {
        ...fresh,
        room: {
          ...fresh.room,
          id: DEMO_ROOM_ID,
          title: state.room.title,
          background: state.room.background,
          translateEnabled: state.room.translateEnabled,
          replyLength: state.room.replyLength,
        },
      };
    }

    case 'HYDRATE_LIVE': {
      return {
        // 글씨 크기는 DB에 저장하지 않는 기기별 설정이라 스냅샷을 다시 받아도 현재 선택을 유지한다
        room: {
          ...action.room,
          background: { ...action.room.background, fontSize: state.room.background.fontSize },
        },
        members: action.members,
        messages: sortMessages(action.messages),
        artifacts: {},
        seq: state.seq,
        meId: action.meId,
        isLoadingLive: false,
      };
    }

    case 'FALLBACK_DEMO': {
      // 라이브 스냅샷을 기다리던 중에만 데모로 전환한다 (이미 실제 방을 불러온 뒤의 연결 해제는 무시)
      if (!state.isLoadingLive) return state;
      const fresh = initRoomState(action.now, DEFAULT_ROOM_AGE_MS, action.locale);
      return {
        ...fresh,
        room: {
          ...fresh.room,
          title: state.room.title,
          background: state.room.background,
          translateEnabled: state.room.translateEnabled,
          replyLength: state.room.replyLength,
        },
        isLoadingLive: false,
      };
    }

    case 'UPSERT_MESSAGE': {
      const exists = state.messages.some((m) => m.id === action.message.id);
      let merged = exists
        ? state.messages.map((m) => (m.id === action.message.id ? action.message : m))
        : [...state.messages, action.message];
      // insert 응답에 clientId 가 있으면 같은 clientId 의 낙관적 임시 메시지를 제거한다.
      // (Realtime 으로 이미 같은 실제 id 가 먼저 왔으면 임시 행만 사라지고 중복은 0건)
      if (action.clientId) {
        merged = merged.filter((m) => !(m.clientId === action.clientId && m.id !== action.message.id));
      }
      const messages = exists ? merged : sortMessages(merged);
      // 새로 추가된 메시지이면서 내가 보낸 것이 아닐 때만 상단 새 채팅 배너 알림을 갱신한다.
      // (내 메시지·중복 실시간 이벤트·HYDRATE_LIVE 스냅샷은 알림을 띄우지 않는다)
      const isNewIncoming = !exists && action.message.memberId !== currentMeId(state);
      if (!isNewIncoming) return { ...state, messages };
      return {
        ...state,
        messages,
        lastIncoming: {
          id: action.message.id,
          memberId: action.message.memberId,
          preview: incomingPreviewFor(action.message),
          createdAt: action.message.createdAt,
        },
      };
    }

    case 'ADD_OPTIMISTIC_MESSAGE': {
      // 같은 clientId·id 의 임시 메시지가 이미 있으면 중복 추가하지 않는다 (내 메시지라 배너 알림 없음)
      const already = state.messages.some(
        (m) => m.id === action.message.id || (action.message.clientId && m.clientId === action.message.clientId),
      );
      if (already) return state;
      return { ...state, messages: sortMessages([...state.messages, action.message]) };
    }

    case 'FAIL_OPTIMISTIC_MESSAGE': {
      return {
        ...state,
        messages: state.messages.filter((m) => m.clientId !== action.clientId),
        lastSendError: { clientId: action.clientId, at: action.at },
      };
    }

    case 'SYNC_MEMBERS': {
      const existing = new Map(state.members.map((m) => [m.id, m] as const));
      const members = action.members.map((m) => {
        const prev = existing.get(m.id);
        if (!prev) return m;
        // 이름·아바타·테두리 링은 DB(room_members)가 기준이다. DB에 없는 감정만 로컬 값을 유지한다.
        return { ...m, emotion: prev.emotion ?? m.emotion };
      });
      return { ...state, members };
    }

    case 'SYNC_ROOM_ROW': {
      return {
        ...state,
        room: mapLiveRoom(action.row, state.room, action.code, state.room.replyLength),
      };
    }

    default:
      return state;
  }
}

export interface RoomContextValue {
  state: RoomState;
  room: Room;
  members: Member[];
  messages: Message[];
  artifacts: Record<string, Artifact>;
  me: Member;
  trial: TrialStatus;
  /** 상단 새 채팅 배너용 마지막 수신 메시지 (내가 아닌 다른 사람·AI 의 새 메시지에만 설정) */
  lastIncoming?: IncomingMessageNotice;
  /** 라이브 방 스냅샷을 기다리는 중인지 (데모 멤버가 전혀 없는 빈 상태) */
  isLoadingLive: boolean;
  /** 실제 Supabase 라이브 방에 연결됐는지 — false 면 로컬 데모 모드(가짜 AI 입장 시뮬레이션 등 허용) */
  isLiveMode: boolean;
  dispatch: React.Dispatch<RoomAction>;
  sendMessage: (text: string, locale: Locale, emotion?: EmotionId, attachments?: MessageAttachment[]) => void;
  setEmotion: (memberId: string, emotion: EmotionId) => void;
  addMember: (member: Member) => boolean;
  removeMember: (memberId: string) => Promise<boolean>;
  /** 지금 내보내기(DB RPC) 진행 중인 멤버 id — 중복 클릭 방지·로딩 표시용 */
  kickingMemberId: string | null;
  /** 로컬 미리보기 전용 — DB 저장 없이 방 상태에만 반영한다 (모달에서 고르는 중 / 취소 시 되돌리기) */
  previewProfile: (memberId: string, patch: ProfilePatch) => void;
  /** 내 프로필 저장(로컬 + 라이브 DB) */
  updateProfile: (patch: ProfilePatch) => Promise<boolean>;
  /** 대상 멤버 프로필 저장(본인 또는 호스트가 AI 멤버) — 로컬 + 라이브 DB(update_member_profile RPC) */
  updateMemberProfile: (memberId: string, patch: ProfilePatch) => Promise<boolean>;
  setBackground: (patch: Partial<BackgroundSettings>) => void;
  setRoomTitle: (title: string) => void;
  toggleTranslate: () => void;
  setTranslate: (enabled: boolean) => void;
  setReplyLength: (length: ReplyLength) => void;
  toggleReplyLength: () => void;
  /** 라이브 방 가벼운 새로고침 — 페이지 전체를 다시 불러오지 않고 rooms·room_members·messages
   * 최신 스냅샷만 Supabase에서 바로 다시 읽어 반영한다(HYDRATE_LIVE). 연결이 없으면 false.
   */
  refreshLive: () => Promise<boolean>;
  /** 마지막 낙관적 전송 실패 — Composer 가 잠깐 안내를 띄우는 데 쓴다 */
  lastSendError?: { clientId: string; at: number };
  /** room-files 저장 경로(storagePath)로 새 서명 URL 발급 — 만료된 동영상·파일을 다시 불러올 때 사용 */
  resolveAttachmentUrl: (storagePath: string) => Promise<string | null>;
}

const RoomContext = createContext<RoomContextValue | null>(null);

export function RoomProvider({
  children,
  initialState,
}: {
  children: React.ReactNode;
  initialState?: RoomState;
}) {
  const { locale } = useI18n();
  const [state, dispatch] = useReducer(
    roomReducer,
    initialState,
    (init): RoomState => {
      const base =
        init ??
        (detectLiveBoot(false)
          ? initLiveLoadingState(Date.now(), locale)
          : initRoomState(Date.now(), DEFAULT_ROOM_AGE_MS, locale));
      if (init) return base; // initialState 주입(테스트·프리셋)은 그대로
      // 새로고침 후에도 localStorage 에 저장한 글씨 크기(작게·보통·크게·아주 크게)를 유지한다
      return {
        ...base,
        room: {
          ...base.room,
          background: { ...base.room.background, fontSize: loadStoredFontSize() },
        },
      };
    },
  );
  // trial 은 1분 간격(또는 room_created_at 변경 시)으로만 다시 계산한다.
  // 예전에는 useNow(1000) 이 매초 컨텍스트 값을 바꿔 화면 전체(모든 탭·아바타·말풍선)가
  // 1초마다 리렌더됐다. 지금은 초 단위 카운트다운 UI 자체가 없고(제거), 1분 간격으로
  // 24시간·1시간 임박 경고와 만료(읽기 전용) 상태만 갱신한다.
  const minuteNow = useNow(60_000);
  const trial = useMemo(
    () => getTrialStatus(state.room.room_created_at, minuteNow),
    [state.room.room_created_at, minuteNow],
  );

  // 라이브(실시간 DB) 연결 — initialState(테스트·프리셋)가 있거나 테스트 런타임이면 로컬 데모 유지
  const liveRef = useRef<LiveRoomConnection | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  // 배경 저장(update_room_background) — 호스트가 바꾼 배경을 DB에 순서대로 저장하고,
  // 저장 중에는 늦게 도착한 이전 스냅샷·Realtime 행이 화면의 최신 배경을 되돌리지 않게 막는다.
  const pendingBackgroundRef = useRef<{ seq: number; background: BackgroundSettings } | null>(null);
  const backgroundSeqRef = useRef(0);
  /** DB에 마지막으로 반영된(= 확인된) 배경 — 저장 실패 시 되돌릴 값 */
  const serverBackgroundRef = useRef<BackgroundSettings>(state.room.background);
  /** 같은 배경 저장 요청을 직렬화하는 체인 (빠른 연속 변경이 순서 뒤집혀 저장되지 않게) */
  const backgroundSaveChainRef = useRef<Promise<void>>(Promise.resolve());
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const initialRoomRef = useRef(state.room);
  const connectNameRef = useRef(
    state.members.find((m) => m.id === ME_ID)?.name ?? defaultNicknameFor(locale, true),
  );
  const [, setLiveStatus] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>('idle');
  const meId = state.meId ?? ME_ID;

  useEffect(() => {
    if (!detectLiveBoot(Boolean(initialState))) return;
    const config = getSupabasePublicConfig();
    const search = window.location.search;
    const code = resolveLiveRoomCode(search);
    // ?as=ai&token=<token> 이면 외부 AI 게스트(role='ai', ai_kind='dialogue')로 합류한다.
    const aiInvite = resolveAiInvite(search);
    let cancelled = false;
    let pendingNameUpdate: string | null = null;
    const fallbackToDemo = () => {
      if (cancelled) return;
      // 이미 라이브 스냅샷으로 채워졌으면 FALLBACK_DEMO 리듀서가 그대로 유지한다.
      dispatch({ type: 'FALLBACK_DEMO', now: Date.now(), locale: localeRef.current });
    };

    connectLiveRoom({
      url: config.url,
      anonKey: config.anonKey,
      code,
      nickname: connectNameRef.current,
      aiInvite,
      callbacks: {
        onSnapshot: (snap) => {
          if (cancelled) return;
          const fallback = initialRoomRef.current;
          const mappedRoom = mapLiveRoom(snap.room, fallback, code, fallback.replyLength);
          if (pendingBackgroundRef.current) {
            // 아직 DB에 저장 중인 배경이 있으면 스냅샷의 이전 배경으로 덮어쓰지 않는다
            mappedRoom.background = { ...stateRef.current.room.background };
          } else {
            serverBackgroundRef.current = mappedRoom.background;
          }
          const mappedMembers = snap.members.map(mapLiveMember).map((m) => {
            if (m.id !== snap.meMemberId) return m;
            const localized = localizedDefaultNickname(
              m.name,
              localeRef.current,
              Boolean(m.isOwner),
            );
            if (localized && localized !== m.name) {
              pendingNameUpdate = localized;
              return { ...m, name: localized };
            }
            return m;
          });
          // 서버 스냅샷에 이미 없는 내보내기 id 는 추적을 끝내고, 아직 남아 있는(늦게 도착한 스냅샷) id 는 숨긴다.
          const serverIds = new Set(snap.members.map((r) => r.id));
          for (const id of Array.from(kickingIdsRef.current)) {
            if (!serverIds.has(id)) kickingIdsRef.current.delete(id);
          }
          dispatch({
            type: 'HYDRATE_LIVE',
            room: mappedRoom,
            members: filterOutKickedMembers(mappedMembers, kickingIdsRef.current),
            messages: snap.messages.map(mapLiveMessage),
            meId: snap.meMemberId,
          });
        },
        onMessage: (row: LiveMessageRow, clientId?: string) => {
          if (!cancelled) dispatch({ type: 'UPSERT_MESSAGE', message: mapLiveMessage(row), clientId });
        },
        onMembers: (rows: LiveMemberRow[]) => {
          if (cancelled) return;
          const serverIds = new Set(rows.map((r) => r.id));
          for (const id of Array.from(kickingIdsRef.current)) {
            if (!serverIds.has(id)) kickingIdsRef.current.delete(id);
          }
          const visible = filterOutKickedMembers(rows, kickingIdsRef.current).map(mapLiveMember);
          dispatch({ type: 'SYNC_MEMBERS', members: visible });
        },
        onRoom: (row: LiveRoomRow) => {
          if (cancelled) return;
          const rowBg = parseStoredBackground(row.background);
          if (rowBg) serverBackgroundRef.current = rowBg;
          const pending = pendingBackgroundRef.current;
          if (pending && !(rowBg && sameStoredBackground(rowBg, pending.background))) {
            // 내 배경 저장이 아직 반영되지 않은 이전 행 — 배경은 로컬 최신값을 유지한다
            dispatch({ type: 'SYNC_ROOM_ROW', row: { ...row, background: undefined }, code });
            return;
          }
          if (pending) pendingBackgroundRef.current = null;
          dispatch({ type: 'SYNC_ROOM_ROW', row, code });
        },
        onStatus: (status) => {
          if (cancelled) return;
          setLiveStatus(status);
          if (status === 'disconnected') fallbackToDemo();
        },
      },
    })
      .then((conn) => {
        if (!conn) {
          // 연결 실패(오프라인 등): 기존 로컬 데모 상태로 안전하게 계속 동작한다.
          fallbackToDemo();
          return;
        }
        if (cancelled) {
          conn.disconnect();
          return;
        }
        liveRef.current = conn;
        if (pendingNameUpdate) void conn.updateDisplayName(pendingNameUpdate);
      })
      .catch(() => {
        // 오프라인·연결 실패: 기존 로컬 데모 상태로 안전하게 계속 동작한다.
        fallbackToDemo();
      });

    return () => {
      cancelled = true;
      const conn = liveRef.current;
      liveRef.current = null;
      conn?.disconnect();
    };
  }, [initialState]);

  // 기본 닉네임(호스트/참여자)만 상단 언어 전환에 맞춰 즉시 바뀌게 한다. 직접 수정한 닉네임은 유지한다.
  const currentMe = state.members.find((m) => m.id === meId);
  useEffect(() => {
    if (!currentMe) return;
    const nextName = localizedDefaultNickname(currentMe.name, locale, Boolean(currentMe.isOwner));
    if (!nextName || nextName === currentMe.name) return;
    connectNameRef.current = nextName;
    dispatch({ type: 'UPDATE_PROFILE', memberId: currentMe.id, patch: { name: nextName } });
    const conn = liveRef.current;
    if (conn) void conn.updateDisplayName(nextName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, currentMe?.id, currentMe?.name, currentMe?.isOwner]);

  // 내보내기 진행 중인 멤버 id — 낙관적 제거 후 서버 응답을 기다리는 동안
  // 늦게 도착한 스냅샷·실시간 갱신(SYNC_MEMBERS)이 멤버를 되살리지 않게 막는 필터로도 쓴다.
  const kickingIdsRef = useRef<Set<string>>(new Set());
  const [kickingMemberId, setKickingMemberId] = useState<string | null>(null);

  const optimisticSeqRef = useRef(0);
  const sendMessage = useCallback(
    (text: string, locale: Locale, emotion?: EmotionId, attachments?: MessageAttachment[]) => {
      const trimmed = text.trim();
      const rawAttachments = attachments && attachments.length > 0 ? attachments : undefined;
      // localFile(브라우저 File/Blob)은 상태·DB에 남기지 않는다 — 라이브 업로드에만 쓰고 벗긴다
      const plainAttachments = rawAttachments?.map(stripLocalAttachment);
      const conn = liveRef.current;
      if (conn) {
        if (!trimmed && !rawAttachments) return;
        const firstAtt = rawAttachments?.[0];
        const attachmentMarker = firstAtt?.kind === 'video' ? '🎬' : '📎';
        const body = trimmed || `${attachmentMarker} ${firstAtt?.name ?? '첨부'}`;
        const current = stateRef.current;
        const parsed = parseMentions(trimmed, current.members);
        // 카톡식 낙관적 UI: DB insert(해외 리전 왕복 1~1.5초)를 기다리지 않고
        // 임시 메시지(clientId)를 0ms 로 바로 추가해 말풍선이 즉시 보이게 한다.
        optimisticSeqRef.current += 1;
        const clientId = `client_${Date.now().toString(36)}_${optimisticSeqRef.current}`;
        const optimistic: Message = {
          id: `pending_${clientId}`,
          roomId: current.room.id,
          memberId: currentMeId(current),
          body,
          originalLang: locale,
          emotion,
          mentionedIds: parsed.memberIds,
          attachments: plainAttachments,
          createdAt: new Date().toISOString(),
          clientId,
          pending: true,
        };
        dispatch({ type: 'ADD_OPTIMISTIC_MESSAGE', message: optimistic });
        // 로컬 blob: 미리보기/다운로드 URL — 실제 행으로 교체되거나 실패하면 해제한다
        const localBlobUris = (rawAttachments ?? [])
          .map((a) => a.uri)
          .filter((u): u is string => isBlobUri(u));
        const failSend = async (uploadedPaths: string[]) => {
          if (uploadedPaths.length > 0) {
            await Promise.all(
              uploadedPaths.map((p) => conn.deleteRoomFile(p).catch(() => false)),
            );
          }
          localBlobUris.forEach(revokeObjectUrl);
          dispatch({ type: 'FAIL_OPTIMISTIC_MESSAGE', clientId, at: Date.now() });
        };
        const run = async () => {
          let finalAttachments = plainAttachments;
          const uploadedPaths: string[] = [];
          // 1) 동영상·파일(웹 사진 포함)은 Supabase Storage room-files 버킷에 먼저 올린다
          if (rawAttachments?.some((a) => a.localFile)) {
            const uploaded = await Promise.all(
              rawAttachments.map(async (att): Promise<MessageAttachment | null> => {
                if (!att.localFile) return stripLocalAttachment(att);
                const res = await conn.uploadRoomFile({
                  data: att.localFile,
                  fileName: att.name,
                  mimeType: att.mimeType,
                });
                if (!res) return null;
                uploadedPaths.push(res.storagePath);
                return {
                  ...stripLocalAttachment(att),
                  storagePath: res.storagePath,
                  // blob: 대신 서명 URL 저장 (서명 URL이 비면 storagePath 로 나중에 발급)
                  uri: res.signedUrl || undefined,
                };
              }),
            );
            if (uploaded.some((a) => a === null)) {
              await failSend(uploadedPaths);
              return;
            }
            finalAttachments = uploaded as MessageAttachment[];
          }
          // 2) 메시지 행 insert — 성공하면 onMessage(row, clientId) → UPSERT_MESSAGE 가 임시 메시지를 교체
          let ok = false;
          try {
            ok = await conn.sendMessage({
              body,
              locale,
              emotion,
              mentionedMemberIds: parsed.memberIds,
              attachments: finalAttachments,
              clientId,
            });
          } catch {
            ok = false;
          }
          if (!ok) {
            await failSend(uploadedPaths);
            return;
          }
          // 실제 행(signedUrl)으로 바뀐 뒤 로컬 blob: 미리보기 URL을 조금 늦게 해제한다
          setTimeout(() => localBlobUris.forEach(revokeObjectUrl), 5000);
        };
        void run().catch(() => {
          void failSend([]);
        });
        return;
      }
      dispatch({
        type: 'SEND_MESSAGE',
        text,
        locale,
        emotion,
        attachments: plainAttachments,
        now: Date.now(),
        withDemoReplies: true,
      });
    },
    [],
  );

  const setEmotion = useCallback((memberId: string, emotion: EmotionId) => {
    dispatch({ type: 'SET_EMOTION', memberId, emotion });
  }, []);

  const addMember = useCallback(
    (member: Member) => {
      if (member.kind === 'dialogue_ai' && !canAddDialogueAI(state.members).allowed) {
        return false;
      }
      if (state.members.some((m) => m.id === member.id)) return false;
      dispatch({ type: 'ADD_MEMBER', member });
      return true;
    },
    [state.members],
  );

  const removeMember = useCallback(
    async (memberId: string): Promise<boolean> => {
      const current = stateRef.current;
      const activeMeId = liveRef.current?.meMemberId ?? meId;
      if (!canRemoveMember(current.members, activeMeId, memberId)) return false;
      const conn = liveRef.current;
      // kick_room_member RPC 는 Supabase room_members 행(UUID)만 대상으로 한다.
      // 데모 샘플처럼 DB에 없는 로컬 전용 ID(루나·코코·모모 등)는 서버 호출 없이 로컬에서 즉시 제거한다.
      const needsServerKick = Boolean(conn && isRemoteMemberId(memberId));
      if (needsServerKick && kickingIdsRef.current.has(memberId)) return false; // 이미 내보내는 중 (중복 클릭 방지)

      const index = current.members.findIndex((m) => m.id === memberId);
      const target = current.members[index];

      // 1) 클릭 즉시 로컬 목록에서 뺀다 → 참여자 관리 모달과 홈 참여자 그리드가 0ms 로 갱신된다.
      if (needsServerKick) kickingIdsRef.current.add(memberId);
      dispatch({ type: 'REMOVE_MEMBER', memberId });
      if (!needsServerKick) return true;

      // 2) DB 반영(kick_room_member RPC) — 실패하면 방금 지운 멤버를 원래 자리로 되돌린다(롤백).
      setKickingMemberId(memberId);
      try {
        const ok = await conn!.kickMember(memberId);
        if (!ok) {
          kickingIdsRef.current.delete(memberId);
          if (target) dispatch({ type: 'RESTORE_MEMBER', member: target, index: Math.max(index, 0) });
          return false;
        }
        // 성공: 최신 멤버 목록 재조회는 kickMember 가 백그라운드로 돌린다.
        // (응답이 늦거나 실패해도 이미 사라진 화면은 그대로 유지된다)
        return true;
      } finally {
        setKickingMemberId((prev) => (prev === memberId ? null : prev));
      }
    },
    [meId],
  );

  const previewProfile = useCallback((memberId: string, patch: ProfilePatch) => {
    const current = stateRef.current;
    const activeMeId = liveRef.current?.meMemberId ?? current.meId ?? ME_ID;
    if (!canEditMember(current.members, activeMeId, memberId)) return;
    dispatch({ type: 'UPDATE_PROFILE', memberId, patch });
  }, []);

  const updateMemberProfile = useCallback(async (memberId: string, patch: ProfilePatch): Promise<boolean> => {
    const current = stateRef.current;
    const activeMeId = liveRef.current?.meMemberId ?? current.meId ?? ME_ID;
    if (!canEditMember(current.members, activeMeId, memberId)) return false;
    const prev = current.members.find((m) => m.id === memberId);
    dispatch({ type: 'UPDATE_PROFILE', memberId, patch });

    const conn = liveRef.current;
    // 로컬 데모 모드이거나 DB에 없는 로컬 전용 멤버(데모 샘플 등)는 방 상태만 바꾼다.
    if (!conn || !isRemoteMemberId(memberId)) return true;

    // 멤버 필드 → RPC jsonb 패치(display_name · avatar_url · avatar_ring)
    const input: LiveMemberProfileInput = {};
    if (patch.name !== undefined) input.displayName = patch.name.trim();
    if ('avatarUri' in patch) {
      if (!patch.avatarUri) input.avatarUrl = null; // 기본 아바타로 복원
      else if (isPersistableAvatarUri(patch.avatarUri)) input.avatarUrl = patch.avatarUri.trim();
      // 저장 불가능한 URI(예: 네이티브 file:// 원본)는 DB에 보내지 않고 로컬 미리보기만 유지한다.
    }
    if ('avatarRing' in patch) input.avatarRing = patch.avatarRing ?? null;
    const ok = await conn.updateMemberProfile(memberId, input);
    if (!ok && prev) {
      // DB 저장 실패 시 낙관적으로 바꾼 로컬 상태를 되돌린다.
      dispatch({
        type: 'UPDATE_PROFILE',
        memberId,
        patch: {
          name: prev.name,
          avatarUri: prev.avatarUri,
          avatarRing: prev.avatarRing,
          emotion: prev.emotion,
        },
      });
    }
    return ok;
  }, []);

  const updateProfile = useCallback(
    (patch: ProfilePatch) => {
      const activeMeId = liveRef.current?.meMemberId ?? stateRef.current.meId ?? meId;
      return updateMemberProfile(activeMeId, patch);
    },
    [meId, updateMemberProfile],
  );

  const setBackground = useCallback((patch: Partial<BackgroundSettings>) => {
    if (patch.fontSize) saveStoredFontSize(patch.fontSize);
    const prev = stateRef.current.room.background;
    const next: BackgroundSettings = { ...prev, ...patch };
    dispatch({ type: 'SET_BACKGROUND', patch });

    const conn = liveRef.current;
    if (!conn) return;
    // 글씨 크기(fontSize)는 기기별 읽기 설정이라 DB로 동기화하지 않는다
    const patchKeys = Object.keys(patch);
    if (patchKeys.length === 0 || patchKeys.every((key) => key === 'fontSize')) return;
    // rooms.background 는 호스트(방장)만 수정할 수 있다 (RPC도 is_room_owner 로 검증) — 참여자는 로컬 미리보기만
    const activeMeId = liveRef.current?.meMemberId ?? stateRef.current.meId ?? '';
    const meMember = stateRef.current.members.find((m) => m.id === activeMeId);
    if (!meMember?.isOwner) return;
    // 저장 불가 URI(blob:·file://·너무 큰 data URL)는 DB에 보내지 않고 로컬 미리보기만 유지한다
    if (!isBackgroundPersistable(next) || sameStoredBackground(prev, next)) return;

    backgroundSeqRef.current += 1;
    const seq = backgroundSeqRef.current;
    pendingBackgroundRef.current = { seq, background: next };
    const rollback = () => {
      if (seq !== backgroundSeqRef.current) return; // 더 최신 변경이 있으면 그 요청 결과가 반영
      pendingBackgroundRef.current = null;
      const fallback = serverBackgroundRef.current;
      dispatch({
        type: 'SET_BACKGROUND',
        patch: { ...fallback, fontSize: stateRef.current.room.background.fontSize },
      });
    };
    // 빠른 연속 변경(폰트 5종 연타 등)이 순서 뒤집혀 DB에 남지 않게 요청을 직렬화한다
    backgroundSaveChainRef.current = backgroundSaveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        if (seq !== backgroundSeqRef.current) return; // 더 새로운 변경이 대기 중이면 건너뜀
        const ok = await conn.updateRoomBackground(next);
        if (seq !== backgroundSeqRef.current) return;
        if (ok) {
          pendingBackgroundRef.current = null;
        } else {
          rollback();
        }
      });
  }, []);

  const setRoomTitle = useCallback((title: string) => {
    const trimmed = title.trim();
    const conn = liveRef.current;
    if (conn) {
      if (!trimmed || trimmed.length > ROOM_TITLE_MAX) return;
      void conn.updateRoomTitle(trimmed).then((ok) => {
        if (ok) dispatch({ type: 'SET_ROOM_TITLE', title: trimmed });
      });
      return;
    }
    dispatch({ type: 'SET_ROOM_TITLE', title });
  }, []);

  const toggleTranslate = useCallback(() => dispatch({ type: 'TOGGLE_TRANSLATE' }), []);
  const setTranslate = useCallback(
    (enabled: boolean) => dispatch({ type: 'SET_TRANSLATE', enabled }),
    [],
  );
  const setReplyLength = useCallback(
    (length: ReplyLength) => dispatch({ type: 'SET_REPLY_LENGTH', length }),
    [],
  );
  const toggleReplyLength = useCallback(() => dispatch({ type: 'TOGGLE_REPLY_LENGTH' }), []);

  const refreshLive = useCallback(async (): Promise<boolean> => {
    const conn = liveRef.current;
    if (!conn) return false;
    try {
      return await conn.refreshSnapshot();
    } catch {
      return false;
    }
  }, []);

  const resolveAttachmentUrl = useCallback(async (storagePath: string): Promise<string | null> => {
    const conn = liveRef.current;
    if (!conn || !storagePath) return null;
    try {
      return await conn.resolveAttachmentUrl(storagePath);
    } catch {
      return null;
    }
  }, []);

  const me = useMemo(
    () => state.members.find((m) => m.id === meId) ?? state.members[0] ?? EMPTY_ME,
    [state.members, meId],
  );

  const value = useMemo<RoomContextValue>(
    () => ({
      state,
      room: state.room,
      members: state.members,
      messages: state.messages,
      artifacts: state.artifacts,
      me,
      trial,
      lastIncoming: state.lastIncoming,
      lastSendError: state.lastSendError,
      isLoadingLive: Boolean(state.isLoadingLive),
      isLiveMode: Boolean(state.meId),
      dispatch,
      sendMessage,
      setEmotion,
      addMember,
      removeMember,
      kickingMemberId,
      previewProfile,
      updateProfile,
      updateMemberProfile,
      setBackground,
      setRoomTitle,
      toggleTranslate,
      setTranslate,
      setReplyLength,
      toggleReplyLength,
      refreshLive,
      resolveAttachmentUrl,
    }),
    [
      state,
      me,
      trial,
      state.meId,
      sendMessage,
      setEmotion,
      addMember,
      removeMember,
      kickingMemberId,
      previewProfile,
      updateProfile,
      updateMemberProfile,
      setBackground,
      setRoomTitle,
      toggleTranslate,
      setTranslate,
      setReplyLength,
      toggleReplyLength,
      refreshLive,
      resolveAttachmentUrl,
    ],
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('useRoom must be used inside RoomProvider');
  return ctx;
}
