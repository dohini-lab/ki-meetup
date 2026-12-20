/**
 * Ki-Meetup 요금·72시간 카운팅 로직 (work/ki-meetup-pricing-spec.md 기준)
 *  - 무료 체험: 사람 1명 + 대화 AI 2명(총 3명)까지, 방 개설 시각(room_created_at)부터 72시간
 *  - 72시간 만료 후: 읽기 전용(기존 대화 읽기 유지), 계속 사용하려면 유료 전환/구독
 *  - 대화 AI 3명째부터: 즉시 유료
 *  - 도구 AI(클링·힉스필드 등): 대화 AI 인원 수에 미포함, 실행 시 크레딧 별도 차감
 *  - 실제 결제 모듈은 미연결 (초기비용 0원 · 확인된 실현 수익 0원)
 */

import type { Member, MemberRole } from './types';

export const FREE_TRIAL_HOURS = 72;
export const FREE_TRIAL_MS = FREE_TRIAL_HOURS * 3600 * 1000;
/** 무료 체험에 포함되는 대화 AI 수 — 사람 1명 + 대화 AI 2명 = 총 3명 */
export const FREE_DIALOGUE_AI_LIMIT = 2;
/** 무료 플랜 표기 한도 — 사람 2명 · AI 게스트 2명 */
export const FREE_HUMAN_LIMIT = 2;
/** Pro 플랜 표기 한도 — 사람 10명 · AI 게스트 6명 */
export const PRO_HUMAN_LIMIT = 10;
export const PRO_DIALOGUE_AI_LIMIT = 6;
export const WARN_24H_MS = 24 * 3600 * 1000;
export const WARN_1H_MS = 3600 * 1000;

export type RoomPlan = 'free' | 'pro';

export type TrialPhase = 'active' | 'warning_24h' | 'warning_1h' | 'expired';

export type TimeInput = string | number | Date;

export interface TrialStatus {
  createdAtMs: number;
  expiresAtMs: number;
  nowMs: number;
  /** 남은 무료 시간 (0 ~ 72시간) */
  remainingMs: number;
  elapsedMs: number;
  /** 0(갓 개설) ~ 1(만료) 진행률 */
  progress: number;
  expired: boolean;
  readOnly: boolean;
  phase: TrialPhase;
  remainingHours: number;
  remainingMinutes: number;
  remainingSeconds: number;
  show24hBanner: boolean;
  show1hBanner: boolean;
}

export function toMs(value: TimeInput): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return new Date(value).getTime();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function getTrialStatus(roomCreatedAt: TimeInput, now: TimeInput = Date.now()): TrialStatus {
  const createdAtMs = toMs(roomCreatedAt);
  const nowMs = toMs(now);
  const expiresAtMs = createdAtMs + FREE_TRIAL_MS;
  const rawRemaining = expiresAtMs - nowMs;
  const expired = rawRemaining <= 0;
  // 시계 오차로 개설 시각보다 이른 now가 들어와도 최대 72시간으로 고정
  const remainingMs = clamp(rawRemaining, 0, FREE_TRIAL_MS);
  const elapsedMs = FREE_TRIAL_MS - remainingMs;

  let phase: TrialPhase = 'active';
  if (expired) phase = 'expired';
  else if (remainingMs <= WARN_1H_MS) phase = 'warning_1h';
  else if (remainingMs <= WARN_24H_MS) phase = 'warning_24h';

  return {
    createdAtMs,
    expiresAtMs,
    nowMs,
    remainingMs,
    elapsedMs,
    progress: clamp(elapsedMs / FREE_TRIAL_MS, 0, 1),
    expired,
    readOnly: expired,
    phase,
    remainingHours: Math.floor(remainingMs / 3600000),
    remainingMinutes: Math.floor((remainingMs % 3600000) / 60000),
    remainingSeconds: Math.floor((remainingMs % 60000) / 1000),
    show24hBanner: phase === 'warning_24h' || phase === 'warning_1h',
    show1hBanner: phase === 'warning_1h',
  };
}

/** "71:59:59" 형태의 시계 문자열 (시간은 24를 넘길 수 있음) */
export function formatClockHMS(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// ---------------------------------------------------------------------------
// 대화 AI / 도구 AI 인원 정책
// ---------------------------------------------------------------------------

export type MemberKind = Pick<Member, 'kind'> | MemberRole;

export function memberKind(member: MemberKind): MemberRole {
  return typeof member === 'string' ? member : member.kind;
}

export function countDialogueAIs(members: readonly MemberKind[]): number {
  return members.filter((m) => memberKind(m) === 'dialogue_ai').length;
}

export function countHumans(members: readonly MemberKind[]): number {
  return members.filter((m) => memberKind(m) === 'human').length;
}

/** 플랜별 한도 — 무료: 사람 2명 · AI 게스트 2명 / Pro: 사람 10명 · AI 게스트 6명 */
export function getRoomLimits(plan: RoomPlan = 'free'): { human: number; dialogueAi: number } {
  return plan === 'pro'
    ? { human: PRO_HUMAN_LIMIT, dialogueAi: PRO_DIALOGUE_AI_LIMIT }
    : { human: FREE_HUMAN_LIMIT, dialogueAi: FREE_DIALOGUE_AI_LIMIT };
}

export interface ParticipantSummaryCounts {
  human: number;
  humanLimit: number;
  dialogueAi: number;
  dialogueAiLimit: number;
}

/** Home·멤버 관리의 `사람 (n/2) · AI 게스트 (n/2)` 참여자 요약 카운트 */
export function getParticipantSummary(
  members: readonly MemberKind[],
  plan: RoomPlan = 'free',
): ParticipantSummaryCounts {
  const limits = getRoomLimits(plan);
  return {
    human: countHumans(members),
    humanLimit: limits.human,
    dialogueAi: countDialogueAIs(members),
    dialogueAiLimit: limits.dialogueAi,
  };
}

export function countToolAIs(members: readonly MemberKind[]): number {
  return members.filter((m) => memberKind(m) === 'tool_ai').length;
}

export interface DialogueAiCapacity {
  current: number;
  limit: number;
  remainingSlots: number;
  atLimit: boolean;
}

export function getDialogueAiCapacity(members: readonly MemberKind[], plan: RoomPlan = 'free'): DialogueAiCapacity {
  const current = countDialogueAIs(members);
  const limit = getRoomLimits(plan).dialogueAi;
  return {
    current,
    limit,
    remainingSlots: Math.max(0, limit - current),
    atLimit: current >= limit,
  };
}

export interface AddMemberDecision {
  allowed: boolean;
  requiresPaid: boolean;
  countsTowardDialogueLimit: boolean;
}

/** 대화 AI 추가 가능 여부: 2명까지 무료, 3명째부터 유료 (사람 1명 + 대화 AI 2명 = 총 3명) */
export function canAddDialogueAI(members: readonly MemberKind[]): AddMemberDecision {
  const capacity = getDialogueAiCapacity(members);
  return {
    allowed: !capacity.atLimit,
    requiresPaid: capacity.atLimit,
    countsTowardDialogueLimit: true,
  };
}

/** 도구 AI는 대화 인원에 포함되지 않고 항상 추가 가능(실행 시 크레딧 별도) */
export function canAddToolAI(_members: readonly MemberKind[]): AddMemberDecision {
  return { allowed: true, requiresPaid: false, countsTowardDialogueLimit: false };
}

/** 도구 AI 실행 1회당 크레딧. 사람·대화 AI는 0 */
export function getToolAiCreditCost(member: Pick<Member, 'kind' | 'creditsPerRun'>): number {
  if (member.kind !== 'tool_ai') return 0;
  return member.creditsPerRun ?? 0;
}

// ---------------------------------------------------------------------------
// 방 이용 권한 종합
// ---------------------------------------------------------------------------

export type PaywallReason = 'expired' | 'dialogue_ai_limit';

export interface RoomEntitlements {
  readOnly: boolean;
  canSendMessages: boolean;
  dialogueAiCount: number;
  freeDialogueAiLimit: number;
  toolAiCount: number;
  dialogueAiAtLimit: boolean;
  canAddDialogueAiFree: boolean;
  requiresPaidForMoreDialogueAi: boolean;
  toolAiExcludedFromCount: true;
  paywallReasons: PaywallReason[];
}

export function getRoomEntitlements(
  trial: TrialStatus,
  members: readonly MemberKind[],
): RoomEntitlements {
  const capacity = getDialogueAiCapacity(members);
  const paywallReasons: PaywallReason[] = [];
  if (trial.expired) paywallReasons.push('expired');
  if (capacity.atLimit) paywallReasons.push('dialogue_ai_limit');

  return {
    readOnly: trial.readOnly,
    canSendMessages: !trial.expired,
    dialogueAiCount: capacity.current,
    freeDialogueAiLimit: FREE_DIALOGUE_AI_LIMIT,
    toolAiCount: countToolAIs(members),
    dialogueAiAtLimit: capacity.atLimit,
    canAddDialogueAiFree: !capacity.atLimit,
    requiresPaidForMoreDialogueAi: capacity.atLimit,
    toolAiExcludedFromCount: true,
    paywallReasons,
  };
}
