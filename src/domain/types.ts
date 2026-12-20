/**
 * Ki-Meetup 1차 MVP 공용 타입.
 * Supabase 테이블(rooms / room_members / messages / artifacts / invites)과 1:1로 맞춘다.
 */

import type { AvatarRingId } from './avatar';

export type Locale = 'ko' | 'en' | 'ja' | 'es';

/** room_members.role — 사람 · 대화 AI · 도구 AI */
export type MemberRole = 'human' | 'dialogue_ai' | 'tool_ai';

export type EmotionId = 'happy' | 'thinking' | 'fire' | 'laugh' | 'touched' | 'sleepy';

/** 답변 길이 선택 — 절약형(한 줄로 짧게) / 일반형(보통 길이) */
export type ReplyLength = 'concise' | 'normal';

export type FontId = 'noto' | 'pretendard' | 'nanum' | 'jua' | 'montserrat';

/** 글씨 크기 4단계 — 1단계(1.0x · 14px) · 2단계(1.14x · 16px) · 3단계(1.29x · 18px) · 4단계(1.43x · 20px) */
export type FontSizeOption = 'level1' | 'level2' | 'level3' | 'level4';

export interface Member {
  id: string;
  kind: MemberRole;
  name: string;
  /** 아바타 사진(갤러리에서 고른 1:1 이미지). 없으면 기본 실루엣 아바타 */
  avatarUri?: string;
  /** 아바타 꾸미기: 테두리 컬러 링 */
  avatarRing?: AvatarRingId;
  /** 레거시 색상(아바타는 Avatar 컴포넌트가 링·기본값으로 렌더) */
  color: string;
  emotion?: EmotionId;
  isOwner?: boolean;
  /** AI가 주로 쓰는 언어 (번역 데모용) */
  language?: Locale;
  /** 도구 AI 전용: 실행 1회당 차감 크레딧. 대화 AI·사람은 undefined */
  creditsPerRun?: number;
  /** 외부 AI 초대 URL로 합류한 멤버 */
  external?: boolean;
}

export type MessageTranslations = Partial<Record<Locale, string>>;

/** 메시지에 함께 보내는 첨부 (사진 썸네일 · 동영상 · 파일명/크기) */
export interface MessageAttachment {
  id: string;
  /** image: 사진 썸네일 · video: 인라인 플레이어 · file: 파일 카드 */
  kind: 'image' | 'file' | 'video';
  name: string;
  mimeType?: string;
  /** 바이트. 알 수 없으면 0 */
  sizeBytes: number;
  /** 사진 미리보기 · 동영상 재생 · 파일 열기용 URI (data URI · blob: · Supabase 서명 URL) */
  uri?: string;
  /**
   * Supabase Storage `room-files` 버킷에 업로드된 경로({room_id}/{uuid}/{filename}).
   * 라이브 방에서 동영상·파일(웹 사진 포함) 업로드 후 저장되며, 서명 URL이 만료되면 이 경로로 다시 발급한다.
   */
  storagePath?: string;
  /**
   * 업로드 전 브라우저 원본 File/Blob — 라이브 방에서 Storage로 올릴 때만 쓰는 클라이언트 전용 값.
   * DB(messages.attachments)에는 절대 저장하지 않는다 (src/lib/liveRoom.ts sanitizeAttachments).
   */
  localFile?: Blob;
}

export interface Message {
  id: string;
  roomId: string;
  memberId: string;
  body: string;
  originalLang: Locale;
  /** 원문은 그대로 두고 번역은 부가 레이어로만 저장 (실패 시 원문 표시) */
  translations?: MessageTranslations;
  emotion?: EmotionId;
  mentionedIds?: string[];
  artifactId?: string;
  attachments?: MessageAttachment[];
  createdAt: string;
  /** 멘션 규칙으로 계산된 응답 대상 (로컬 데모 표시용) */
  responderIds?: string[];
  respondMode?: 'targeted' | 'all' | 'natural' | 'none';
  /**
   * 낙관적 UI 전용 — 라이브 전송 직후 DB insert 응답을 기다리지 않고 먼저 보여 주는 임시 메시지의 클라이언트 id.
   * DB 실제 행이 도착하면 같은 clientId 의 임시 메시지를 제거하고 실제 행으로 바꾼다.
   */
  clientId?: string;
  /** true면 아직 DB insert 응답을 기다리는 중인 낙관적 메시지 */
  pending?: boolean;
}

export type ArtifactKind = 'html' | 'mini_app' | 'file';

export interface Artifact {
  id: string;
  roomId: string;
  messageId?: string;
  createdByMemberId: string;
  title: string;
  kind: ArtifactKind;
  /** 샌드박스에서 실행할 코드 (HTML) */
  code: string;
  runCount: number;
  saved: boolean;
  createdAt: string;
  /** 브릿지(saveResult)로 저장된 결과 JSON */
  savedResult?: string;
}

export type BackgroundSource = 'default' | 'custom';

export interface BackgroundSettings {
  source: BackgroundSource;
  customUri?: string;
  /** 0.5 ~ 1.3 (1 = 원본 밝기) */
  brightness: number;
  /** 0 ~ 0.7 (어두운 오버레이) */
  overlay: number;
  fontId: FontId;
  /** 글씨 크기 단계 (채팅 말풍선 본문 · 입력창 · 방송 스테이지 문구에 적용, localStorage 에도 저장) */
  fontSize: FontSizeOption;
}

export interface Room {
  id: string;
  title: string;
  ownerId: string;
  /** 72시간 무료 체험 카운팅 기준 시각 (Supabase rooms.room_created_at) */
  room_created_at: string;
  inviteCode: string;
  aiInviteToken: string;
  aiInviteTokenRevoked: boolean;
  aiInviteTokenUses: number;
  /** 요금 플랜 — 무료 한도 표기: 사람 (n/2) · AI 게스트 (n/2), Pro: 10/6 */
  plan?: 'free' | 'pro';
  language: Locale | 'auto';
  translateEnabled: boolean;
  /** 답변 길이 설정 (절약형 · 일반형) */
  replyLength: ReplyLength;
  background: BackgroundSettings;
}
