/**
 * URL 초대 링크 · 외부 AI 일회성 토큰 참여 흐름의 순수 함수 모음
 *  - 사람 초대 링크: {WEB_BASE}/r/{inviteCode}
 *  - 외부 AI 전용 참여 URL: {WEB_BASE}/r/{inviteCode}?as=ai&token={aiInviteToken}
 *  - 토큰 폐기 시 token=revoked 로 발급 불가 상태를 표시
 *  - 외부 AI 입장 시뮬레이션: 기존 대화 AI 프리셋을 순환하며 멤버 객체를 만든다
 */

import type { MemberPreset } from './mockData';
import type { Member, Room } from './types';

export const INVITE_WEB_BASE = 'https://ki-meetup.app';

export type InviteRoomInfo = Pick<Room, 'inviteCode' | 'aiInviteToken' | 'aiInviteTokenRevoked'>;

export function buildHumanInviteUrl(room: Pick<Room, 'inviteCode'>): string {
  return `${INVITE_WEB_BASE}/r/${encodeURIComponent(room.inviteCode)}`;
}

export function buildAiInviteUrl(room: InviteRoomInfo): string {
  const token = room.aiInviteTokenRevoked ? 'revoked' : room.aiInviteToken;
  return `${buildHumanInviteUrl(room)}?as=ai&token=${encodeURIComponent(token)}`;
}

/** 아직 방에 없는 외부 AI 프리셋을 고른다. 모두 들어와 있으면 첫 프리셋을 다시 쓴다 */
export function nextExternalAiPreset(
  members: readonly Member[],
  presets: readonly MemberPreset[],
): MemberPreset {
  const existing = new Set(members.map((m) => m.id));
  return presets.find((p) => !existing.has(p.id)) ?? presets[0]!;
}

/** URL을 받은 외부 AI가 입장할 때 만들어지는 멤버 (id 충돌 시 시각 접미사) */
export function buildExternalAiMember(
  preset: MemberPreset,
  existingIds: Iterable<string>,
  nowMs: number = Date.now(),
): Member {
  const ids = new Set(existingIds);
  const idExists = ids.has(preset.id);
  return {
    id: idExists ? `${preset.id}_${nowMs}` : preset.id,
    kind: 'dialogue_ai',
    name: preset.name,
    avatar: preset.avatar,
    color: preset.color,
    bio: preset.bio,
    language: preset.language,
    external: true,
    emotion: 'happy',
  };
}
