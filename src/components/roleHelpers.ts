import type { MemberRole } from '../domain/types';
import type { TranslationKey } from '../i18n/locales';

export function roleLabelKey(kind: MemberRole): TranslationKey {
  if (kind === 'human') return 'roleHuman';
  if (kind === 'dialogue_ai') return 'roleDialogueAi';
  return 'roleToolAi';
}
