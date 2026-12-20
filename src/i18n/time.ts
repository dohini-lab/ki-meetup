import type { Locale } from '../domain/types';

/** 두 자리 0패딩 (예: 9 → "09") */
export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 현재 언어의 시계 시각(시간:분) 문자열
 *  - ko: `오전 09:05` / `오후 07:14` (12시간제, 시 두 자리 0패딩)
 *  - en: `9:05 AM` / `7:14 PM` (12시간제)
 *  - ja · es: `09:05` / `19:14` (24시간제 두 자리)
 */
export function formatClockTime(date: Date, locale: Locale): string {
  const hours = date.getHours();
  const minutes = pad2(date.getMinutes());

  if (locale === 'ko') {
    const period = hours < 12 ? '오전' : '오후';
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${period} ${pad2(hour12)}:${minutes}`;
  }
  if (locale === 'en') {
    const period = hours < 12 ? 'AM' : 'PM';
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${hour12}:${minutes} ${period}`;
  }
  // ja · es — 24시간제
  return `${pad2(hours)}:${minutes}`;
}

/** 짧은 날짜 표기: ko · ja · en `M/D`, es `D/M` (예: `12/19`) */
export function formatShortDate(date: Date, locale: Locale): string {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return locale === 'es' ? `${day}/${month}` : `${month}/${day}`;
}

/** 두 시각이 기기 로컬 시간대에서 같은 날짜인지 */
export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * 말풍선 시각 — 현재 언어의 실제 시계 시각.
 *  - 오늘 메시지: 시각만 (`오후 07:14`, `7:14 PM`, `19:14`)
 *  - 어제 이전(오늘이 아닌 날짜): 날짜 + 시각 (`12/19 오후 07:14`, `12/19 7:14 PM`, `12/19 19:14`, `19/12 19:14`)
 *  - 해석할 수 없는 문자열이면 빈 문자열
 */
export function formatMessageTime(iso: string, locale: Locale, nowMs: number = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date(nowMs);
  const time = formatClockTime(date, locale);
  if (isSameLocalDay(date, now)) return time;
  return `${formatShortDate(date, locale)} ${time}`;
}
