import { describe, expect, it } from 'vitest';

import {
  applyMention,
  filterMentionCandidates,
  getMentionQuery,
  MAX_AI_AUTO_TURNS,
  parseMentions,
  resolveResponders,
} from '../mentions';
import type { Member } from '../types';

const members: Member[] = [
  { id: 'u_kiwi', kind: 'human', name: '김키위', avatar: '🥝', color: '#000', bio: '' },
  { id: 'u_minji', kind: 'human', name: '민지', avatar: '🌿', color: '#000', bio: '' },
  { id: 'ai_pickle', kind: 'dialogue_ai', name: '피클', avatar: '🥬', color: '#000', bio: '' },
  { id: 'ai_muse', kind: 'dialogue_ai', name: '뮤즈', avatar: '🎵', color: '#000', bio: '' },
  { id: 'ai_kirae', kind: 'dialogue_ai', name: '키래', avatar: '🐰', color: '#000', bio: '' },
  { id: 'tool_kling', kind: 'tool_ai', name: '클링', avatar: '🎬', color: '#000', bio: '', creditsPerRun: 5 },
  { id: 'tool_higgs', kind: 'tool_ai', name: '힉스필드', avatar: '📸', color: '#000', bio: '', creditsPerRun: 3 },
];

describe('@멘션 자동완성', () => {
  it('caret 앞의 @검색어를 찾는다', () => {
    expect(getMentionQuery('', 0)).toBeNull();
    expect(getMentionQuery('안녕', 2)).toBeNull();
    expect(getMentionQuery('@', 1)).toEqual({ start: 0, query: '', end: 1 });
    expect(getMentionQuery('hi @ki', 6)).toEqual({ start: 3, query: 'ki', end: 6 });
    expect(getMentionQuery('안녕 @키', 5)).toEqual({ start: 3, query: '키', end: 5 });
    // 공백 없이 붙은 @는 멘션으로 보지 않는다
    expect(getMentionQuery('a@b', 3)).toBeNull();
    // caret 이후의 입력은 무시한다
    expect(getMentionQuery('@ki 뭐해', 3)).toEqual({ start: 0, query: 'ki', end: 3 });
  });

  it('자동완성 후보: @전체가 먼저, 이름 부분 일치로 거른다', () => {
    const all = filterMentionCandidates(members, '', 'ko');
    expect(all[0]?.kind).toBe('all');
    expect(all[0]?.name).toBe('전체');
    expect(all.map((c) => c.name)).toContain('키래');

    const koMatch = filterMentionCandidates(members, '키', 'ko');
    expect(koMatch.map((c) => c.name)).toEqual(['김키위', '키래']);

    const enAll = filterMentionCandidates(members, 'all', 'en');
    expect(enAll).toHaveLength(1);
    expect(enAll[0]?.kind).toBe('all');

    const limit = filterMentionCandidates(members, '', 'ko', 2);
    expect(limit).toHaveLength(2);
  });

  it('후보를 고르면 @검색어가 @이름 으로 치환되고 caret이 이동한다', () => {
    const result = applyMention('hi @ki', 6, '키래');
    expect(result.text).toBe('hi @키래 ');
    expect(result.caret).toBe('hi @키래 '.length);

    const middle = applyMention('@키 오늘 어때', 2, '키래');
    expect(middle.text).toBe('@키래  오늘 어때');
    expect(middle.caret).toBe(4);

    // @가 없으면 그대로
    expect(applyMention('그냥 텍스트', 7, '키래')).toEqual({ text: '그냥 텍스트', caret: 7 });
  });
});

describe('@멘션 파싱 · 지목 응답 제어', () => {
  it('@전체 토큰은 언어와 무관하게 인식한다', () => {
    for (const token of ['전체', 'all', 'ALL', 'todos', '全員']) {
      const parsed = parseMentions(`@${token} 모여라`, members);
      expect(parsed.hasAll).toBe(true);
    }
  });

  it('멤버 이름/ID로 지목된 사람·대화 AI·도구 AI를 분류한다', () => {
    const parsed = parseMentions('@키래 @클링 @민지 확인해줘', members);
    expect(parsed.tokens).toEqual(['키래', '클링', '민지']);
    expect(parsed.dialogueAiIds).toEqual(['ai_kirae']);
    expect(parsed.toolAiIds).toEqual(['tool_kling']);
    expect(parsed.humanIds).toEqual(['u_minji']);
    expect(parsed.unmatchedTokens).toEqual([]);

    const byId = parseMentions('@ai_muse hello', members);
    expect(byId.dialogueAiIds).toEqual(['ai_muse']);
  });

  it('멘션이 없으면 자연 대화: 대화 AI 전원, 자동 턴 최대 3턴', () => {
    const result = resolveResponders('오늘 뭐 만들까?', members, 'ko');
    expect(result.mode).toBe('natural');
    expect(result.responderIds).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);
    expect(result.autoTurnLimit).toBe(MAX_AI_AUTO_TURNS);
    expect(result.autoTurns).toBe(3);
    expect(result.toolRunIds).toEqual([]);
  });

  it('@전체면 대화 AI 전원이 답장 (도구 AI는 자동 실행하지 않음)', () => {
    const result = resolveResponders('@전체 의견 줘', members, 'ko');
    expect(result.mode).toBe('all');
    expect(result.responderIds).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);
    expect(result.toolRunIds).toEqual([]);
    expect(result.autoTurns).toBeLessThanOrEqual(MAX_AI_AUTO_TURNS);

    const en = resolveResponders('@all thoughts?', members, 'en');
    expect(en.mode).toBe('all');
  });

  it('특정 AI를 지목하면 그 AI만 답장한다', () => {
    const result = resolveResponders('@키래 코드 보여줘', members, 'ko');
    expect(result.mode).toBe('targeted');
    expect(result.responderIds).toEqual(['ai_kirae']);
    expect(result.autoTurns).toBe(1);
  });

  it('사람만 지목하면 AI 응답 없음', () => {
    const result = resolveResponders('@민지 이거 봐줘', members, 'ko');
    expect(result.mode).toBe('none');
    expect(result.responderIds).toEqual([]);
    expect(result.mentionedHumanIds).toEqual(['u_minji']);
    expect(result.autoTurns).toBe(0);
  });

  it('도구 AI를 지목하면 대화 응답 없이 실행 대상으로만 잡힌다', () => {
    const result = resolveResponders('@클링 영상 만들어줘', members, 'ko');
    expect(result.mode).toBe('targeted');
    expect(result.responderIds).toEqual([]);
    expect(result.toolRunIds).toEqual(['tool_kling']);
  });

  it('대화 AI와 도구 AI를 함께 지목할 수 있다', () => {
    const result = resolveResponders('@키래 @힉스필드 이미지로 만들어줘', members, 'ko');
    expect(result.mode).toBe('targeted');
    expect(result.responderIds).toEqual(['ai_kirae']);
    expect(result.toolRunIds).toEqual(['tool_higgs']);
  });

  it('없는 이름만 멘션하면 멘션 없음(자연 대화)으로 처리한다', () => {
    const result = resolveResponders('@없는사람 @키위님 안녕', members, 'ko');
    expect(result.mode).toBe('natural');
    expect(result.responderIds).toHaveLength(3);
  });

  it('AI 자동 턴 상한은 3턴으로 고정', () => {
    const manyAis: Member[] = [
      ...members,
      { id: 'ai_4', kind: 'dialogue_ai', name: '루나', avatar: '🌙', color: '#000', bio: '' },
      { id: 'ai_5', kind: 'dialogue_ai', name: '코코', avatar: '🥥', color: '#000', bio: '' },
    ];
    const result = resolveResponders('다 같이 얘기해', manyAis, 'ko');
    expect(result.responderIds).toHaveLength(5);
    expect(result.autoTurns).toBe(3);
    expect(result.autoTurnLimit).toBe(3);
  });
});
