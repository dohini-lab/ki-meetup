import { describe, expect, it } from 'vitest';

import {
  BANNED_WORDS,
  charWeight,
  NICKNAME_MAX_POINTS,
  NICKNAME_MIN_POINTS,
  validateGuestName,
  validateNickname,
  weightedPoints,
} from '../nickname';

describe('닉네임 가중치 20포인트 검증기', () => {
  it('한글은 2포인트, 영문/숫자는 1포인트, 그 외는 0포인트', () => {
    expect(charWeight('가')).toBe(2);
    expect(charWeight('ㅋ')).toBe(2);
    expect(charWeight('a')).toBe(1);
    expect(charWeight('Z')).toBe(1);
    expect(charWeight('7')).toBe(1);
    expect(charWeight(' ')).toBe(0);
    expect(charWeight('!')).toBe(0);
    expect(charWeight('😀')).toBe(0);
  });

  it('가중치 합계를 계산한다', () => {
    expect(weightedPoints('키위')).toBe(4);
    expect(weightedPoints('kiwi')).toBe(4);
    expect(weightedPoints('김키위124')).toBe(9); // 2*3 + 1*3
    expect(weightedPoints('가나ab')).toBe(6);
  });

  it('기본 유효 케이스: 한글 2자(4pt), 영문 4자(4pt)', () => {
    const ko = validateNickname('키위');
    expect(ko.valid).toBe(true);
    expect(ko.points).toBe(4);
    expect(ko.remainingPoints).toBe(NICKNAME_MAX_POINTS - 4);
    expect(ko.errors).toEqual([]);

    const en = validateNickname('kiwi');
    expect(en.valid).toBe(true);
    expect(en.points).toBe(4);
    expect(en.errors).toEqual([]);
  });

  it('최소 2포인트: 한글 1자(2pt)는 통과, 영문/숫자 1자(1pt)는 too_short', () => {
    expect(validateNickname('가').valid).toBe(true);
    expect(validateNickname('가').points).toBe(NICKNAME_MIN_POINTS);

    const single = validateNickname('a');
    expect(single.valid).toBe(false);
    expect(single.errors).toContain('too_short');
    expect(single.points).toBe(1);

    const digit = validateNickname('9');
    expect(digit.errors).toContain('too_short');
  });

  it('한글 최대 10자(20pt): 10자 통과, 11자(22pt)는 too_long', () => {
    const ten = '가나다라마바사아자차';
    expect(Array.from(ten)).toHaveLength(10);
    const ok = validateNickname(ten);
    expect(ok.points).toBe(20);
    expect(ok.valid).toBe(true);
    expect(ok.remainingPoints).toBe(0);

    const tooLong = validateNickname(ten + '카');
    expect(tooLong.points).toBe(22);
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors).toContain('too_long');
    expect(tooLong.remainingPoints).toBe(0);
  });

  it('영문/숫자 최대 20자: 20자 통과, 21자는 too_long', () => {
    const twenty = 'abcdefghij0123456789';
    expect(twenty).toHaveLength(20);
    const ok = validateNickname(twenty);
    expect(ok.points).toBe(20);
    expect(ok.valid).toBe(true);

    const tooLong = validateNickname(twenty + 'x');
    expect(tooLong.points).toBe(21);
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors).toContain('too_long');
  });

  it('혼합 입력: 가중치 20포인트 이내면 통과 (한글 5자 + 영문/숫자 10자 = 20pt)', () => {
    const mixed = '키위친구들ab12cd34ef';
    // 한글 5자(10pt) + 영문/숫자 10자(10pt)
    const result = validateNickname(mixed);
    expect(result.hangulCount).toBe(5);
    expect(result.latinDigitCount).toBe(10);
    expect(result.points).toBe(20);
    expect(result.valid).toBe(true);

    const over = validateNickname(mixed + '가');
    expect(over.points).toBe(22);
    expect(over.errors).toContain('too_long');
  });

  it('빈 입력은 required', () => {
    const empty = validateNickname('');
    expect(empty.valid).toBe(false);
    expect(empty.errors).toEqual(['required']);
    expect(empty.points).toBe(0);
    expect(empty.remainingPoints).toBe(20);
  });

  it('한글·영문·숫자 외 문자(공백·기호·이모지)는 invalid_char', () => {
    for (const bad of ['ki wi', 'kiwi!', '키위😀', '키위_1', 'ki@wi']) {
      const result = validateNickname(bad);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('invalid_char');
    }
  });

  it('금칙어가 포함되면 banned_word (대소문자 무시)', () => {
    for (const word of BANNED_WORDS.slice(0, 4)) {
      const input = `키위${word}`;
      const result = validateNickname(input);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('banned_word');
      expect(result.blockedWord).toBeDefined();
      expect(input.toLowerCase()).toContain(result.blockedWord!.toLowerCase());
    }
    expect(validateNickname('ADMIN123').errors).toContain('banned_word');
  });

  it('잔여 포인트는 항상 0~20 범위', () => {
    expect(validateNickname('가나다라마바사아자차카타').remainingPoints).toBe(0);
    expect(validateNickname('a').remainingPoints).toBe(19);
  });
});

describe('AI 게스트 이름 검증 (호스트가 꾸미는 AI 카드)', () => {
  it('공백이 있는 기본 이름 AI 게스트를 그대로 허용하고, 나머지 규칙은 사람 닠네임과 같다', () => {
    expect(validateGuestName('AI 게스트').valid).toBe(true);
    expect(validateGuestName('AI 게스트').points).toBe(8);
    expect(validateGuestName('김키클').valid).toBe(true);
    // 너무 짧거나 무의미한 공백만·금칙어·금지 문자는 거부
    expect(validateGuestName('A').errors).toContain('too_short');
    expect(validateGuestName('   ').errors).toContain('required');
    expect(validateGuestName('admin 봇').errors).toContain('banned_word');
    expect(validateGuestName('키클!').errors).toContain('invalid_char');
    expect(validateGuestName('가나다라마바사아자차카타').errors).toContain('too_long');
  });
});
