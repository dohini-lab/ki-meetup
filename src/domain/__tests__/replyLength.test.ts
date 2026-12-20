/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DICTIONARIES, LOCALES } from '../../i18n/locales';
import { initRoomState, roomReducer, type RoomState } from '../../state/RoomContext';
import {
  DEFAULT_REPLY_LENGTH,
  generateDemoReply,
  getReplyLengthInstruction,
  getReplyMaxOutputTokens,
  isReplyLength,
  makeDemoReplyExcerpt,
  normalizeReplyLength,
  REPLY_LENGTH_INSTRUCTIONS,
  REPLY_LENGTHS,
  REPLY_MAX_OUTPUT_TOKENS,
} from '../replyLength';
import type { Locale, ReplyLength } from '../types';

const NOW = new Date('2026-12-20T05:00:00.000Z').getTime();
const PROJECT_ROOT = resolve(__dirname, '../../..');

function fresh(): RoomState {
  return initRoomState(NOW, 0);
}

describe('답변 길이 설정 (절약형 · 일반형)', () => {
  it('선택지는 절약형·일반형 2개이고 기본값은 일반형이다', () => {
    expect(REPLY_LENGTHS).toEqual(['concise', 'normal']);
    expect(DEFAULT_REPLY_LENGTH).toBe('normal');
    expect(isReplyLength('concise')).toBe(true);
    expect(isReplyLength('normal')).toBe(true);
    expect(isReplyLength('long')).toBe(false);
    expect(isReplyLength(undefined)).toBe(false);
    expect(normalizeReplyLength('concise')).toBe('concise');
    expect(normalizeReplyLength('weird')).toBe('normal');
    expect(normalizeReplyLength(null)).toBe('normal');
  });

  it('max_output_tokens 분기: 절약형 256 · 일반형 1200 (기존 하드캡 유지)', () => {
    expect(REPLY_MAX_OUTPUT_TOKENS).toEqual({ concise: 256, normal: 1200 });
    expect(getReplyMaxOutputTokens('concise')).toBe(256);
    expect(getReplyMaxOutputTokens('normal')).toBe(1200);
    expect(getReplyMaxOutputTokens('unknown' as ReplyLength)).toBe(1200);
  });

  it('응답 길이 지시문이 길이별로 다르고 한 줄/보통 길이를 명시한다', () => {
    expect(REPLY_LENGTH_INSTRUCTIONS.concise).toMatch(/one short sentence|single line/i);
    expect(REPLY_LENGTH_INSTRUCTIONS.concise).toMatch(/30 words/i);
    expect(REPLY_LENGTH_INSTRUCTIONS.normal).toMatch(/2-4 clear sentences/i);
    expect(getReplyLengthInstruction('concise')).not.toBe(getReplyLengthInstruction('normal'));
    expect(getReplyLengthInstruction('unknown' as ReplyLength)).toBe(REPLY_LENGTH_INSTRUCTIONS.normal);
  });
});

describe('로컬 데모 응답 생성 (4개 언어 × 절약형/일반형)', () => {
  it('4개 언어 모두에서 절약형은 한 줄로 짧고, 일반형은 더 길게 생성된다', () => {
    const prompt = '@키래 손세정 타이머 버튼 색을 바꿔줘';
    for (const locale of LOCALES) {
      const concise = generateDemoReply({ prompt, locale, length: 'concise', turn: 0 });
      const normal = generateDemoReply({ prompt, locale, length: 'normal', turn: 0 });

      expect(concise.trim().length, locale).toBeGreaterThan(0);
      expect(normal.trim().length, locale).toBeGreaterThan(0);
      // 절약형은 줄바꿈 없는 한 줄
      expect(concise.includes('\n'), locale).toBe(false);
      expect(concise.length, locale).toBeLessThan(normal.length);
      // 두 길이 모두 사용자 프롬프트 발췌를 인용한다
      expect(concise, locale).toContain('@키래 손세정 타이머 버튼 색을 바꿔줘');
      expect(normal, locale).toContain('@키래 손세정 타이머 버튼 색을 바꿔줘');
    }
  });

  it('같은 입력에는 항상 같은 문장, turn을 바꾸면 다른 변형이 나온다', () => {
    const args = { prompt: '다음 단계 뭐 할까?', locale: 'ko' as Locale, length: 'normal' as ReplyLength };
    expect(generateDemoReply({ ...args, turn: 0 })).toBe(generateDemoReply({ ...args, turn: 0 }));
    expect(generateDemoReply({ ...args, turn: 0 })).not.toBe(generateDemoReply({ ...args, turn: 1 }));
    expect(generateDemoReply({ ...args, turn: 3 })).toBe(generateDemoReply({ ...args, turn: 0 }));
  });

  it('발췌는 공백을 정리하고 최대 글자 수에서 잘라내며, "$&" 같은 치환 패턴도 그대로 둔다', () => {
    expect(makeDemoReplyExcerpt('  여러   공백\n줄바꿈  ')).toBe('여러 공백 줄바꿈');
    const long = '가'.repeat(40);
    const excerpt = makeDemoReplyExcerpt(long, 24);
    expect(excerpt).toBe(`${'가'.repeat(24)}…`);
    expect(excerpt.length).toBe(25);

    const tricky = generateDemoReply({
      prompt: '$& $1 $$ 그대로',
      locale: 'ko',
      length: 'concise',
    });
    expect(tricky).toContain('$& $1 $$ 그대로');
  });
});

describe('답변 길이 상태·로컬 데모 응답 리듀서 연동', () => {
  it('초기 상태는 일반형이고 SET/TOGGLE로 전환되며, 데모 초기화 후에도 설정이 유지된다', () => {
    let state = fresh();
    expect(state.room.replyLength).toBe('normal');

    state = roomReducer(state, { type: 'SET_REPLY_LENGTH', length: 'concise' });
    expect(state.room.replyLength).toBe('concise');

    state = roomReducer(state, { type: 'TOGGLE_REPLY_LENGTH' });
    expect(state.room.replyLength).toBe('normal');
    state = roomReducer(state, { type: 'TOGGLE_REPLY_LENGTH' });
    expect(state.room.replyLength).toBe('concise');

    // 잘못된 값은 일반형으로 정규화
    state = roomReducer(state, { type: 'SET_REPLY_LENGTH', length: 'invalid' as ReplyLength });
    expect(state.room.replyLength).toBe('normal');

    state = roomReducer(state, { type: 'SET_REPLY_LENGTH', length: 'concise' });
    state = roomReducer(state, { type: 'SEND_MESSAGE', text: '초기화 전 메시지', locale: 'ko', now: NOW });
    const reset = roomReducer(state, { type: 'RESET_DEMO', now: NOW });
    expect(reset.room.replyLength).toBe('concise');
    expect(reset.messages).toHaveLength(5); // 데모 기본 대화로 복원
  });

  it('sendMessage 경로(withDemoReplies)에서는 설정한 길이로 응답 대상 대화 AI 응답이 생성된다', () => {
    let state = fresh();
    const before = state.messages.length;

    // 절약형 + 특정 AI 지목 → 사용자 메시지 1 + 해당 AI 응답 1
    const conciseState = roomReducer(
      roomReducer(state, { type: 'SET_REPLY_LENGTH', length: 'concise' }),
      {
        type: 'SEND_MESSAGE',
        text: '@키래 한 줄 부탁해',
        locale: 'ko',
        emotion: 'fire',
        now: NOW,
        withDemoReplies: true,
      },
    );
    expect(conciseState.messages).toHaveLength(before + 2);
    // 새 메시지 id는 데모 메시지(msg_1~msg_5)와 겹치지 않는다 (React key 충돌 방지)
    expect(new Set(conciseState.messages.map((m) => m.id)).size).toBe(conciseState.messages.length);
    expect(conciseState.messages[conciseState.messages.length - 2]!.id).toBe('msg_6');
    const conciseReply = conciseState.messages[conciseState.messages.length - 1]!;
    expect(conciseReply.id).toBe('msg_7');
    expect(conciseReply.memberId).toBe('ai_kirae');
    expect(conciseReply.originalLang).toBe('ko');
    expect(conciseReply.body).toBe(
      generateDemoReply({ prompt: '@키래 한 줄 부탁해', locale: 'ko', length: 'concise', turn: 0 }),
    );
    expect(conciseReply.body.includes('\n')).toBe(false);

    // 일반형 + 특정 AI 지목 → 같은 발화에 대해 더 긴 응답
    const normalState = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@키래 한 줄 부탁해',
      locale: 'ko',
      now: NOW,
      withDemoReplies: true,
    });
    const normalReply = normalState.messages[normalState.messages.length - 1]!;
    expect(normalReply.memberId).toBe('ai_kirae');
    expect(normalReply.body).toBe(
      generateDemoReply({ prompt: '@키래 한 줄 부탁해', locale: 'ko', length: 'normal', turn: 0 }),
    );
    expect(normalReply.body.length).toBeGreaterThan(conciseReply.body.length);

    // 응답 id·시각이 사용자 메시지 뒤로 순서대로 붙는다
    expect(conciseReply.id).not.toBe(conciseState.messages[conciseState.messages.length - 2]!.id);
    expect(new Date(conciseReply.createdAt).getTime()).toBeGreaterThan(NOW);
  });

  it('@전체/자연 대화는 대화 AI 전원(최대 3턴)에 응답, 사람만·도구 AI 지목은 자동 응답이 없다', () => {
    const state = fresh();
    const before = state.messages.length;

    const all = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@전체 아이디어 줘',
      locale: 'ko',
      now: NOW,
      withDemoReplies: true,
    });
    expect(all.messages).toHaveLength(before + 4); // 사용자 1 + 대화 AI 3
    expect(all.messages.slice(-3).map((m) => m.memberId)).toEqual(['ai_pickle', 'ai_muse', 'ai_kirae']);
    expect(new Set(all.messages.slice(-3).map((m) => m.body)).size).toBe(3); // 변형이 서로 다름

    const natural = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '다음 단계 뭐 할까?',
      locale: 'ja',
      now: NOW,
      withDemoReplies: true,
    });
    expect(natural.messages).toHaveLength(before + 4);
    const jaReplies = natural.messages.slice(-3);
    expect(jaReplies.every((m) => m.originalLang === 'ja')).toBe(true);
    expect(jaReplies.every((m) => m.body.length > 0)).toBe(true);

    const humanOnly = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@민지 이거 봐줘',
      locale: 'ko',
      now: NOW,
      withDemoReplies: true,
    });
    expect(humanOnly.messages).toHaveLength(before + 1); // 사용자 메시지만

    const toolOnly = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@클링 영상 만들어줘',
      locale: 'ko',
      now: NOW,
      withDemoReplies: true,
    });
    expect(toolOnly.messages).toHaveLength(before + 1); // 도구 AI는 자동 대화 응답 없음
  });

  it('withDemoReplies가 없으면 기존처럼 사용자 메시지만 추가된다 (하위 호환)', () => {
    const state = fresh();
    const next = roomReducer(state, {
      type: 'SEND_MESSAGE',
      text: '@키래 안녕',
      locale: 'ko',
      now: NOW,
    });
    expect(next.messages).toHaveLength(state.messages.length + 1);
    expect(next.messages[next.messages.length - 1]!.memberId).toBe('u_kiwi');
  });
});

describe('4개 언어 i18n — 답변 길이 라벨', () => {
  it('ko·en·ja·es 모두 답변 길이 라벨·힌트·안내 문구가 있다', () => {
    const keys = [
      'replyLengthLabel',
      'replyLengthConcise',
      'replyLengthNormal',
      'replyLengthConciseHint',
      'replyLengthNormalHint',
      'replyLengthNote',
    ] as const;
    for (const locale of LOCALES) {
      for (const key of keys) {
        expect(DICTIONARIES[locale][key].trim().length, `${locale}.${key}`).toBeGreaterThan(0);
      }
      expect(DICTIONARIES[locale].replyLengthConcise).not.toBe(DICTIONARIES[locale].replyLengthNormal);
    }
    expect(DICTIONARIES.ko.replyLengthConcise).toBe('절약형');
    expect(DICTIONARIES.ko.replyLengthNormal).toBe('일반형');
  });

  it('절약형 힌트·안내 문구에 확정된 절약형 문구가 그대로 들어간다', () => {
    const finalized = '절약형은 한 줄로 핵심만 짧게 대답해 토큰을 약 20~35% 아낄 수 있습니다.';
    expect(DICTIONARIES.ko.replyLengthConciseHint).toBe(finalized);
    expect(DICTIONARIES.ko.replyLengthNote).toBe(finalized);

    // en·ja·es도 한 줄 핵심 답변으로 토큰을 약 20~35% 아낀다는 같은 뜻으로 맞춘다
    for (const locale of LOCALES) {
      expect(DICTIONARIES[locale].replyLengthConciseHint, locale).toContain('20~35');
      expect(DICTIONARIES[locale].replyLengthNote, locale).toContain('20~35');
      expect(DICTIONARIES[locale].replyLengthConciseHint, locale).toMatch(/token|トークン|토큰/i);
      expect(DICTIONARIES[locale].replyLengthNote, locale).toMatch(/token|トークン|토큰/i);
    }
    expect(DICTIONARIES.en.replyLengthConciseHint).toBe(DICTIONARIES.en.replyLengthNote);
    expect(DICTIONARIES.en.replyLengthNote).toMatch(/one short line.*save about 20~35% of tokens/i);
    expect(DICTIONARIES.ja.replyLengthConciseHint).toBe(DICTIONARIES.ja.replyLengthNote);
    expect(DICTIONARIES.ja.replyLengthNote).toContain('一行で核心だけを短く答えて');
    expect(DICTIONARIES.es.replyLengthConciseHint).toBe(DICTIONARIES.es.replyLengthNote);
    expect(DICTIONARIES.es.replyLengthNote).toMatch(/una sola línea corta solo con lo esencial.*20~35 % de los tokens/i);
  });
});

describe('ai-proxy Edge Function — 응답 길이 지시 및 max_tokens 분기', () => {
  it('replyLength를 받아 절약형 256 · 일반형 1200 토큰으로 분기하고 지시문을 시스템 프롬프트에 넣는다', () => {
    const fn = readFileSync(resolve(PROJECT_ROOT, 'supabase/functions/ai-proxy/index.ts'), 'utf8');

    // 기존 하드캡 유지 + 절약형 상수 추가
    expect(fn).toContain('const MAX_OUTPUT_TOKENS = 1200;');
    expect(fn).toContain('const MAX_OUTPUT_TOKENS_CONCISE = 256;');
    expect(fn).toContain("replyLength?: ReplyLength");
    expect(fn).toContain("body.replyLength === 'concise' ? 'concise' : 'normal'");
    expect(fn).toContain("replyLength === 'concise' ? MAX_OUTPUT_TOKENS_CONCISE : MAX_OUTPUT_TOKENS");

    // 시스템 프롬프트 지시문 + 제공자 호출 + 출력 절단 모두 분기된 maxOutputTokens 사용
    expect(fn).toContain('REPLY_LENGTH_INSTRUCTIONS');
    expect(fn).toContain('Answer length (${replyLength})');
    expect(fn).toContain('max_output_tokens: maxOutputTokens');
    expect(fn).toContain('truncateToTokens(aiText, maxOutputTokens)');
    expect(fn).not.toContain('max_output_tokens: MAX_OUTPUT_TOKENS');

    // 절약형/일반형 지시문이 한 줄 vs 2-4문장으로 구분돼 있다
    expect(fn).toMatch(/one short sentence/i);
    expect(fn).toMatch(/2-4 clear sentences/i);
  });
});
