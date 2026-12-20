import { describe, expect, it } from 'vitest';

import {
  canAddDialogueAI,
  canAddToolAI,
  countDialogueAIs,
  countToolAIs,
  FREE_DIALOGUE_AI_LIMIT,
  FREE_TRIAL_HOURS,
  formatClockHMS,
  getDialogueAiCapacity,
  getRoomEntitlements,
  getToolAiCreditCost,
  getTrialStatus,
  toMs,
} from '../pricing';
import type { MemberRole } from '../types';

const HOUR = 3600 * 1000;

function makeMembers(roles: MemberRole[]): { kind: MemberRole }[] {
  return roles.map((kind) => ({ kind }));
}

describe('72시간 무료 체험 카운팅 (room_created_at 기준)', () => {
  const created = '2026-12-20T00:00:00.000Z';
  const createdMs = toMs(created);

  it('방 개설 직후: 72시간 남음, active, 읽기 전용 아님', () => {
    const status = getTrialStatus(created, createdMs);
    expect(status.remainingMs).toBe(FREE_TRIAL_HOURS * HOUR);
    expect(status.remainingHours).toBe(72);
    expect(status.phase).toBe('active');
    expect(status.expired).toBe(false);
    expect(status.readOnly).toBe(false);
    expect(status.show24hBanner).toBe(false);
    expect(status.show1hBanner).toBe(false);
    expect(status.progress).toBe(0);
  });

  it('24시간 남은 경계(48시간 경과)부터 24시간 배너 표시', () => {
    const status = getTrialStatus(created, createdMs + 48 * HOUR);
    expect(status.remainingMs).toBe(24 * HOUR);
    expect(status.phase).toBe('warning_24h');
    expect(status.show24hBanner).toBe(true);
    expect(status.show1hBanner).toBe(false);
    expect(status.expired).toBe(false);

    const justBefore = getTrialStatus(created, createdMs + 48 * HOUR - 1000);
    expect(justBefore.phase).toBe('active');
    expect(justBefore.show24hBanner).toBe(false);
  });

  it('1시간 남은 경계(71시간 경과)부터 1시간 배너 표시', () => {
    const status = getTrialStatus(created, createdMs + 71 * HOUR);
    expect(status.remainingMs).toBe(1 * HOUR);
    expect(status.phase).toBe('warning_1h');
    expect(status.show1hBanner).toBe(true);
    expect(status.show24hBanner).toBe(true);
    expect(status.readOnly).toBe(false);
  });

  it('정확히 72시간 경과 시 만료 · 읽기 전용 · 남은 시간 0', () => {
    const status = getTrialStatus(created, createdMs + 72 * HOUR);
    expect(status.remainingMs).toBe(0);
    expect(status.expired).toBe(true);
    expect(status.readOnly).toBe(true);
    expect(status.phase).toBe('expired');
    expect(status.progress).toBe(1);
    expect(status.remainingHours).toBe(0);
    expect(status.remainingMinutes).toBe(0);
    expect(status.remainingSeconds).toBe(0);
  });

  it('만료 후 시간이 더 지나도 남은 시간은 음수로 가지 않는다', () => {
    const status = getTrialStatus(created, createdMs + 100 * HOUR);
    expect(status.remainingMs).toBe(0);
    expect(status.expired).toBe(true);
    expect(status.progress).toBe(1);
  });

  it('시계 오차로 개설 시각보다 이른 now가 들어오면 72시간으로 상한 고정', () => {
    const status = getTrialStatus(created, createdMs - 5 * HOUR);
    expect(status.remainingMs).toBe(72 * HOUR);
    expect(status.phase).toBe('active');
    expect(status.progress).toBe(0);
  });

  it('남은 시간 시계 문자열(HH:MM:SS, 시간은 24 초과 가능)', () => {
    expect(formatClockHMS(72 * HOUR)).toBe('72:00:00');
    expect(formatClockHMS(21 * HOUR + 5 * 60000 + 9000)).toBe('21:05:09');
    expect(formatClockHMS(59 * 1000)).toBe('00:00:59');
    expect(formatClockHMS(-5000)).toBe('00:00:00');
  });
});

describe('대화 AI 3명 무료 / 4명째 유료 · 도구 AI 인원 제외', () => {
  it('대화 AI만 세고 도구 AI·사람은 제외한다', () => {
    const members = makeMembers(['human', 'human', 'dialogue_ai', 'dialogue_ai', 'tool_ai', 'tool_ai']);
    expect(countDialogueAIs(members)).toBe(2);
    expect(countToolAIs(members)).toBe(2);
  });

  it('대화 AI 2명일 때는 무료로 추가 가능', () => {
    const members = makeMembers(['human', 'dialogue_ai', 'dialogue_ai', 'tool_ai']);
    const cap = getDialogueAiCapacity(members);
    expect(cap).toEqual({ current: 2, limit: 3, remainingSlots: 1, atLimit: false });

    const decision = canAddDialogueAI(members);
    expect(decision.allowed).toBe(true);
    expect(decision.requiresPaid).toBe(false);
    expect(decision.countsTowardDialogueLimit).toBe(true);
  });

  it('대화 AI 3명이면 4명째는 차단되고 유료 필요', () => {
    const members = makeMembers(['human', 'dialogue_ai', 'dialogue_ai', 'dialogue_ai']);
    const cap = getDialogueAiCapacity(members);
    expect(cap.current).toBe(FREE_DIALOGUE_AI_LIMIT);
    expect(cap.remainingSlots).toBe(0);
    expect(cap.atLimit).toBe(true);

    const decision = canAddDialogueAI(members);
    expect(decision.allowed).toBe(false);
    expect(decision.requiresPaid).toBe(true);
  });

  it('도구 AI를 여러 명 넣어도 대화 AI 한도는 그대로다', () => {
    const members = makeMembers(['dialogue_ai', 'dialogue_ai', 'dialogue_ai', 'tool_ai', 'tool_ai', 'tool_ai', 'tool_ai']);
    expect(countDialogueAIs(members)).toBe(3);
    expect(canAddDialogueAI(members).allowed).toBe(false);
    expect(getDialogueAiCapacity(members).atLimit).toBe(true);
  });

  it('도구 AI는 인원 수와 무관하게 추가 가능하고 크레딧 별도 표기', () => {
    const members = makeMembers(['dialogue_ai', 'dialogue_ai', 'dialogue_ai']);
    const decision = canAddToolAI(members);
    expect(decision).toEqual({ allowed: true, requiresPaid: false, countsTowardDialogueLimit: false });

    expect(getToolAiCreditCost({ kind: 'tool_ai', creditsPerRun: 5 })).toBe(5);
    expect(getToolAiCreditCost({ kind: 'tool_ai', creditsPerRun: 3 })).toBe(3);
    expect(getToolAiCreditCost({ kind: 'tool_ai' })).toBe(0);
    expect(getToolAiCreditCost({ kind: 'dialogue_ai', creditsPerRun: 99 })).toBe(0);
    expect(getToolAiCreditCost({ kind: 'human', creditsPerRun: 99 })).toBe(0);
  });

  it('방 이용 권한 종합: 24시간 이내 + 대화 AI 3명', () => {
    const trial = getTrialStatus('2026-12-20T00:00:00.000Z', toMs('2026-12-22T12:00:00.000Z')); // 60h 경과 → 12h 남음
    expect(trial.phase).toBe('warning_24h');

    const entitlements = getRoomEntitlements(
      trial,
      makeMembers(['human', 'dialogue_ai', 'dialogue_ai', 'dialogue_ai', 'tool_ai']),
    );
    expect(entitlements.readOnly).toBe(false);
    expect(entitlements.canSendMessages).toBe(true);
    expect(entitlements.dialogueAiCount).toBe(3);
    expect(entitlements.freeDialogueAiLimit).toBe(3);
    expect(entitlements.toolAiCount).toBe(1);
    expect(entitlements.dialogueAiAtLimit).toBe(true);
    expect(entitlements.canAddDialogueAiFree).toBe(false);
    expect(entitlements.requiresPaidForMoreDialogueAi).toBe(true);
    expect(entitlements.toolAiExcludedFromCount).toBe(true);
    expect(entitlements.paywallReasons).toEqual(['dialogue_ai_limit']);
  });

  it('방 이용 권한 종합: 만료 + 대화 AI 2명 → 읽기 전용이지만 3번째까지는 무료 한도 여유', () => {
    const trial = getTrialStatus('2026-12-20T00:00:00.000Z', toMs('2026-12-23T00:00:00.000Z')); // 72h 경과
    const entitlements = getRoomEntitlements(
      trial,
      makeMembers(['human', 'dialogue_ai', 'dialogue_ai']),
    );
    expect(trial.expired).toBe(true);
    expect(entitlements.readOnly).toBe(true);
    expect(entitlements.canSendMessages).toBe(false);
    expect(entitlements.canAddDialogueAiFree).toBe(true);
    expect(entitlements.paywallReasons).toEqual(['expired']);
  });

  it('만료 + 대화 AI 3명이면 두 사유 모두 paywallReasons에 포함', () => {
    const trial = getTrialStatus('2026-12-20T00:00:00.000Z', toMs('2026-12-25T00:00:00.000Z'));
    const entitlements = getRoomEntitlements(
      trial,
      makeMembers(['dialogue_ai', 'dialogue_ai', 'dialogue_ai']),
    );
    expect(entitlements.paywallReasons).toEqual(['expired', 'dialogue_ai_limit']);
  });
});
