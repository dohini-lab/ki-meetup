import { describe, expect, it } from 'vitest';

import { initRoomState, roomReducer } from '../../state/RoomContext';
import {
  INVITE_WEB_BASE,
  buildAiInviteUrl,
  buildHumanInviteUrl,
  normalizeShareCode,
  resolveInviteWebBase,
} from '../invite';

describe('초대 링크 — 실제 접속 가능한 라이브 URL', () => {
  const demoRoom = initRoomState(0, 0).room; // demo inviteCode KIWI-7X2K · token ai_inv_9f3c2a71e8d4

  it('사람 초대 링크는 실제 라이브 URL(GitHub Pages)의 ?room={shareCode} 형식이다', () => {
    expect(INVITE_WEB_BASE).toBe('https://dohini-lab.github.io/ki-meetup/');
    expect(buildHumanInviteUrl({ inviteCode: 'KIWI-7X2K' })).toBe(
      'https://dohini-lab.github.io/ki-meetup/?room=kiwi-7x2k',
    );
    expect(buildHumanInviteUrl({ inviteCode: 'KIWI-LIVE' })).toBe(
      'https://dohini-lab.github.io/ki-meetup/?room=kiwi-live',
    );
    expect(buildHumanInviteUrl(demoRoom)).not.toContain('ki-meetup.app');
  });

  it('외부 AI 초대 URL은 사람 초대 링크(실제 라이브 URL)에 as=ai&token=을 붙인다', () => {
    expect(buildAiInviteUrl(demoRoom)).toBe(
      'https://dohini-lab.github.io/ki-meetup/?room=kiwi-7x2k&as=ai&token=ai_inv_9f3c2a71e8d4',
    );
    const revoked = roomReducer(initRoomState(0, 0), { type: 'REVOKE_AI_TOKEN' }).room;
    expect(buildAiInviteUrl(revoked)).toBe(
      'https://dohini-lab.github.io/ki-meetup/?room=kiwi-7x2k&as=ai&token=revoked',
    );
  });

  it('공유 방 코드는 DB 규칙(소문자·[a-z0-9-]·40자)에 맞게 정리된다', () => {
    expect(normalizeShareCode('KIWI-LIVE')).toBe('kiwi-live');
    expect(normalizeShareCode('  My Room!! ')).toBe('myroom');
    expect(normalizeShareCode('--abc--')).toBe('abc');
    expect(normalizeShareCode('a'.repeat(60))).toHaveLength(40);
  });

  it('웹(https)에서는 현재 페이지 origin + pathname을 베이스로 쓰고, 네이티브·테스트·로컬은 라이브 주소로 fallback한다', () => {
    expect(resolveInviteWebBase({ origin: 'https://dohini-lab.github.io', pathname: '/ki-meetup/' })).toBe(
      'https://dohini-lab.github.io/ki-meetup/',
    );
    expect(resolveInviteWebBase({ origin: 'https://example.com', pathname: '/app/' })).toBe(
      'https://example.com/app/',
    );
    // 로컬·비https·해석 불가·SPA 404 경로·전역 없음 → 실제 배포 주소
    expect(resolveInviteWebBase({ origin: 'http://localhost:3000', pathname: '/' })).toBe(INVITE_WEB_BASE);
    expect(resolveInviteWebBase({ origin: 'http://dohini-lab.github.io', pathname: '/ki-meetup/' })).toBe(
      INVITE_WEB_BASE,
    );
    expect(resolveInviteWebBase({ origin: 'not a url', pathname: '/' })).toBe(INVITE_WEB_BASE);
    expect(resolveInviteWebBase({ origin: 'https://dohini-lab.github.io', pathname: '/ki-meetup/test-path' })).toBe(
      INVITE_WEB_BASE,
    );
    expect(resolveInviteWebBase(null)).toBe(INVITE_WEB_BASE);
    // node 테스트 환경에는 window.location이 없다
    expect(resolveInviteWebBase()).toBe(INVITE_WEB_BASE);
  });

  it('웹 베이스를 넘기면 그 주소 기준으로 초대 URL을 만든다', () => {
    expect(buildHumanInviteUrl({ inviteCode: 'KIWI-LIVE' }, 'https://example.com/app/')).toBe(
      'https://example.com/app/?room=kiwi-live',
    );
    expect(buildHumanInviteUrl({ inviteCode: 'KIWI-LIVE' }, 'https://example.com/app')).toBe(
      'https://example.com/app/?room=kiwi-live',
    );
    expect(buildAiInviteUrl(demoRoom, 'https://example.com/app/')).toBe(
      'https://example.com/app/?room=kiwi-7x2k&as=ai&token=ai_inv_9f3c2a71e8d4',
    );
  });
});
