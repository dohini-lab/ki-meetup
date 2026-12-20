/**
 * 닉네임 가중치 20포인트 검증기
 *  - 한글(음절·자모) 2포인트
 *  - 영문/숫자 1포인트
 *  - 최소 2포인트, 최대 20포인트 (한글 최대 10자 · 영문/숫자 최대 20자)
 *  - 한글·영문·숫자 외 문자는 사용 불가, 금칙어 차단
 */

export const NICKNAME_MAX_POINTS = 20;
export const NICKNAME_MIN_POINTS = 2;
export const HANGUL_POINT = 2;
export const LATIN_DIGIT_POINT = 1;

export type NicknameErrorCode =
  | 'required'
  | 'too_short'
  | 'too_long'
  | 'invalid_char'
  | 'banned_word';

export const BANNED_WORDS: readonly string[] = [
  'admin',
  'administrator',
  '운영자',
  '관리자',
  '시발',
  '씨발',
  'fuck',
  'shit',
  'bitch',
  '섹스',
];

const HANGUL_RE = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/u;
const LATIN_DIGIT_RE = /^[A-Za-z0-9]$/;

export interface NicknameValidation {
  input: string;
  points: number;
  maxPoints: number;
  minPoints: number;
  remainingPoints: number;
  charCount: number;
  hangulCount: number;
  latinDigitCount: number;
  invalidChars: string[];
  blockedWord?: string;
  errors: NicknameErrorCode[];
  valid: boolean;
}

/** 한 글자의 가중치 (한글 2, 영문/숫자 1, 그 외 0) */
export function charWeight(ch: string): number {
  if (HANGUL_RE.test(ch)) return HANGUL_POINT;
  if (LATIN_DIGIT_RE.test(ch)) return LATIN_DIGIT_POINT;
  return 0;
}

/** 문자열의 가중치 합계 (허용 문자만 반영) */
export function weightedPoints(text: string): number {
  let total = 0;
  for (const ch of Array.from(text)) {
    total += charWeight(ch);
  }
  return total;
}

/**
 * AI 게스트(호스트가 꾸미는 카드 포함) 이름 검증
 *  - 사람 닉네임과 같은 가중치·금칙어 규칙을 따르되, 공백은 허용한다
 *    (기본 이름 'AI 게스트'처럼 띄어쓴 이름을 그대로 저장할 수 있게)
 */
export function validateGuestName(input: string): NicknameValidation {
  const trimmed = input.trim();
  if (!trimmed) return validateNickname('');
  return validateNickname(trimmed.replace(/\s+/g, ''));
}

export function validateNickname(input: string): NicknameValidation {
  const chars = Array.from(input);
  let points = 0;
  let hangulCount = 0;
  let latinDigitCount = 0;
  const invalidChars: string[] = [];

  for (const ch of chars) {
    const w = charWeight(ch);
    if (w === HANGUL_POINT) {
      hangulCount += 1;
      points += HANGUL_POINT;
    } else if (w === LATIN_DIGIT_POINT) {
      latinDigitCount += 1;
      points += LATIN_DIGIT_POINT;
    } else {
      invalidChars.push(ch);
    }
  }

  const errors: NicknameErrorCode[] = [];
  if (chars.length === 0) {
    errors.push('required');
  }
  if (invalidChars.length > 0) {
    errors.push('invalid_char');
  }
  if (chars.length > 0 && points < NICKNAME_MIN_POINTS) {
    errors.push('too_short');
  }
  if (points > NICKNAME_MAX_POINTS) {
    errors.push('too_long');
  }

  const lower = input.toLowerCase();
  const blockedWord = BANNED_WORDS.find((word) => lower.includes(word.toLowerCase()));
  if (blockedWord) {
    errors.push('banned_word');
  }

  return {
    input,
    points,
    maxPoints: NICKNAME_MAX_POINTS,
    minPoints: NICKNAME_MIN_POINTS,
    remainingPoints: Math.max(0, NICKNAME_MAX_POINTS - points),
    charCount: chars.length,
    hangulCount,
    latinDigitCount,
    invalidChars,
    blockedWord,
    errors,
    valid: errors.length === 0,
  };
}
