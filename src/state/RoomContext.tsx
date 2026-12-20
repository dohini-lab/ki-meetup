import React, { createContext, useCallback, useContext, useMemo, useReducer } from 'react';

import { getTrialStatus, canAddDialogueAI, type TrialStatus } from '../domain/pricing';
import { MAX_AI_AUTO_TURNS, parseMentions, resolveResponders } from '../domain/mentions';
import { validateNickname } from '../domain/nickname';
import { generateDemoReply, normalizeReplyLength } from '../domain/replyLength';
import { useNow } from '../hooks/useNow';
import {
  createDemoState,
  DEFAULT_ROOM_AGE_MS,
  DEMO_ROOM_ID,
  ME_ID,
  type DemoState,
} from '../domain/mockData';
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
  /** 로컬 리듀서 ID 카운터 */
  seq: number;
}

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
  | {
      type: 'UPDATE_PROFILE';
      memberId: string;
      patch: Partial<Pick<Member, 'name' | 'avatarUri' | 'avatarRing' | 'color' | 'emotion'>>;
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
  | { type: 'RESET_DEMO'; now: number; roomAgeMs?: number };

export function initRoomState(nowMs: number = Date.now(), roomAgeMs: number = DEFAULT_ROOM_AGE_MS): RoomState {
  const base = createDemoState(nowMs, roomAgeMs);
  // 데모 메시지(msg_1…)와 새 메시지 id가 겹치지 않도록 기존 최대 번호에서 seq를 시작한다
  const maxExistingSeq = base.messages.reduce((max, message) => {
    const match = /^msg_(\d+)$/.exec(message.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return { ...base, seq: maxExistingSeq };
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
        memberId: ME_ID,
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

      // 로컬 데모 응답 생성: 응답 대상 대화 AI마다 현재 답변 길이 설정(절약형/일반형)으로 1건씩
      if (action.withDemoReplies) {
        const responders = result.responderIds.slice(0, MAX_AI_AUTO_TURNS);
        responders.forEach((responderId, index) => {
          const responder = state.members.find((m) => m.id === responderId);
          if (!responder || responder.kind !== 'dialogue_ai') return;
          const reply = nextId(nextSeq, 'msg');
          nextSeq = reply.seq;
          messages.push({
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
          });
        });
      }

      return { ...state, seq: nextSeq, messages };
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
        if (!decision.allowed) return state; // 4명째부터는 유료 플랜 (결제 미연결)
      }
      return { ...state, members: [...state.members, action.member] };
    }

    case 'REMOVE_MEMBER': {
      const target = state.members.find((m) => m.id === action.memberId);
      if (!target) return state;
      if (target.kind === 'human') return state; // 사람 멤버는 이 데모에서 내보내기 대상이 아님
      return { ...state, members: state.members.filter((m) => m.id !== action.memberId) };
    }

    case 'UPDATE_PROFILE': {
      if (action.memberId !== ME_ID) return state;
      if (action.patch.name !== undefined && !validateNickname(action.patch.name).valid) {
        return state; // UI에서 이미 막지만 리듀서에서도 이중 검증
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
      const fresh = initRoomState(action.now, action.roomAgeMs ?? DEFAULT_ROOM_AGE_MS);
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
  dispatch: React.Dispatch<RoomAction>;
  sendMessage: (text: string, locale: Locale, emotion?: EmotionId, attachments?: MessageAttachment[]) => void;
  setEmotion: (memberId: string, emotion: EmotionId) => void;
  addMember: (member: Member) => boolean;
  removeMember: (memberId: string) => void;
  updateProfile: (patch: Partial<Pick<Member, 'name' | 'avatarUri' | 'avatarRing' | 'color' | 'emotion'>>) => void;
  setBackground: (patch: Partial<BackgroundSettings>) => void;
  setRoomTitle: (title: string) => void;
  toggleTranslate: () => void;
  setTranslate: (enabled: boolean) => void;
  setReplyLength: (length: ReplyLength) => void;
  toggleReplyLength: () => void;
}

const RoomContext = createContext<RoomContextValue | null>(null);

export function RoomProvider({
  children,
  initialState,
}: {
  children: React.ReactNode;
  initialState?: RoomState;
}) {
  const [state, dispatch] = useReducer(roomReducer, initialState, (init) => init ?? initRoomState());
  const now = useNow(1000);
  const trial = useMemo(
    () => getTrialStatus(state.room.room_created_at, now),
    [state.room.room_created_at, now],
  );

  const sendMessage = useCallback(
    (text: string, locale: Locale, emotion?: EmotionId, attachments?: MessageAttachment[]) => {
      dispatch({ type: 'SEND_MESSAGE', text, locale, emotion, attachments, now: Date.now(), withDemoReplies: true });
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

  const removeMember = useCallback((memberId: string) => {
    dispatch({ type: 'REMOVE_MEMBER', memberId });
  }, []);

  const updateProfile = useCallback(
    (patch: Partial<Pick<Member, 'name' | 'avatarUri' | 'avatarRing' | 'color' | 'emotion'>>) => {
      dispatch({ type: 'UPDATE_PROFILE', memberId: ME_ID, patch });
    },
    [],
  );

  const setBackground = useCallback((patch: Partial<BackgroundSettings>) => {
    dispatch({ type: 'SET_BACKGROUND', patch });
  }, []);

  const setRoomTitle = useCallback((title: string) => {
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

  const me = useMemo(
    () => state.members.find((m) => m.id === ME_ID) ?? state.members[0]!,
    [state.members],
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
      dispatch,
      sendMessage,
      setEmotion,
      addMember,
      removeMember,
      updateProfile,
      setBackground,
      setRoomTitle,
      toggleTranslate,
      setTranslate,
      setReplyLength,
      toggleReplyLength,
    }),
    [
      state,
      me,
      trial,
      sendMessage,
      setEmotion,
      addMember,
      removeMember,
      updateProfile,
      setBackground,
      setRoomTitle,
      toggleTranslate,
      setTranslate,
      setReplyLength,
      toggleReplyLength,
    ],
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('useRoom must be used inside RoomProvider');
  return ctx;
}
