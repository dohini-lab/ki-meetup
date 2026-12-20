/**
 * URL 초대 링크 · 외부 AI 일회성 토큰 참여 흐름의 순수 함수 모음
 *  - 사람 초대 링크: {WEB_BASE}?room={shareCode}
 *      · 웹(https): 현재 페이지의 origin + pathname 기준 (예: https://dohini-lab.github.io/ki-meetup/)
 *      · 네이티브·테스트·로컬: 실제 배포 주소(INVITE_WEB_BASE)로 fallback
 *  - 외부 AI 전용 참여 URL: {사람 초대 링크}&as=ai&token={aiInviteToken}
 *  - 토큰 폐기 시 token=revoked 로 발급 불가 상태를 표시
 *  - 외부 AI 입장 시뮬레이션: 기존 대화 AI 프리셋을 순환하며 멤버 객체를 만든다
 */

import type { MemberPreset } from './mockData';
import type { Member, Room } from './types';

/** 실제 접속 가능한 웹 배포 주소 (GitHub Pages) — 네이티브·테스트·로컬 fallback */
export const INVITE_WEB_BASE = 'https://dohini-lab.github.io/ki-meetup/';

export type InviteRoomInfo = Pick<Room, 'inviteCode' | 'aiInviteToken' | 'aiInviteTokenRevoked'>;

export interface InviteLocationLike {
  origin?: string;
  pathname?: string;
}

function currentLocation(): InviteLocationLike | null {
  const candidate = (globalThis as { location?: InviteLocationLike }).location;
  return candidate && typeof candidate.origin === 'string' ? candidate : null;
}

/**
 * 초대 링크 베이스 주소를 정한다.
 *  - 웹(https, 로컬 제외, 경로가 '/'로 끝남): 현재 페이지의 origin + pathname
 *  - 그 외(네이티브·테스트·로컬 http/localhost·해석 불가): INVITE_WEB_BASE fallback
 */
export function resolveInviteWebBase(location?: InviteLocationLike | null): string {
  const loc = location === undefined ? currentLocation() : location;
  if (!loc || typeof loc.origin !== 'string' || typeof loc.pathname !== 'string') return INVITE_WEB_BASE;

  let parsed: URL;
  try {
    parsed = new URL(loc.origin);
  } catch {
    return INVITE_WEB_BASE;
  }
  if (parsed.protocol !== 'https:') return INVITE_WEB_BASE;
  if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1') {
    return INVITE_WEB_BASE;
  }
  // SPA 404 폴백 경로(/ki-meetup/test-path 등)는 초대 주소로 쓰지 않는다
  if (!loc.pathname.endsWith('/')) return INVITE_WEB_BASE;

  return `${parsed.origin}${loc.pathname}`;
}

/** 방 초대 코드를 공유 방 코드(?room=) 형식으로 정리한다 (DB 규칙 ^[a-z0-9-]{2,40}$) */
export function normalizeShareCode(inviteCode: string): string {
  return inviteCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function buildHumanInviteUrl(
  room: Pick<Room, 'inviteCode'>,
  webBase: string = resolveInviteWebBase(),
): string {
  const code = encodeURIComponent(normalizeShareCode(room.inviteCode));
  const base = webBase.endsWith('/') ? webBase : `${webBase}/`;
  return `${base}?room=${code}`;
}

export function buildAiInviteUrl(
  room: InviteRoomInfo,
  webBase: string = resolveInviteWebBase(),
): string {
  const token = room.aiInviteTokenRevoked ? 'revoked' : room.aiInviteToken;
  return `${buildHumanInviteUrl(room, webBase)}&as=ai&token=${encodeURIComponent(token)}`;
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
    color: preset.color,
    language: preset.language,
    external: true,
    emotion: 'happy',
  };
}
