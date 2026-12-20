import { describe, expect, it } from 'vitest';

import { DICTIONARIES, LOCALES } from '../../i18n/locales';
import { initRoomState, roomReducer, type RoomState } from '../../state/RoomContext';
import { FONT_IDS, FONT_OPTIONS, getFontFamily, getFontOption, getFontSupportWarning } from '../fonts';
import {
  buildAiInviteUrl,
  buildExternalAiMember,
  buildHumanInviteUrl,
  nextExternalAiPreset,
} from '../invite';
import { MAX_AI_AUTO_TURNS, MENTION_ALL_LABELS, resolveResponders } from '../mentions';
import { DIALOGUE_AI_PRESETS, ME_ID, TOOL_AI_PRESETS } from '../mockData';
import {
  canAddDialogueAI,
  canAddToolAI,
  countDialogueAIs,
  countToolAIs,
  FREE_DIALOGUE_AI_LIMIT,
  FREE_TRIAL_MS,
  getDialogueAiCapacity,
  getRoomEntitlements,
  getToolAiCreditCost,
  getTrialStatus,
} from '../pricing';
import { validateNickname } from '../nickname';
import type { Locale, Member } from '../types';

const NOW = new Date('2026-12-20T05:00:00.000Z').getTime(); // 2026-12-20 14:00 KST
const HOUR = 3600 * 1000;

/** 사람 2명만 남은 갓 개설한 방 (데모 AI·도구 AI 제거) */
function newRoom(ageMs = 0): RoomState {
  let state = initRoomState(NOW, ageMs);
  for (const id of ['ai_pickle', 'ai_muse', 'ai_kirae', 'tool_kling', 'tool_higgsfield']) {
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: id });
  }
  return state;
}

function externalAi(id: string, name: string): Member {
  return {
    id,
    kind: 'dialogue_ai',
    name,
    avatar: '🤖',
    color: '#8B6FD6',
    bio: '외부 AI',
    language: 'en',
    external: true,
  };
}

describe('통합 시나리오 1 — 방 개설 → 초대 URL → 외부 AI 1~3명 무료 → 4명째 유료 차단', () => {
  it('새 방에서 사람·외부 AI URL을 만들고, 외부 AI 3명까지 무료로 입장하며 4명째는 차단된다', () => {
    let state = newRoom(0);

    // 방 개설 직후: 72시간 무료 · 대화 AI 0명
    const createdTrial = getTrialStatus(state.room.room_created_at, NOW);
    expect(state.room.room_created_at).toBe(new Date(NOW).toISOString());
    expect(createdTrial.remainingHours).toBe(72);
    expect(createdTrial.phase).toBe('active');
    expect(createdTrial.expired).toBe(false);
    expect(countDialogueAIs(state.members)).toBe(0);

    // URL 초대 링크 생성
    expect(buildHumanInviteUrl(state.room)).toBe('https://ki-meetup.app/r/KIWI-7X2K');
    expect(buildAiInviteUrl(state.room)).toBe(
      'https://ki-meetup.app/r/KIWI-7X2K?as=ai&token=ai_inv_9f3c2a71e8d4',
    );

    // 외부 AI 1~3명: 모두 무료 입장 (루나 → 코코 → 모모)
    const joinedNames: string[] = [];
    for (let i = 0; i < FREE_DIALOGUE_AI_LIMIT; i += 1) {
      const preset = nextExternalAiPreset(state.members, DIALOGUE_AI_PRESETS);
      const member = buildExternalAiMember(
        preset,
        state.members.map((m) => m.id),
        NOW + i,
      );
      const decision = canAddDialogueAI(state.members);
      expect(decision).toEqual({ allowed: true, requiresPaid: false, countsTowardDialogueLimit: true });

      const next = roomReducer(state, { type: 'ADD_MEMBER', member });
      expect(next).not.toBe(state);
      expect(countDialogueAIs(next.members)).toBe(i + 1);
      expect(next.members.find((m) => m.id === member.id)).toMatchObject({
        kind: 'dialogue_ai',
        external: true,
        name: preset.name,
      });
      joinedNames.push(member.name);
      state = next;
    }
    expect(joinedNames).toEqual(['루나', '코코', '모모']);
    expect(state.members.filter((m) => m.kind === 'dialogue_ai').map((m) => m.id)).toEqual([
      'ai_external_luna',
      'ai_external_coco',
      'ai_external_momo',
    ]);

    // 3명 도달: 유료 안내 근거가 권한 종합에 나타난다
    const trialAt3 = getTrialStatus(state.room.room_created_at, NOW);
    const entitlements = getRoomEntitlements(trialAt3, state.members);
    expect(entitlements.dialogueAiCount).toBe(3);
    expect(entitlements.freeDialogueAiLimit).toBe(3);
    expect(entitlements.dialogueAiAtLimit).toBe(true);
    expect(entitlements.canAddDialogueAiFree).toBe(false);
    expect(entitlements.requiresPaidForMoreDialogueAi).toBe(true);
    expect(entitlements.paywallReasons).toEqual(['dialogue_ai_limit']);
    expect(canAddDialogueAI(state.members)).toEqual({
      allowed: false,
      requiresPaid: true,
      countsTowardDialogueLimit: true,
    });

    // 4번째: 프리셋을 다 써서 루나가 다시 순환되며 id 충돌 시 접미사가 붙지만 차단된다
    const fourthPreset = nextExternalAiPreset(state.members, DIALOGUE_AI_PRESETS);
    expect(fourthPreset.name).toBe('루나');
    const fourth = buildExternalAiMember(
      fourthPreset,
      state.members.map((m) => m.id),
      NOW + 100,
    );
    expect(fourth.id).toBe(`ai_external_luna_${NOW + 100}`);
    const blocked = roomReducer(state, { type: 'ADD_MEMBER', member: fourth });
    expect(blocked).toBe(state);
    expect(countDialogueAIs(blocked.members)).toBe(3);
    expect(blocked.members.some((m) => m.id === fourth.id)).toBe(false);

    // 별도의 새 외부 AI도 동일하게 차단
    const another = externalAi('ai_external_star', '별이');
    expect(roomReducer(state, { type: 'ADD_MEMBER', member: another })).toBe(state);
    expect(countDialogueAIs(roomReducer(state, { type: 'ADD_MEMBER', member: another }).members)).toBe(3);
  });

  it('AI 초대 URL은 토큰 폐기·재발급·사용 횟수를 반영한다 (폐기된 토큰은 사용 불가)', () => {
    let state = initRoomState(NOW, 0);

    const revoked = roomReducer(state, { type: 'REVOKE_AI_TOKEN' });
    expect(buildAiInviteUrl(revoked.room)).toBe('https://ki-meetup.app/r/KIWI-7X2K?as=ai&token=revoked');
    // 폐기 상태에서는 사용 횟수가 늘지 않는다
    expect(roomReducer(revoked, { type: 'CONSUME_AI_TOKEN' }).room.aiInviteTokenUses).toBe(0);

    const regenerated = roomReducer(revoked, { type: 'REGENERATE_AI_TOKEN', token: 'ai_inv_newtoken' });
    expect(regenerated.room.aiInviteTokenRevoked).toBe(false);
    expect(buildAiInviteUrl(regenerated.room)).toBe(
      'https://ki-meetup.app/r/KIWI-7X2K?as=ai&token=ai_inv_newtoken',
    );

    const used = roomReducer(regenerated, { type: 'CONSUME_AI_TOKEN' });
    expect(used.room.aiInviteTokenUses).toBe(1);
    expect(roomReducer(used, { type: 'CONSUME_AI_TOKEN' }).room.aiInviteTokenUses).toBe(2);
  });
});

describe('통합 시나리오 2 — 도구 AI 추가는 대화 AI 인원(3명 한도)에서 제외된다', () => {
  it('대화 AI 3명이 꽉 찬 방에서도 도구 AI는 추가되고, 대화 AI 수·한도 판정은 그대로다', () => {
    let state = initRoomState(NOW, 0); // 데모: 대화 AI 3 + 도구 AI 2
    expect(countDialogueAIs(state.members)).toBe(3);
    expect(countToolAIs(state.members)).toBe(2);

    // 기존 도구 AI를 빼고 프리셋으로 다시 추가하는 흐름
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'tool_kling' });
    state = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'tool_higgsfield' });
    expect(countToolAIs(state.members)).toBe(0);
    expect(countDialogueAIs(state.members)).toBe(3);

    for (const preset of TOOL_AI_PRESETS) {
      const decision = canAddToolAI(state.members);
      expect(decision).toEqual({ allowed: true, requiresPaid: false, countsTowardDialogueLimit: false });

      const member: Member = {
        id: preset.id,
        kind: preset.kind,
        name: preset.name,
        avatar: preset.avatar,
        color: preset.color,
        bio: preset.bio,
        language: preset.language,
        creditsPerRun: preset.creditsPerRun,
      };
      const next = roomReducer(state, { type: 'ADD_MEMBER', member });
      expect(next).not.toBe(state);
      expect(countDialogueAIs(next.members)).toBe(3); // 대화 AI 수 불변
      state = next;
    }

    expect(countToolAIs(state.members)).toBe(2);
    expect(getDialogueAiCapacity(state.members)).toEqual({
      current: 3,
      limit: 3,
      remainingSlots: 0,
      atLimit: true,
    });
    const entitlements = getRoomEntitlements(getTrialStatus(state.room.room_created_at, NOW), state.members);
    expect(entitlements.dialogueAiCount).toBe(3);
    expect(entitlements.toolAiCount).toBe(2);
    expect(entitlements.toolAiExcludedFromCount).toBe(true);
    expect(entitlements.dialogueAiAtLimit).toBe(true);
    expect(entitlements.paywallReasons).toEqual(['dialogue_ai_limit']);

    // 도구 AI 크레딧은 실행 1회당 별도 차감 (클링 5 · 힉스필드 3), 사람·대화 AI는 0
    const credits = state.members.reduce((sum, m) => sum + getToolAiCreditCost(m), 0);
    expect(credits).toBe(8);
    expect(getToolAiCreditCost(state.members.find((m) => m.kind === 'dialogue_ai')!)).toBe(0);
    expect(getToolAiCreditCost(state.members.find((m) => m.id === ME_ID)!)).toBe(0);

    // 대화 AI를 한 명 내보내면 무료 슬롯이 다시 생기고, 도구 AI 수는 유지된다
    const removed = roomReducer(state, { type: 'REMOVE_MEMBER', memberId: 'ai_pickle' });
    expect(countDialogueAIs(removed.members)).toBe(2);
    expect(countToolAIs(removed.members)).toBe(2);
    const added = roomReducer(removed, {
      type: 'ADD_MEMBER',
      member: externalAi('ai_external_luna', '루나'),
    });
    expect(countDialogueAIs(added.members)).toBe(3);
    expect(countToolAIs(added.members)).toBe(2);
  });
});

describe('통합 시나리오 3 — 72시간 경과 시 읽기 전용 전환', () => {
  it('경계값(71:59:59 / 정확히 72:00:00)에서 전환되고 만료 후 새 메시지가 차단된다', () => {
    const created = initRoomState(NOW, 0); // 방금 개설
    const createdAt = created.room.room_created_at;
    const initialMessageCount = created.messages.length;

    // 71시간 경과: 1시간 배너, 아직 대화 가능
    const at71h = getTrialStatus(createdAt, NOW + 71 * HOUR);
    expect(at71h.phase).toBe('warning_1h');
    expect(at71h.show1hBanner).toBe(true);
    expect(at71h.expired).toBe(false);

    // 만료 1초 전: 아직 전송 가능
    const justBefore = roomReducer(created, {
      type: 'SEND_MESSAGE',
      text: '마지막 대화',
      locale: 'ko',
      now: NOW + FREE_TRIAL_MS - 1000,
    });
    expect(justBefore.messages).toHaveLength(initialMessageCount + 1);
    expect(getTrialStatus(createdAt, NOW + FREE_TRIAL_MS - 1000).expired).toBe(false);

    // 정확히 72시간 경과: 만료 · 읽기 전용
    const expiryMoment = NOW + FREE_TRIAL_MS;
    const expiredTrial = getTrialStatus(createdAt, expiryMoment);
    expect(expiredTrial.expired).toBe(true);
    expect(expiredTrial.readOnly).toBe(true);
    expect(expiredTrial.phase).toBe('expired');
    expect(expiredTrial.remainingMs).toBe(0);

    const blocked = roomReducer(created, {
      type: 'SEND_MESSAGE',
      text: '계속 대화할래',
      locale: 'ko',
      now: expiryMoment,
    });
    expect(blocked).toBe(created);
    expect(blocked.messages).toHaveLength(initialMessageCount);

    // 권한 종합: 읽기 전용 · 메시지 전송 불가, 사유 'expired'
    const entitlements = getRoomEntitlements(expiredTrial, created.members);
    expect(entitlements.readOnly).toBe(true);
    expect(entitlements.canSendMessages).toBe(false);
    expect(entitlements.paywallReasons).toContain('expired');

    // 만료 후에도 기존 대화(읽기)와 설정 변경(배경·폰트)은 가능하고, 시간을 되돌리면 다시 전송 가능
    const themed = roomReducer(blocked, { type: 'SET_BACKGROUND', patch: { fontId: 'jua' } });
    expect(themed.messages).toHaveLength(initialMessageCount);
    expect(themed.room.background.fontId).toBe('jua');

    const backInTime = roomReducer(created, {
      type: 'SET_ROOM_CREATED_AT',
      iso: new Date(NOW - 71 * HOUR).toISOString(),
    });
    const resumed = roomReducer(backInTime, {
      type: 'SEND_MESSAGE',
      text: '다시 시작',
      locale: 'ko',
      now: NOW,
    });
    expect(resumed.messages).toHaveLength(initialMessageCount + 1);
  });
});

describe('통합 시나리오 4 — 닉네임 가중치 20포인트 경계값', () => {
  it('20pt 정확히 통과, 21~22pt·1pt·금칙어·허용 외 문자는 차단되고 리듀서에 동일하게 적용된다', () => {
    const hangul10 = '가나다라마바사아자차'; // 2 × 10 = 20pt
    const hangul11 = hangul10 + '카'; // 22pt
    const latin20 = 'abcdefghij0123456789'; // 20pt
    const latin21 = latin20 + 'x'; // 21pt
    const mixed20 = '키위친구들ab12cd34ef'; // 한글 5(10) + 영문/숫자 10(10) = 20pt
    const mixedOver = mixed20 + 'a'; // 21pt

    expect(validateNickname(hangul10)).toMatchObject({ points: 20, remainingPoints: 0, valid: true });
    expect(validateNickname(latin20)).toMatchObject({ points: 20, remainingPoints: 0, valid: true });
    expect(validateNickname(mixed20)).toMatchObject({ points: 20, remainingPoints: 0, valid: true });

    expect(validateNickname(hangul11)).toMatchObject({ points: 22, valid: false, remainingPoints: 0 });
    expect(validateNickname(hangul11).errors).toContain('too_long');
    expect(validateNickname(latin21)).toMatchObject({ points: 21, valid: false });
    expect(validateNickname(latin21).errors).toContain('too_long');
    expect(validateNickname(mixedOver)).toMatchObject({ points: 21, valid: false });
    expect(validateNickname(mixedOver).errors).toContain('too_long');

    // 최소 2포인트 경계
    expect(validateNickname('가')).toMatchObject({ points: 2, valid: true });
    expect(validateNickname('a')).toMatchObject({ points: 1, valid: false });
    expect(validateNickname('a').errors).toContain('too_short');

    // 허용 외 문자·금칙어
    expect(validateNickname('키위😀').errors).toContain('invalid_char');
    expect(validateNickname('admin').errors).toContain('banned_word');

    // 리듀서 이중 검증: 정확히 20pt는 저장, 21·22pt는 무시
    const state = initRoomState(NOW, 0);
    const saved = roomReducer(state, {
      type: 'UPDATE_PROFILE',
      memberId: ME_ID,
      patch: { name: hangul10 },
    });
    expect(saved.members.find((m) => m.id === ME_ID)!.name).toBe(hangul10);

    expect(
      roomReducer(state, { type: 'UPDATE_PROFILE', memberId: ME_ID, patch: { name: hangul11 } }),
    ).toBe(state);
    expect(
      roomReducer(state, { type: 'UPDATE_PROFILE', memberId: ME_ID, patch: { name: latin21 } }),
    ).toBe(state);
    expect(
      roomReducer(state, { type: 'UPDATE_PROFILE', memberId: ME_ID, patch: { name: 'admin' } }),
    ).toBe(state);

    const savedLatin = roomReducer(saved, {
      type: 'UPDATE_PROFILE',
      memberId: ME_ID,
      patch: { name: latin20, bio: '영문 20자 닉네임', avatar: '🌟' },
    });
    expect(savedLatin.members.find((m) => m.id === ME_ID)).toMatchObject({
      name: latin20,
      bio: '영문 20자 닉네임',
      avatar: '🌟',
    });
  });
});

describe('통합 시나리오 5 — 4개 언어 i18n 전환', () => {
  it('ko·en·ja·es 사전이 모두 준비되어 있고, 같은 @전체 멘션이 언어별 라벨로 동작한다', () => {
    const members = initRoomState(NOW, 0).members;
    const seenRoomTitles = new Set<string>();

    for (const locale of LOCALES) {
      const dict = DICTIONARIES[locale];
      expect(dict.roomTitle.trim().length).toBeGreaterThan(0);
      expect(dict.subtitle.trim().length).toBeGreaterThan(0);
      expect(dict.timerLabel.trim().length).toBeGreaterThan(0);
      expect(dict.bgEdit.trim().length).toBeGreaterThan(0);
      seenRoomTitles.add(dict.roomTitle);

      // 언어별 @전체 라벨(전체/all/全員/todos)로 대화 AI 전원 응답
      const label = MENTION_ALL_LABELS[locale];
      const result = resolveResponders(`@${label} 의견 줘`, members, locale);
      expect(result.mode, `${locale} @${label}`).toBe('all');
      expect(result.responderIds).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);
      expect(result.autoTurns).toBe(Math.min(3, MAX_AI_AUTO_TURNS));
    }

    // 4개 언어의 방 제목이 서로 다르게 번역되어 있다
    expect(seenRoomTitles.size).toBe(LOCALES.length);
    expect(LOCALES).toEqual(['ko', 'en', 'ja', 'es']);
  });
});

describe('통합 시나리오 6 — 배경·폰트 5종 전환', () => {
  it('폰트 5종이 상태·렌더 패밀리·지원 언어 경고와 함께 전환된다', () => {
    expect(FONT_IDS).toEqual(['noto', 'pretendard', 'nanum', 'jua', 'montserrat']);

    let state = initRoomState(NOW, 0);
    expect(getFontOption(state.room.background.fontId).id).toBe('noto'); // 기본값 Noto

    for (const font of FONT_OPTIONS) {
      state = roomReducer(state, { type: 'SET_BACKGROUND', patch: { fontId: font.id } });
      expect(state.room.background.fontId).toBe(font.id);
      expect(getFontFamily(font.id)).toBe(font.family);
      expect(getFontOption(font.id)).toMatchObject({ license: 'SIL OFL 1.1', label: font.label });

      for (const locale of LOCALES) {
        expect(getFontSupportWarning(font.id, locale)).toBe(!font.supported.includes(locale));
      }
    }
    // 지원 언어 경고 예시: Jua는 한국어만, Montserrat는 한국어 미지원
    expect(getFontSupportWarning('jua', 'ko')).toBe(false);
    expect(getFontSupportWarning('jua', 'ja')).toBe(true);
    expect(getFontSupportWarning('montserrat', 'ko')).toBe(true);
    expect(getFontSupportWarning('noto', 'es')).toBe(false);

    // 밝기·오버레이·사용자 사진 → 기본 B 시안 복원
    state = roomReducer(state, {
      type: 'SET_BACKGROUND',
      patch: { source: 'custom', customUri: 'file://photo.jpg', brightness: 0.7, overlay: 0.3 },
    });
    expect(state.room.background).toMatchObject({
      source: 'custom',
      customUri: 'file://photo.jpg',
      brightness: 0.7,
      overlay: 0.3,
      fontId: 'montserrat', // 폰트 선택은 유지
    });

    state = roomReducer(state, {
      type: 'SET_BACKGROUND',
      patch: { source: 'default', customUri: undefined, brightness: 1, overlay: 0 },
    });
    expect(state.room.background).toMatchObject({
      source: 'default',
      brightness: 1,
      overlay: 0,
      fontId: 'montserrat',
    });
  });
});

describe('통합 시나리오 7 — @멘션 라우팅 및 샌드박스 실행', () => {
  it('지목 AI만 / @전체 / 사람만 / 도구 AI / 자연 대화가 메시지 응답 대상으로 기록된다', () => {
    let state = initRoomState(NOW, 0);
    const send = (text: string, locale: Locale = 'ko') => {
      state = roomReducer(state, { type: 'SEND_MESSAGE', text, locale, now: NOW });
      return state.messages[state.messages.length - 1]!;
    };

    const targeted = send('@피클 의견 줘');
    expect(targeted).toMatchObject({
      memberId: ME_ID,
      respondMode: 'targeted',
      responderIds: ['ai_pickle'],
      mentionedIds: ['ai_pickle'],
    });

    const all = send('@전체 모여라');
    expect(all.respondMode).toBe('all');
    expect(all.responderIds).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);

    const humanOnly = send('@민지 이것 좀 봐');
    expect(humanOnly).toMatchObject({
      respondMode: 'none',
      responderIds: [],
      mentionedIds: ['u_minji'],
    });

    const toolOnly = send('@클링 영상 만들어줘');
    expect(toolOnly).toMatchObject({
      respondMode: 'targeted',
      responderIds: [],
      mentionedIds: ['tool_kling'],
    });
    expect(getToolAiCreditCost(state.members.find((m) => m.id === 'tool_kling')!)).toBe(5);

    const mixed = send('@키래 @힉스필드 이미지로 만들어줘');
    expect(mixed.respondMode).toBe('targeted');
    expect(mixed.responderIds).toEqual(['ai_kirae']);
    expect(mixed.mentionedIds).toEqual(['ai_kirae', 'tool_higgsfield']);
    expect(getToolAiCreditCost(state.members.find((m) => m.id === 'tool_higgsfield')!)).toBe(3);

    const natural = send('다음 단계 뭐 할까?');
    expect(natural.respondMode).toBe('natural');
    expect(natural.responderIds).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);

    // 응답 대상 미리보기(도구 AI 크레딧 포함)
    const preview = resolveResponders('@클링 영상 만들어줘', state.members, 'ko');
    expect(preview.toolRunIds).toEqual(['tool_kling']);
    expect(preview.autoTurns).toBe(0);
  });

  it('결과물 "바로 실행" → 실행 횟수 증가 → saveResult 저장, HTML은 격리 CSP·허용 브릿지만 사용', () => {
    let state = initRoomState(NOW, 0);
    const artifact = state.artifacts.art_wash_timer!;
    expect(artifact).toBeDefined();
    expect(artifact.runCount).toBe(0);
    expect(artifact.saved).toBe(false);

    // 결과물이 연결된 메시지(키래가 만든 20초 손세정 타이머)
    const artifactMessage = state.messages.find((m) => m.artifactId === 'art_wash_timer');
    expect(artifactMessage).toBeDefined();
    expect(artifactMessage!.mentionedIds).toEqual(['ai_pickle', 'ai_muse']);

    // 보안: 샌드박스 HTML은 default-src 'none' CSP를 스스로 갖고, 허용 브릿지(ready/resize/saveResult)만 사용
    expect(artifact.code).toContain('Content-Security-Policy');
    expect(artifact.code).toContain("default-src 'none'");
    expect(artifact.code).toContain('ki-meetup-sandbox');
    for (const bridge of ['ready', 'resize', 'saveResult']) {
      expect(artifact.code).toContain(bridge);
    }

    state = roomReducer(state, { type: 'MARK_ARTIFACT_RUN', artifactId: 'art_wash_timer' });
    expect(state.artifacts.art_wash_timer!.runCount).toBe(1);
    state = roomReducer(state, { type: 'MARK_ARTIFACT_RUN', artifactId: 'art_wash_timer' });
    expect(state.artifacts.art_wash_timer!.runCount).toBe(2);

    const resultJson = JSON.stringify({ timer: 20, finishedAt: '2026-12-20T05:20:00.000Z' });
    state = roomReducer(state, {
      type: 'SAVE_ARTIFACT',
      artifactId: 'art_wash_timer',
      resultJson,
    });
    expect(state.artifacts.art_wash_timer).toMatchObject({ saved: true, savedResult: resultJson });

    // 없는 결과물 id는 상태를 바꾸지 않는다
    expect(roomReducer(state, { type: 'MARK_ARTIFACT_RUN', artifactId: 'art_missing' })).toBe(state);
    expect(roomReducer(state, { type: 'SAVE_ARTIFACT', artifactId: 'art_missing' })).toBe(state);
  });
});
