import type { MemberRole } from '../domain/types';
import type { TranslationKey } from '../i18n/locales';

/** 역할 배지 라벨 — 사람은 방장이면 호스트, 초대된 사람이면 참여자(Guest) */
export function roleLabelKey(kind: MemberRole, isOwner = false): TranslationKey {
  if (kind === 'human') return isOwner ? 'roleHost' : 'roleGuest';
  if (kind === 'dialogue_ai') return 'roleDialogueAi';
  return 'roleToolAi';
}
