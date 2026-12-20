export const colors = {
  deepTeal: '#123F3A',
  teal: '#1E6F66',
  tealSoft: '#2F8F83',
  mint: '#DDF3EC',
  mintSoft: '#EEF8F5',
  cream: '#FAF9F4',
  card: '#FFFFFF',
  border: '#CFE6DE',
  borderStrong: '#A9D5C8',
  coral: '#E05A4F',
  coralSoft: '#FDECE9',
  amber: '#C9861A',
  amberSoft: '#FFF4DC',
  danger: '#C4453B',
  dangerSoft: '#FDECEA',
  text: '#123F3A',
  muted: '#5B7A74',
  white: '#FFFFFF',
  scrim: '#062622',
  purple: '#6F5FD0',
  purpleSoft: '#EFEDFC',
  gold: '#B9852B',
  goldSoft: '#FBF2DE',
};

export const radii = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
};

export const shadow = {
  shadowColor: '#0B3B35',
  shadowOpacity: 0.12,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4,
} as const;

export const roleColor: Record<'human' | 'dialogue_ai' | 'tool_ai', { bg: string; fg: string }> = {
  human: { bg: colors.mint, fg: colors.teal },
  dialogue_ai: { bg: colors.purpleSoft, fg: colors.purple },
  tool_ai: { bg: colors.goldSoft, fg: colors.gold },
};

export const SYSTEM_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
