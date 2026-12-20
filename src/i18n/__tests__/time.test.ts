import { describe, expect, it } from 'vitest';

import { formatClockTime, formatMessageTime, formatShortDate, isSameLocalDay, pad2 } from '../time';

/** 로컬 시간대 기준 Date 생성 (월은 1~12) */
function at(year: number, month: number, day: number, hours: number, minutes: number): Date {
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

describe('말풍선 시계 시각 포맷터', () => {
  it('ko: 오전/오후 + 시 두 자리 0패딩 (오전 09:05 · 오후 07:14)', () => {
    expect(formatClockTime(at(2026, 12, 20, 9, 5), 'ko')).toBe('오전 09:05');
    expect(formatClockTime(at(2026, 12, 20, 19, 14), 'ko')).toBe('오후 07:14');
    expect(formatClockTime(at(2026, 12, 20, 0, 5), 'ko')).toBe('오전 12:05');
    expect(formatClockTime(at(2026, 12, 20, 12, 0), 'ko')).toBe('오후 12:00');
    expect(formatClockTime(at(2026, 12, 20, 7, 4), 'ko')).toBe('오전 07:04');
  });

  it('en: 12시간제 AM/PM (9:05 AM · 7:14 PM)', () => {
    expect(formatClockTime(at(2026, 12, 20, 9, 5), 'en')).toBe('9:05 AM');
    expect(formatClockTime(at(2026, 12, 20, 19, 14), 'en')).toBe('7:14 PM');
    expect(formatClockTime(at(2026, 12, 20, 0, 0), 'en')).toBe('12:00 AM');
    expect(formatClockTime(at(2026, 12, 20, 12, 30), 'en')).toBe('12:30 PM');
  });

  it('ja · es: 24시간제 두 자리 (09:05 · 19:14)', () => {
    expect(formatClockTime(at(2026, 12, 20, 9, 5), 'ja')).toBe('09:05');
    expect(formatClockTime(at(2026, 12, 20, 19, 14), 'ja')).toBe('19:14');
    expect(formatClockTime(at(2026, 12, 20, 9, 5), 'es')).toBe('09:05');
    expect(formatClockTime(at(2026, 12, 20, 19, 14), 'es')).toBe('19:14');
    expect(pad2(7)).toBe('07');
  });

  it('오늘 메시지는 시각만, 어제 이전 날짜는 날짜+시각으로 표시한다', () => {
    const now = at(2026, 12, 20, 20, 0);
    const sameDay = at(2026, 12, 20, 19, 14).toISOString();
    const previousDay = at(2026, 12, 19, 19, 14).toISOString();

    expect(isSameLocalDay(at(2026, 12, 20, 0, 0), at(2026, 12, 20, 23, 59))).toBe(true);
    expect(isSameLocalDay(at(2026, 12, 19, 23, 59), at(2026, 12, 20, 0, 0))).toBe(false);

    expect(formatMessageTime(sameDay, 'ko', now.getTime())).toBe('오후 07:14');
    expect(formatMessageTime(sameDay, 'en', now.getTime())).toBe('7:14 PM');
    expect(formatMessageTime(sameDay, 'ja', now.getTime())).toBe('19:14');
    expect(formatMessageTime(sameDay, 'es', now.getTime())).toBe('19:14');

    expect(formatMessageTime(previousDay, 'ko', now.getTime())).toBe('12/19 오후 07:14');
    expect(formatMessageTime(previousDay, 'en', now.getTime())).toBe('12/19 7:14 PM');
    expect(formatMessageTime(previousDay, 'ja', now.getTime())).toBe('12/19 19:14');
    expect(formatMessageTime(previousDay, 'es', now.getTime())).toBe('19/12 19:14');

    // 해가 달라도 날짜+시각
    expect(formatMessageTime(at(2025, 12, 31, 9, 5).toISOString(), 'ko', now.getTime())).toBe(
      '12/31 오전 09:05',
    );
    // 짧은 날짜: ko/ja/en M/D · es D/M
    expect(formatShortDate(at(2026, 1, 5, 0, 0), 'ko')).toBe('1/5');
    expect(formatShortDate(at(2026, 1, 5, 0, 0), 'es')).toBe('5/1');
    // 해석할 수 없는 문자열
    expect(formatMessageTime('not-a-date', 'ko', now.getTime())).toBe('');
  });
});
