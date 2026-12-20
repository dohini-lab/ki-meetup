/**
 * @멘션 자동완성 · 지목 응답 제어
 *  - `@` 입력 시 참여자(사람 + AI) 아바타 칩 팝업
 *  - 지목된 AI만 답장, `@전체`면 대화 AI 전원
 *  - 멘션이 없으면 자연 대화(대화 AI들), AI끼리 자동 턴은 최대 3턴
 *  - 도구 AI는 지목했을 때만 실행 대상(크레딧 별도)
 */

import type { Locale, Member } from './types';

export const MAX_AI_AUTO_TURNS = 3;

export const MENTION_ALL_LABELS: Record<Locale, string> = {
  ko: '전체',
  en: 'all',
  ja: '全員',
  es: 'todos',
};

/** 언어와 무관하게 '@전체'로 인식하는 토큰 (소문자 비교) */
export const MENTION_ALL_TOKENS: readonly string[] = [
  '전체',
  'all',
  'everyone',
  '全員',
  'みんな',
  '全体',
  'todos',
  'todas',
];

const MENTION_TOKEN_RE = /@([\p{L}\p{N}_]+)/gu;
const MENTION_QUERY_RE = /(?:^|\s)@([\p{L}\p{N}_]*)$/u;

export interface MentionQuery {
  /** '@'의 위치 */
  start: number;
  /** '@' 뒤에 입력 중인 검색어 */
  query: string;
  /** 검색어 끝 위치 (보통 caret) */
  end: number;
}

/** caret 바로 앞의 `@검색어`를 찾는다. 없으면 null */
export function getMentionQuery(text: string, caret: number = text.length): MentionQuery | null {
  const end = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, end);
  const match = MENTION_QUERY_RE.exec(before);
  if (!match) return null;
  const query = match[1] ?? '';
  return { start: end - query.length - 1, query, end };
}

export interface MentionCandidate {
  id: string;
  name: string;
  kind: 'all' | Member['kind'];
  avatarUri?: string;
  avatarRing?: Member['avatarRing'];
  color: string;
}

export function buildMentionCandidates(members: readonly Member[], locale: Locale): MentionCandidate[] {
  const all: MentionCandidate = {
    id: '__all__',
    name: MENTION_ALL_LABELS[locale],
    kind: 'all',
    color: '#E05A4F',
  };
  return [
    all,
    ...members.map((m) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      avatarUri: m.avatarUri,
      avatarRing: m.avatarRing,
      color: m.color,
    })),
  ];
}

export function filterMentionCandidates(
  members: readonly Member[],
  query: string,
  locale: Locale,
  limit = 8,
): MentionCandidate[] {
  const q = query.trim().toLowerCase();
  const candidates = buildMentionCandidates(members, locale);
  const filtered = q
    ? candidates.filter((c) => c.name.toLowerCase().includes(q))
    : candidates;
  // '@전체' 후보를 먼저, 나머지는 입력 순서 유지
  const sorted = [
    ...filtered.filter((c) => c.kind === 'all'),
    ...filtered.filter((c) => c.kind !== 'all'),
  ];
  return sorted.slice(0, limit);
}

/** `@검색어` 부분을 `@이름 `으로 치환하고 새 caret 위치를 돌려준다 */
export function applyMention(
  text: string,
  caret: number,
  memberName: string,
): { text: string; caret: number } {
  const q = getMentionQuery(text, caret);
  if (!q) return { text, caret };
  const inserted = `@${memberName} `;
  const next = text.slice(0, q.start) + inserted + text.slice(q.end);
  return { text: next, caret: q.start + inserted.length };
}

export interface ParsedMentions {
  tokens: string[];
  hasAll: boolean;
  memberIds: string[];
  humanIds: string[];
  dialogueAiIds: string[];
  toolAiIds: string[];
  unmatchedTokens: string[];
}

export function parseMentions(text: string, members: readonly Member[]): ParsedMentions {
  const tokens: string[] = [];
  let hasAll = false;
  const memberById = new Map(members.map((m) => [m.id, m] as const));
  const memberByName = new Map(members.map((m) => [m.name.toLowerCase(), m] as const));
  const memberIds = new Set<string>();
  const unmatchedTokens: string[] = [];

  for (const match of text.matchAll(MENTION_TOKEN_RE)) {
    const raw = match[1] ?? '';
    tokens.push(raw);
    const lower = raw.toLowerCase();
    if (MENTION_ALL_TOKENS.includes(lower) || MENTION_ALL_TOKENS.includes(raw)) {
      hasAll = true;
      continue;
    }
    const byName = memberByName.get(lower);
    const byId = memberById.get(raw);
    const member = byName ?? byId;
    if (member) memberIds.add(member.id);
    else unmatchedTokens.push(raw);
  }

  const ids = [...memberIds];
  const pick = (kind: Member['kind']) =>
    ids.filter((id) => memberById.get(id)?.kind === kind);

  return {
    tokens,
    hasAll,
    memberIds: ids,
    humanIds: pick('human'),
    dialogueAiIds: pick('dialogue_ai'),
    toolAiIds: pick('tool_ai'),
    unmatchedTokens,
  };
}

export type RespondMode = 'all' | 'targeted' | 'natural' | 'none';

export interface ResponderResult {
  mode: RespondMode;
  /** 답장할 대화 AI id 목록 */
  responderIds: string[];
  /** 지목되어 실행할 도구 AI id 목록 */
  toolRunIds: string[];
  /** 지목된 사람 id 목록 */
  mentionedHumanIds: string[];
  /** 지목 응답에도 적용되는 AI끼리 자동 턴 상한 */
  autoTurnLimit: number;
  /** 1회 응답에서 자동으로 이어지는 최대 턴 수 */
  autoTurns: number;
}

export function resolveResponders(
  text: string,
  members: readonly Member[],
  locale: Locale = 'ko',
): ResponderResult {
  const parsed = parseMentions(text, members);
  const dialogueAis = members.filter((m) => m.kind === 'dialogue_ai').map((m) => m.id);
  const effectiveAll = parsed.hasAll || parsed.tokens.some((t) => t === MENTION_ALL_LABELS[locale]);

  if (effectiveAll) {
    return {
      mode: 'all',
      responderIds: dialogueAis,
      toolRunIds: [],
      mentionedHumanIds: [],
      autoTurnLimit: MAX_AI_AUTO_TURNS,
      autoTurns: Math.min(dialogueAis.length, MAX_AI_AUTO_TURNS),
    };
  }

  if (parsed.dialogueAiIds.length > 0 || parsed.toolAiIds.length > 0) {
    return {
      mode: 'targeted',
      responderIds: parsed.dialogueAiIds,
      toolRunIds: parsed.toolAiIds,
      mentionedHumanIds: parsed.humanIds,
      autoTurnLimit: MAX_AI_AUTO_TURNS,
      autoTurns: Math.min(parsed.dialogueAiIds.length, MAX_AI_AUTO_TURNS),
    };
  }

  if (parsed.humanIds.length > 0) {
    // 사람만 지목 → AI 자동 응답 없음
    return {
      mode: 'none',
      responderIds: [],
      toolRunIds: [],
      mentionedHumanIds: parsed.humanIds,
      autoTurnLimit: MAX_AI_AUTO_TURNS,
      autoTurns: 0,
    };
  }

  // 멘션 없음 → 자연 대화 (대화 AI 전원, 자동 턴 최대 3턴)
  return {
    mode: 'natural',
    responderIds: dialogueAis,
    toolRunIds: [],
    mentionedHumanIds: [],
    autoTurnLimit: MAX_AI_AUTO_TURNS,
    autoTurns: Math.min(dialogueAis.length, MAX_AI_AUTO_TURNS),
  };
}
